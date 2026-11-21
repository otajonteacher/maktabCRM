import {domainFixtureFetch,prepareAccountantFixture} from './fixtures/studio-domain';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { Client } from "pg";
import { readXlsx, sheetCells } from "./fixtures/read-xlsx";
// Validate BOTH endpoints before importing application code or creating clients.
function localTestTarget(value: string | undefined, role: string) {
  try {
    const u = new URL(value || "");
    return ["postgres:", "postgresql:"].includes(u.protocol) &&
      ["localhost", "127.0.0.1"].includes(u.hostname) &&
      /^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname) &&
      u.username === role
      ? u
      : null;
  } catch {
    return null;
  }
}
const runtimeTarget = localTestTarget(
    process.env.DATABASE_URL,
    "maktabcrm_app",
  ),
  migrationTarget = localTestTarget(
    process.env.MIGRATION_DATABASE_URL,
    "maktabcrm_migrator",
  );
if (
  process.env.MAKTABCRM_TEST_DB !== "1" ||
  !runtimeTarget ||
  !migrationTarget ||
  runtimeTarget.pathname !== migrationTarget.pathname ||
  (runtimeTarget.port || "5432") !== (migrationTarget.port || "5432")
)
  throw Error("Separate LOCAL test database required");
const require = createRequire(import.meta.url);
require("reflect-metadata");
const { PrismaClient } = require("@prisma/client"),
  { PrismaPg } = require("@prisma/adapter-pg");
const { createApp } = require("../apps/api/dist/app"),
  { digest, token } = require("../apps/api/dist/crypto");
const { JournalService } = require("../apps/api/dist/journal");
const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    errorFormat: "minimal",
  }),
  fixtures = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.MIGRATION_DATABASE_URL,
    }),
    errorFormat: "minimal",
  }),
  migration = new Client({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
let app: any,
  base = "",
  fixture: any;
const syntheticPassword = "Synthetic-journal-test-only-2026!";
class Agent {
  cookies = new Map<string, string>();
  csrf = "";
  async prepare() {
    this.csrf = (await this.send("/auth/csrf")).data.token;
  }
  async send(
    path: string,
    method = "GET",
    body?: unknown,
    extra: Record<string, string> = {},
  ) {
    const response = await domainFixtureFetch(fixtures,base + "/api" + path, {
      method,
      headers: {
        cookie: [...this.cookies].map(([k, v]) => k + "=" + v).join("; "),
        origin: process.env.APP_ORIGIN!,
        ...(method !== "GET"
          ? { "content-type": "application/json", "x-csrf-token": this.csrf }
          : {}),
        ...extra,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0],
        at = pair.indexOf("=");
      this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const type = response.headers.get("content-type") || "";
    return {
      status: response.status,
      headers: response.headers,
      data: type.includes("json")
        ? await response.json()
        : Buffer.from(await response.arrayBuffer()),
    };
  }
}
async function agent(id: string) {await prepareAccountantFixture(fixtures,id);
  const u = await fixtures.user.findUnique({ where: { id } }),
    raw = token();
  await fixtures.session.create({
    data: {
      userId: id,
      tokenHash: digest(raw),
      securityVersion: u.securityVersion,
      lastSeenAt: new Date(),
      expiresAt: new Date(Date.now() + 43200000),
    },
  });
  const a = new Agent();
  await a.prepare();
  a.cookies.set("maktab_session", raw);
  return a;
}
async function tick(time: string) {
  vi.setSystemTime(new Date(time));
  await fixtures.session.updateMany({
    data: {
      lastSeenAt: new Date(),
      expiresAt: new Date(Date.now() + 43200000),
    },
  });
}
const day = (d: Date) => d.toISOString().slice(0, 10),
  add = (d: string, n: number) =>
    new Date(new Date(d + "T00:00:00Z").getTime() + n * 86400000);
beforeAll(async () => {
  await migration.connect();
  await migration.query(
    "DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app;",
  );
  for (const e of readdirSync("apps/api/prisma/migrations", {
    withFileTypes: true,
  })
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name)))
    await migration.query(
      readFileSync(
        "apps/api/prisma/migrations/" + e.name + "/migration.sql",
        "utf8",
      ),
    );
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
  for (const [module, name] of [
    ["level-groups", "LevelGroupService"],
    ["pupil-import", "PupilImportService"],
    ["staff-import", "StaffImportService"],
    ["teacher-import", "TeacherImportService"],
    ["student-import", "StudentImportService"],
    ["group-import", "GroupImportService"],
    ["schedule-import", "ScheduleImportService"],
  ])
    app.get(require("../apps/api/dist/" + module)[name]).onModuleDestroy();
});
beforeEach(async () => {
  const actualNow = new Date(),
    realDay = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Tashkent",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(actualNow);
  // Keep the virtual school clock ahead of PostgreSQL's real clock at every UTC hour.
  // Enrollment starts today; lesson/plan dates may legitimately start on the next working day.
  let d = day(add(realDay, 1));
  while (add(d, 0).getUTCDay() === 0) d = day(add(d, 1));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(d + "T10:00:00Z"));
  await migration.query('TRUNCATE "School" CASCADE');
  await fixtures.school.create({ data: { id: "school" } });
  const hash = await require("argon2").hash(syntheticPassword, {
    type: require("argon2").argon2id,
    memoryCost: 65536,
    timeCost: 3,
  });
  const users: any = {};
  for (const role of [
    "DIRECTOR",
    "TEACHER",
    "ASSISTANT",
    "PARENT",
    "STUDENT",
    "ACCOUNTANT",
  ])
    users[role] = await fixtures.user.create({
      data: {
        login: "journal_" + role.toLowerCase(),
        name: "Synthetic " + role,
        role,
        passwordHash: hash,
      },
    });
  const end = add(d, 29),
    until = add(d, 30),
    start = add(realDay, 0);
  const year = await fixtures.academicYear.create({
      data: {
        schoolId: "school",
        name: "Synthetic journal year",
        startDate: start,
        endDate: end,
        status: "ACTIVE",
      },
    }),
    term = await fixtures.term.create({
      data: {
        schoolId: "school",
        academicYearId: year.id,
        name: "Synthetic first quarter",
        order: 1,
        startDate: start,
        endDate: end,
        status: "OPEN",
      },
    });
  const subject = await fixtures.subject.create({
      data: {
        schoolId: "school",
        code: "J_MATH",
        name: "Synthetic matematika",
      },
    }),
    room = await fixtures.room.create({
      data: {
        schoolId: "school",
        code: "J1",
        name: "Synthetic room",
        capacity: 30,
        type: "GENERAL",
      },
    });
  const classes = [];
  for (const label of ["A", "B"])
    classes.push(
      await fixtures.schoolClass.create({
        data: {
          schoolId: "school",
          academicYearId: year.id,
          code: "8" + label,
          grade: 8,
          label,
          capacity: 30,
          shift: "MORNING",
          mainRoomId: room.id,
        },
      }),
    );
  const teacher = await fixtures.staffProfile.create({
    data: {
      schoolId: "school",
      userId: users.TEACHER.id,
      employeeNo: "JT1",
      lastName: "Synthetic",
      firstName: "Teacher",
      kind: "TEACHER",
      position: "Teacher",
      startDate: start,
    },
  });
  await fixtures.staffSubject.create({
    data: { schoolId: "school", staffId: teacher.id, subjectId: subject.id },
  });
  const plan = await fixtures.classTeachingPlan.create({
    data: {
      schoolId: "school",
      classId: classes[0].id,
      subjectId: subject.id,
      teacherId: teacher.id,
      mode: "WHOLE_CLASS",
      startDate: add(d, 0),
      endDate: until,
    },
  });
  const bell = await fixtures.bellSchedule.create({
    data: {
      schoolId: "school",
      academicYearId: year.id,
      name: "Synthetic bell",
      shift: "MORNING",
      weekDays: 6,
      startDate: add(d, 0),
      endDate: until,
    },
  });
  const slots = await Promise.all(
    [1, 2].map((ordinal) =>
      fixtures.bellSlot.create({
        data: {
          schoolId: "school",
          scheduleId: bell.id,
          weekday: add(d, 0).getUTCDay() || 7,
          ordinal,
          startMinute: 510 + (ordinal - 1) * 55,
          endMinute: 555 + (ordinal - 1) * 55,
        },
      }),
    ),
  );
  const source = await fixtures.scheduleLesson.create({
    data: {
      schoolId: "school",
      termId: term.id,
      slotId: slots[0].id,
      planId: plan.id,
      teacherId: teacher.id,
      roomId: room.id,
      startDate: add(d, 0),
      endDate: until,
      seriesId: randomUUID(),
    },
  });
  const students = [];
  for (let n = 0; n < 3; n++) {
    const s = await fixtures.student.create({
      data: {
        schoolId: "school",
        ...(n === 0 ? { userId: users.STUDENT.id } : {}),
        lastName: "Synthetic",
        firstName: "Pupil " + n,
        birthDate: new Date("2012-01-01"),
        status: "ACTIVE",
      },
    });
    students.push(s);
    await fixtures.classEnrollment.create({
      data: {
        schoolId: "school",
        studentId: s.id,
        classId: classes[n === 2 ? 1 : 0].id,
        startDate: start,
        endDate: until,
      },
    });
  }
  const guardian = await fixtures.guardian.create({
    data: {
      schoolId: "school",
      userId: users.PARENT.id,
      lastName: "Synthetic",
      firstName: "Guardian",
    },
  });
  await fixtures.studentGuardian.create({
    data: { cabinetAccess:true,
      schoolId: "school",
      studentId: students[0].id,
      guardianId: guardian.id,
      relationship: "FATHER",
      financialAccess: true,
      notifications: true,
      confirmedById: users.DIRECTOR.id,
      validFrom: new Date(Date.now() - 60000),
    },
  });
  const a = await agent(users.DIRECTOR.id),
    teacherAgent = await agent(users.TEACHER.id),
    parent = await agent(users.PARENT.id),
    student = await agent(users.STUDENT.id),
    assistant = await agent(users.ASSISTANT.id),
    accountant = await agent(users.ACCOUNTANT.id);
  fixture = {
    d,
    start,
    end,
    until,
    year,
    term,
    subject,
    room,
    classes,
    teacher,
    plan,
    bell,
    slots,
    source,
    students,
    guardian,
    users,
    a,
    teacherAgent,
    parent,
    student,
    assistant,
    accountant,
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
afterAll(async () => {
  if (app) await app.close();
  await db.$disconnect();
  await fixtures.$disconnect();
  await migration.end();
});
async function open(f = fixture) {
  const r = await f.a.send("/journal/lessons/open", "POST", {
    sourceId: f.source.id,
    date: f.d,
  });
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  const detail = await f.a.send("/journal/lessons/" + r.data.id);
  expect(detail.status, JSON.stringify(detail.data)).toBe(200);
  return detail.data;
}
const reason = "Synthetic authorized school decision";
async function post(path: string, body: any, who = fixture.a) {
  const r = await who.send("/discipline/" + path, "POST", body);
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  return r.data;
}
const rules = (extra: any = {}) => ({
  ...new (require("../apps/api/dist/discipline-dto").DisciplineRules)(),
  daily: 0,
  ...extra,
});
async function criterion(kind = "PENALTY", extra: any = {}) {
  return post("criteria", {
    version: 0,
    kind,
    name: "Synthetic criterion " + randomUUID(),
    category: "Intizom",
    points: 2,
    active: true,
    rules: rules(),
    reason,
    ...extra,
  });
}
function giving(c: any, extra: any = {}) {
  const f = fixture;
  return {
    requestKey: randomUUID(),
    criterionId: c.id,
    studentIds: [f.students[0].id],
    classId: f.classes[0].id,
    date: f.d,
    note: "Synthetic context and explanation",
    duplicateConfirmed: false,
    ...extra,
  };
}
async function record(c: any, extra: any = {}, who = fixture.a) {
  return post("records", giving(c, extra), who);
}
async function deputy() {
  const f = fixture;
  await fixtures.staffProfile.create({
    data: {
      schoolId: "school",
      userId: f.users.ASSISTANT.id,
      employeeNo: "SYN_DEPUTY",
      kind: "STAFF",
      staffType: "MMIBDO",
      position: "Synthetic deputy",
      firstName: "Synthetic",
      lastName: "Deputy",
      startDate: f.start,
    },
  });
  return f.assistant;
}
async function list(who = fixture.a, query = "") {
  const r = await who.send(
    "/discipline/records?termId=" + fixture.term.id + "&kind=ALL" + query,
  );
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  return r.data;
}
describe("student discipline catalog, scoped workflow and immutable history", () => {
  it("narrows own records, summaries and exports to the session actor without widening homeroom access", async () => {
    const f = fixture, c = await criterion(), l = await open();
    await fixtures.schoolClass.update({where:{id:f.classes[0].id},data:{homeroomTeacherId:f.teacher.id}});
    await record(c, {studentIds:[f.students[0].id]});
    await record(c, {studentIds:[f.students[1].id],lessonId:l.lesson.id}, f.teacherAgent);
    expect((await list(f.teacherAgent)).total).toBe(2);
    const own = await list(f.teacherAgent, "&own=true");
    expect(own.total).toBe(1);
    expect(own.items[0].studentId).toBe(f.students[1].id);
    expect(own.summary.records).toBe(1);
    expect(own.summary.penalty).toBe(c.points);
    expect(own.balances.map((x:any)=>x.id)).toEqual([f.students[1].id]);
    const directorOwn = await list(f.a, "&own=true");
    expect(directorOwn.items.map((x:any)=>x.studentId)).toEqual([f.students[0].id]);
    expect((await list(f.teacherAgent, "&own=true&classId="+f.classes[1].id)).total).toBe(0);
    expect((await f.teacherAgent.send("/discipline/records?own="+f.users.DIRECTOR.id)).status).toBe(400);
    expect((await f.teacherAgent.send("/discipline/records?own=true&createdById="+f.users.DIRECTOR.id)).status).toBe(400);
    const exported = await f.a.send("/discipline/export/records?kind=ALL&own=true&termId="+f.term.id+"&format=XLSX");
    expect(exported.status).toBe(200);
    const parts=await readXlsx(exported.data);
    const cells=Object.entries(parts).filter(([name])=>name.startsWith("xl/worksheets/")).flatMap(([,xml])=>sheetCells(xml));
    expect(JSON.stringify(cells)).toContain(directorOwn.items[0].studentName);
    expect(JSON.stringify(cells)).not.toContain(own.items[0].studentName);
  });

  it("uses generated codes, frozen points and idempotent batch requests", async () => {
    const c = await criterion("REWARD"),
      b = giving(c),
      one = await post("records", b);
    expect(c.code).toMatch(/^RM-/);
    expect((await post("records", b)).ids).toEqual(one.ids);
    await post("criteria", {
      id: c.id,
      kind: c.kind,
      name: c.name,
      category: c.category,
      active: true,
      points: 8,
      rules: rules({ maximum: 8 }),
      version: 0,
      reason,
    });
    const d = await list();
    expect(d.summary.reward).toBe(2);
    expect(d.items[0].points).toBe(2);
    expect(d.items[0].code).toMatch(/^RF-/);
    expect(
      (
        await fixture.a.send("/discipline/records", "POST", {
          ...b,
          note: "changed",
        })
      ).status,
    ).toBe(409);
    expect(await fixtures.financeOperation.count()).toBe(0);
  });
  it("limits teachers to their lesson roster and prevents legacy endpoint bypass", async () => {
    const f = fixture,
      c = await criterion(),
      l = await open();
    expect(
      (await f.teacherAgent.send("/discipline/records", "POST", giving(c)))
        .status,
    ).toBe(403);
    await record(c, { lessonId: l.lesson.id }, f.teacherAgent);
    expect((await list(f.teacherAgent)).total).toBe(1);
    expect(
      (
        await f.teacherAgent.send(
          "/discipline/records",
          "POST",
          giving(c, {
            studentIds: [f.students[2].id],
            classId: f.classes[1].id,
            lessonId: l.lesson.id,
          }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await f.teacherAgent.send("/student-points", "POST", {
          requestKey: randomUUID(),
          criterionId: c.id,
          lessonId: l.lesson.id,
          studentId: f.students[1].id,
          note: "",
        })
      ).status,
    ).toBe(400);
  });
  it("enforces notes, evidence, ranges, unknown fields, dates and repetition limits", async () => {
    const f = fixture,
      c = await criterion("PENALTY", {
        rules: rules({ pointType: "RANGE", maximum: 5, daily: 1, monthly: 2 }),
      });
    for (const extra of [
      { note: "" },
      { points: 6 },
      { points: -1 },
      { date: day(add(f.d, -8)) },
      { date: day(add(f.d, 1)) },
      { createdById: f.users.DIRECTOR.id },
    ])
      expect(
        (await f.a.send("/discipline/records", "POST", giving(c, extra)))
          .status,
      ).toBe(400);
    await record(c, { points: 4 });
    expect(
      (await f.a.send("/discipline/records", "POST", giving(c))).status,
    ).toBe(409);
    expect(
      (
        await f.a.send(
          "/discipline/records",
          "POST",
          giving(c, { duplicateConfirmed: true }),
        )
      ).status,
    ).toBe(409);
    const heavy = await criterion("PENALTY", {
      rules: rules({ severity: "HEAVY" }),
    });
    expect(
      (await f.a.send("/discipline/records", "POST", giving(heavy))).status,
    ).toBe(400);
  });
  it("requires deputy approval and delivers scoped in-platform notices", async () => {
    const f = fixture,
      c = await criterion("PENALTY", { rules: rules({ approval: true }) }),
      l = await open(),
      given = await record(c, { lessonId: l.lesson.id }, f.teacherAgent);
    expect((await list()).summary.penalty).toBe(0);
    const who = await deputy();
    expect(
      (
        await f.teacherAgent.send(
          "/discipline/records/" + given.ids[0] + "/change",
          "POST",
          { version: 0, action: "APPROVE", reason },
        )
      ).status,
    ).toBe(403);
    await post(
      "records/" + given.ids[0] + "/change",
      { version: 0, action: "APPROVE", reason },
      who,
    );
    expect((await list(f.parent)).summary.penalty).toBe(2);
    expect(
      JSON.stringify((await f.parent.send("/community/inbox")).data),
    ).toContain(c.name);
    expect(
      (
        await f.a.send(
          "/discipline/records/" + given.ids[0] + "/change",
          "POST",
          { version: 0, action: "VOID", reason },
        )
      ).status,
    ).toBe(409);
  });
  it("keeps parent and student metadata, exports and record IDs private", async () => {
    const f = fixture,
      c = await criterion("REWARD");
    await record(c);
    await record(c, {
      studentIds: [f.students[2].id],
      classId: f.classes[1].id,
    });
    expect((await list(f.parent)).total).toBe(1);
    expect((await list(f.student)).total).toBe(1);
    expect((await list(f.parent, "&studentId=" + f.students[2].id)).total).toBe(
      0,
    );
    const m = (await f.parent.send("/discipline/meta")).data;
    expect(m.pupils).toHaveLength(1);
    expect(m.criteria).toEqual([]);
    expect(JSON.stringify(m)).not.toContain(f.students[2].id);
    expect((await f.accountant.send("/discipline/meta")).status).toBe(403);
    expect((await new Agent().send("/discipline/meta")).status).toBe(401);
    const other = (await list(f.a, "&studentId=" + f.students[2].id)).items[0];
    expect(
      (await f.parent.send("/discipline/records/" + other.id + "/evidence"))
        .status,
    ).toBe(404);
    expect((await f.parent.send("/discipline/export/criteria")).status).toBe(
      403,
    );
    expect(
      (
        await f.parent.send(
          "/discipline/export/records?termId=" + f.term.id + "&kind=ALL",
        )
      ).status,
    ).toBe(200);
    expect((await list(f.parent)).items[0].requestHash).toBeUndefined();
  });
  it("retains points during a three-day appeal and audits the deputy cancellation", async () => {
    const f = fixture,
      c = await criterion(),
      id = (await record(c)).ids[0];
    await post("records/" + id + "/appeal", { version: 0, reason }, f.parent);
    expect((await list(f.parent)).summary.penalty).toBe(2);
    expect((await list(f.parent)).items[0].status).toBe("REVIEW");
    expect(
      (
        await f.student.send("/discipline/records/" + id + "/appeal", "POST", {
          version: 1,
          reason,
        })
      ).status,
    ).toBe(409);
    await post(
      "records/" + id + "/change",
      { version: 1, action: "CANCEL", reason },
      await deputy(),
    );
    expect((await list(f.parent)).summary.penalty).toBe(0);
    expect((await list(f.parent)).items[0].voidReason).toBe(reason);
    expect(await fixtures.studentPoint.count()).toBe(1);
    expect(
      await fixtures.auditEvent.count({
        where: { entityId: id, action: "DISCIPLINE_POINT_CANCEL" },
      }),
    ).toBe(1);
  });
  it('accepts a parent owned sanitized appeal attachment and refuses peers, staff uploads and unrelated evidence IDs',async()=>{
    const f=fixture,c=await criterion(),id=(await record(c)).ids[0],image=await require('sharp')({create:{width:16,height:16,channels:3,background:'#336699'}}).png().toBuffer();
    const denied=await upload('records/'+id+'/appeal/document',image,'synthetic.png',f.teacherAgent);expect(denied.status).toBe(404);
    const wrong=await upload('records/'+randomUUID()+'/appeal/document',image,'synthetic.png',f.parent);expect(wrong.status).toBe(404);
    expect((await upload('records/'+id+'/appeal/document',Buffer.from('<svg onload="alert(1)"/>'),'bad.svg',f.parent)).status).toBe(400);
    const document=await upload('records/'+id+'/appeal/document',image,'synthetic.png',f.parent);expect(document.status,JSON.stringify(document.data)).toBe(201);
    const stored=await fixtures.disciplineEvidence.findUnique({where:{id:document.data.id}});expect(stored.document).not.toContain(image.toString('base64'));
    expect((await f.parent.send('/discipline/records/'+id+'/appeal','POST',{version:0,reason,evidenceId:randomUUID()})).status).toBe(404);
    await post('records/'+id+'/appeal',{version:0,reason,evidenceId:document.data.id},f.parent);
    expect((await f.parent.send('/discipline/records/'+id+'/appeal/document')).status).toBe(200);
    expect((await f.teacherAgent.send('/discipline/records/'+id+'/appeal/document')).status).toBe(404);
    expect((await f.a.send('/discipline/records/'+id+'/appeal/document')).status).toBe(200);
  });
  it("rejects late appeals, closed-quarter edits and archived criteria", async () => {
    const f = fixture,
      c = await criterion(),
      id = (await record(c)).ids[0];
    await tick(day(add(f.d, 4)) + "T10:00:00Z");
    expect(
      (
        await f.parent.send("/discipline/records/" + id + "/appeal", "POST", {
          version: 0,
          reason,
        })
      ).status,
    ).toBe(409);
    await post("criteria/bulk", { ids: [c.id], action: "DELETE", reason });
    expect(
      (await fixtures.studentPointCriterion.findUnique({ where: { id: c.id } }))
        .active,
    ).toBe(false);
    expect(
      (
        await f.a.send(
          "/discipline/records",
          "POST",
          giving(c, { date: day(add(f.d, 4)) }),
        )
      ).status,
    ).toBe(404);
    await fixtures.term.update({
      where: { id: f.term.id },
      data: { status: "CLOSED" },
    });
    expect(
      (
        await f.a.send("/discipline/records/" + id + "/change", "POST", {
          version: 0,
          action: "VOID",
          reason,
        })
      ).status,
    ).toBe(409);
  });
  it("freezes threshold versions, creates one task and revokes awards after cancellation", async () => {
    const f = fixture,
      c = await criterion("REWARD", {
        points: 20,
        rules: rules({ maximum: 20 }),
      }),
      id = (await record(c)).ids[0],
      task = (await list()).tasks.find((x: any) => x.key === "AWARD:bronze");
    expect(task).toBeTruthy();
    await post("tasks/" + task.id, { version: 0, status: "PROPOSED", reason });
    expect(
      (
        await f.parent.send("/discipline/tasks/" + task.id, "POST", {
          version: 1,
          status: "APPROVED",
          reason,
        })
      ).status,
    ).toBe(403);
    await post("tasks/" + task.id, { version: 1, status: "APPROVED", reason });
    await post("records/" + id + "/change", {
      version: 0,
      action: "VOID",
      reason,
    });
    expect((await list()).tasks.find((x: any) => x.id === task.id).status).toBe(
      "REVOKED",
    );
    expect(
      (await f.a.send("/discipline/export/certificates?termId=" + f.term.id))
        .status,
    ).toBe(400);
    const config =
      require("../apps/api/dist/discipline-rules").disciplineDefaults;
    await post("settings", {
      version: 0,
      reason,
      ...config,
      awards: config.awards.map((x: any) => ({
        ...x,
        threshold: x.threshold + 1,
      })),
    });
    expect(
      (await f.a.send("/discipline/meta?termId=" + f.term.id)).data.termConfig
        .awards[0].threshold,
    ).toBe(20);
  });
  it("deletes only unused criteria and rejects unaudited writes or deletion of history", async () => {
    const c = await criterion();
    await post("criteria/bulk", { ids: [c.id], action: "DELETE", reason });
    expect(await fixtures.studentPointCriterion.count()).toBe(0);
    const used = await criterion(),
      id = (await record(used)).ids[0];
    await expect(db.studentPoint.delete({ where: { id } })).rejects.toThrow();
    await expect(
      db.disciplineSettings.create({
        data: { schoolId: "school", config: {} },
      }),
    ).rejects.toThrow();
  });
  it("rechecks suggestion sources, homeroom scope and acceptance idempotence", async () => {
    const f = fixture,
      l = await open();
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: f.teacher.id },
    });
    await criterion("PENALTY", { rules: rules({ source: "LATE" }) });
    await fixtures.journalParticipant.update({
      where: {
        lessonId_studentId: {
          lessonId: l.lesson.id,
          studentId: f.students[0].id,
        },
      },
      data: { attendance: "LATE" },
    });
    const q = await f.teacherAgent.send(
      "/discipline/suggestions?termId=" + f.term.id,
    );
    expect(q.status, JSON.stringify(q.data)).toBe(200);
    expect(q.data.items).toHaveLength(1);
    await post(
      "suggestions",
      {
        sourceKey: q.data.items[0].sourceKey,
        accept: true,
        requestKey: randomUUID(),
        termId: f.term.id,
        reason,
      },
      f.teacherAgent,
    );
    expect((await list()).summary.penalty).toBe(2);
    expect(
      (await f.teacherAgent.send("/discipline/suggestions?termId=" + f.term.id))
        .data.items,
    ).toHaveLength(0);
    expect((await f.parent.send("/discipline/suggestions")).status).toBe(403);
  });
});
async function upload(
  path: string,
  buffer: Buffer,
  filename: string,
  who = fixture.a,
) {
  const body = new FormData();
  body.set("file", new Blob([new Uint8Array(buffer)]), filename);
  const response = await domainFixtureFetch(fixtures,base + "/api/discipline/" + path, {
    method: "POST",
    headers: {
      cookie: [...who.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
      origin: process.env.APP_ORIGIN!,
      "x-csrf-token": who.csrf,
    },
    body,
  });
  return { status: response.status, data: await response.json() };
}
function xlsx(mode: string, rows: string[][]) {
  const {
      worksheet,
      workbookParts,
    } = require("../apps/api/dist/xlsx-workbook"),
    { zipParts } = require("../apps/api/dist/teacher-xlsx");
  const headers =
    mode === "criteria"
      ? [
          "Nomi",
          "Toifa",
          "Ball",
          "Ball turi",
          "Og‘irlik",
          "Kimga",
          "Kim beradi",
          "Izoh majburiy",
          "Holat",
        ]
      : ["O‘quvchi kodi", "Mezon kodi", "Ball", "Sana", "Izoh"];
  return zipParts(
    workbookParts(
      [
        {
          name: "Yoriqnoma",
          xml: worksheet([["maktabcrm:discipline-" + mode + ":v1"]], []),
        },
        {
          name: "Malumotlar",
          xml: worksheet(
            [headers, ...rows],
            headers.map(() => 22),
          ),
        },
        {
          name: "Namuna",
          xml: worksheet(
            [headers],
            headers.map(() => 22),
          ),
        },
      ],
      1,
    ),
  );
}
describe("discipline private files, controlled import, SMS queue and certificates", () => {
  it.each([
    ["PENALTY", "CRITERIA"],
    ["REWARD", "CRITERIA"],
    ["PENALTY", "RECORDS"],
    ["REWARD", "RECORDS"],
  ])(
    "round-trips the actual Uzbek %s %s template through preview and confirmation",
    async (kind, mode) => {
      const f = fixture,
        template = await f.a.send(
          "/discipline/import/template?" + new URLSearchParams({ kind, mode }),
        );
      expect(template.status).toBe(200);
      expect(template.headers.get("cache-control")).toContain("no-store");
      const parts = await readXlsx(template.data),
        example = sheetCells(parts["xl/worksheets/sheet3.xml"])[1].map(
          (c) => c.value,
        );
      const instructions = sheetCells(parts["xl/worksheets/sheet1.xml"])
        .flat()
        .map((c) => c.value)
        .join(" ");
      expect(instructions).not.toMatch(
        /FIXED|RANGE|LIGHT|MEDIUM|HEAVY|TEACHER|HOMEROOM|DEPUTY|DIRECTOR|YES|NO|ACTIVE|ARCHIVED/,
      );
      if (mode === "CRITERIA") {
        expect(example.slice(3)).toEqual([
          "Qat’iy",
          "Yengil",
          "Hamma",
          "O‘qituvchi;Sinf rahbari;Zavuch;Direktor",
          "Ha",
          "Faol",
        ]);
        expect(example[0]).toBe(
          kind === "PENALTY" ? "Darsga kechikish" : "Darsda faol qatnashish",
        );
      } else {
        expect(example[1]).toBe(kind === "PENALTY" ? "JM-001" : "RM-001");
        // As the workbook instructs, substitute real school codes for the illustrative codes.
        const c = await criterion(kind);
        example[0] = f.students[0].studentNo;
        example[1] = c.code;
      }
      const { worksheet } = require("../apps/api/dist/xlsx-workbook"),
        { zipParts } = require("../apps/api/dist/teacher-xlsx");
      const header = sheetCells(parts["xl/worksheets/sheet2.xml"])[0].map(
        (c) => c.value,
      );
      parts["xl/worksheets/sheet2.xml"] = worksheet(
        [header, example],
        header.map(() => 25),
      );
      const preview = await upload(
        "import?" + new URLSearchParams({ kind, mode }),
        await zipParts(parts),
        "ozbekcha-shablon.xlsx",
      );
      expect(preview.status, JSON.stringify(preview.data)).toBe(201);
      expect(preview.data.rows[0].state, JSON.stringify(preview.data)).toBe(
        "NEW",
      );
      const saved = await post("import/" + preview.data.id + "/confirm", {
        reason,
        updateExisting: false,
      });
      expect(saved).toEqual({ imported: 1, skipped: 0 });
      if (mode === "CRITERIA") {
        const c = await fixtures.studentPointCriterion.findFirst({
          where: { kind },
        });
        expect(c.rules).toMatchObject({
          pointType: "FIXED",
          severity: "LIGHT",
          noteRequired: true,
          givers: ["TEACHER", "HOMEROOM", "DEPUTY", "DIRECTOR"],
        });
      } else expect(await fixtures.studentPoint.count()).toBe(1);
    },
  );
  it("accepts Uzbek apostrophe variants and ranges, but rejects unknown choices and malformed ranges", async () => {
    const row = [
      "Sun’iy oraliq mezon",
      "Intizom",
      "1–5",
      "Oraliq",
      "O'rta",
      "1–4;5-9;10-11",
      "O'qituvchi;Sinf rahbari",
      "Yo'q",
      "Arxivlangan",
    ];
    const rows = [
      row,
      ...[
        [3, "qatty"],
        [4, "juda ogir"],
        [5, "12-13"],
        [6, "Admin"],
        [7, "balki"],
        [8, "noma’lum"],
        [2, "5-1"],
        [2, "-2"],
      ].map(([col, value], i) => {
        const r = [...row];
        r[0] += " " + i;
        r[Number(col)] = String(value);
        return r;
      }),
    ];
    const p = await upload(
      "import?kind=PENALTY&mode=CRITERIA",
      await xlsx("criteria", rows),
      "tanlovlar.xlsx",
    );
    expect(p.data.rows.map((r: any) => r.state)).toEqual([
      "NEW",
      ...Array(8).fill("ERROR"),
    ]);
    expect(
      await post("import/" + p.data.id + "/confirm", {
        reason,
        updateExisting: false,
      }),
    ).toEqual({ imported: 1, skipped: 8 });
    const c = await fixtures.studentPointCriterion.findFirst();
    expect(c.active).toBe(false);
    expect(c.rules).toMatchObject({
      pointType: "RANGE",
      maximum: 5,
      severity: "MEDIUM",
      noteRequired: true,
      grades: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      givers: ["TEACHER", "HOMEROOM"],
    });
  });
  it("previews criteria rows, imports only valid rows and rechecks owner and expiry", async () => {
    const bytes = await xlsx("criteria", [
        [
          "Synthetic imported criterion",
          "Intizom",
          "2",
          "FIXED",
          "LIGHT",
          "ALL",
          "TEACHER;HOMEROOM;DEPUTY;DIRECTOR",
          "YES",
          "ACTIVE",
        ],
        [
          "",
          "Intizom",
          "abc",
          "FIXED",
          "LIGHT",
          "ALL",
          "TEACHER",
          "YES",
          "ACTIVE",
        ],
      ]),
      preview = await upload(
        "import?kind=PENALTY&mode=CRITERIA",
        bytes,
        "synthetic.xlsx",
      );
    expect(preview.status, JSON.stringify(preview.data)).toBe(201);
    expect(preview.data.rows.map((x: any) => x.state)).toEqual([
      "NEW",
      "ERROR",
    ]);
    expect(await fixtures.studentPointCriterion.count()).toBe(0);
    const body = { reason, updateExisting: false },
      saved = await post("import/" + preview.data.id + "/confirm", body);
    expect(saved).toEqual({ imported: 1, skipped: 1 });
    expect(await post("import/" + preview.data.id + "/confirm", body)).toEqual(
      saved,
    );
    expect(await fixtures.studentPointCriterion.count()).toBe(1);
    expect(
      (
        await fixture.parent.send(
          "/discipline/import/" + preview.data.id + "/confirm",
          "POST",
          body,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await upload(
          "import?kind=PENALTY&mode=CRITERIA",
          Buffer.from("not an xlsx"),
          "synthetic.xlsx",
        )
      ).status,
    ).toBe(400);
  });
  it("imports historical rows through the same seven-day, permission and point rules", async () => {
    const f = fixture,
      c = await criterion("REWARD"),
      bytes = await xlsx("records", [
        [
          f.students[0].studentNo,
          c.code,
          "2",
          f.d,
          "Synthetic historical event",
        ],
      ]),
      preview = await upload(
        "import?kind=REWARD&mode=RECORDS",
        bytes,
        "synthetic.xlsx",
      );
    expect(preview.status, JSON.stringify(preview.data)).toBe(201);
    await post("import/" + preview.data.id + "/confirm", {
      reason,
      updateExisting: false,
    });
    expect((await list()).summary.reward).toBe(2);
    expect(
      (
        await upload(
          "import?kind=REWARD&mode=RECORDS",
          bytes,
          "synthetic.xlsx",
          f.teacherAgent,
        )
      ).status,
    ).toBe(403);
  });
  it("encrypts sanitized evidence, rejects foreign file IDs, and scopes downloads to the child", async () => {
    const f = fixture,
      sharp = require("sharp"),
      image = await sharp({
        create: { width: 16, height: 16, channels: 3, background: "#336699" },
      })
        .png()
        .toBuffer(),
      uploadResult = await upload("evidence", image, "synthetic.png");
    expect(uploadResult.status, JSON.stringify(uploadResult.data)).toBe(201);
    const stored = await fixtures.disciplineEvidence.findUnique({
      where: { id: uploadResult.data.id },
    });
    expect(stored.document).not.toContain(image.toString("base64"));
    const c = await criterion("PENALTY", {
        rules: rules({ severity: "HEAVY" }),
      }),
      id = (await record(c, { evidenceId: uploadResult.data.id })).ids[0];
    expect((await list()).summary.pending).toBe(1);
    await post("records/" + id + "/change", {
      version: 0,
      action: "APPROVE",
      reason,
    });
    expect(
      (await f.parent.send("/discipline/records/" + id + "/evidence")).status,
    ).toBe(200);
    expect(
      (await f.teacherAgent.send("/discipline/records/" + id + "/evidence"))
        .status,
    ).toBe(404);
    const fake = await upload(
      "evidence",
      Buffer.from('<svg onload="alert(1)"/>'),
      "synthetic.svg",
    );
    expect(fake.status).toBe(400);
  });
  it("reserves SMS once and rechecks consent before claim, without using a real provider", async () => {
    const f = fixture,
      { SmsProvider } = require("../apps/api/dist/sms-provider");
    vi.spyOn(SmsProvider.prototype, "ready").mockReturnValue(true);
    const send = vi
      .spyOn(SmsProvider.prototype, "send")
      .mockResolvedValue({ state: "ACCEPTED", id: "synthetic-provider-id" });
    await fixtures.guardian.update({
      where: { id: f.guardian.id },
      data: { phone: "+998901112233" },
    });
    f.parent = await agent(f.users.PARENT.id);
    const budget = await f.a.send("/community/sms-budget", "POST", {
      version: 0,
      month: f.d.slice(0, 7),
      limit: 100,
      reason,
    });
    expect(budget.status, JSON.stringify(budget.data)).toBe(201);
    const c = await criterion("REWARD"),
      b = giving(c);
    await post("records", b);
    await post("records", b);
    const queue = await fixtures.disciplineNotice.findMany({
      where: { userId: f.users.PARENT.id },
    });
    expect(queue).toHaveLength(1);
    expect(queue[0].state).toBe("QUEUED");
    const worker = app.get(
      require("../apps/api/dist/discipline-sms").DisciplineSms,
    );
    await worker.once();
    await worker.once();
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      (
        await fixtures.disciplineNotice.findUnique({
          where: { id: queue[0].id },
        })
      ).state,
    ).toBe("ACCEPTED");
    await record(c, { duplicateConfirmed: true });
    await post("preference", { enabled: false }, f.parent);
    await worker.once();
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("exports a designed certificate only after director approval, then revokes it on cancellation", async () => {
    const f = fixture,
      c = await criterion("REWARD", {
        points: 20,
        rules: rules({ maximum: 20 }),
      }),
      id = (await record(c)).ids[0],
      task = (await list()).tasks.find((x: any) => x.key === "AWARD:bronze");
    expect(
      (await f.a.send("/discipline/export/certificates?termId=" + f.term.id))
        .status,
    ).toBe(400);
    await post("tasks/bulk", {
      items: [{ id: task.id, version: 0 }],
      status: "PROPOSED",
      reason,
    });
    await post("tasks/bulk", {
      items: [{ id: task.id, version: 1 }],
      status: "APPROVED",
      reason,
    });
    const pdf = await f.a.send(
      "/discipline/export/certificates?termId=" + f.term.id,
    );
    expect(pdf.status, JSON.stringify(pdf.data)).toBe(200);
    expect(pdf.data.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.data.includes(Buffer.from("/Subtype /Image"))).toBe(true);
    await post("records/" + id + "/change", {
      version: 0,
      action: "VOID",
      reason,
    });
    expect(
      (await f.a.send("/discipline/export/certificates?termId=" + f.term.id))
        .status,
    ).toBe(400);
  });
});
describe("discipline KPI source", () => {
  it("uses per-pupil class discipline and excludes personal staff points", async () => {
    const f = fixture;
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: f.teacher.id },
    });
    const reward = await criterion("REWARD", {
        points: 4,
        rules: rules({ maximum: 4 }),
      }),
      penalty = await criterion();
    await record(reward);
    await record(penalty);
    await fixtures.staffPointEvent.create({
      data: {
        schoolId: "school",
        staffId: f.teacher.id,
        requestKey: randomUUID(),
        kind: "REWARD",
        points: 999,
        date: add(f.d, 0),
        note: "Synthetic historical staff event",
      },
    });
    const source = app.get(
        require("../apps/api/dist/kpi-studio-sources").KpiStudioSources,
      ),
      raw = await db.$transaction((tx: any) =>
        source.raw(
          tx,
          { schoolId: "school", term: f.term },
          { id: f.teacher.id },
          { source: "POINTS", subjectIds: [] },
          f.d,
          f.d,
          [],
          { own: [], parallel: [] },
        ),
      );
    expect(raw.count).toBe(2);
    expect(raw.value).toBe(1);
    expect(raw.detail).toContain("Sinf intizomi");
  });
});
describe("discipline threshold notifications", () => {
  it("assigns a conversation task and notifies the homeroom and guardian once at the threshold", async () => {
    const f = fixture;
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: f.teacher.id },
    });
    const c = await criterion("PENALTY", {
      points: 5,
      rules: rules({ maximum: 5 }),
    });
    await record(c);
    const tasks = (await list()).tasks;
    expect(tasks.filter((x: any) => x.kind === "ACTION")).toHaveLength(1);
    expect(
      JSON.stringify((await f.teacherAgent.send("/community/inbox")).data),
    ).toContain("Sinf rahbari suhbati");
    expect(
      JSON.stringify((await f.parent.send("/community/inbox")).data),
    ).toContain("Intizom chorasi");
    await record(c, { duplicateConfirmed: true });
    expect(
      await fixtures.communication.count({
        where: { schoolId: "school", requestKey: tasks[0].id },
      }),
    ).toBe(1);
  });
});
describe("discipline boundary projections", () => {
  it("keeps a maximum-length criterion name in the ledger while delivering a valid inbox title", async () => {
    const name = "S".repeat(200),
      c = await criterion("REWARD", { name });
    await record(c);
    expect((await list()).items[0].criterionName).toBe(name);
    const inbox = (await fixture.parent.send("/community/inbox")).data;
    expect(inbox.items).toHaveLength(1);
    expect(inbox.items[0].title.length).toBeLessThanOrEqual(200);
  });
  it("rejects a generic assistant staff profile without a teaching, homeroom or deputy role", async () => {
    const f = fixture;
    await fixtures.staffProfile.create({
      data: {
        schoolId: "school",
        userId: f.users.ASSISTANT.id,
        employeeNo: "SYN_OTHER",
        kind: "STAFF",
        staffType: "OTHER",
        position: "Synthetic support",
        firstName: "Synthetic",
        lastName: "Support",
        startDate: f.start,
      },
    });
    expect((await f.assistant.send("/discipline/meta")).status).toBe(403);
  });
});
describe("discipline teacher directory scope", () => {
  it("does not expose current pupils through an ended class assignment without an owned lesson roster", async () => {
    const f = fixture;
    await fixtures.classTeachingPlan.create({
      data: {
        schoolId: "school",
        classId: f.classes[1].id,
        subjectId: f.subject.id,
        teacherId: f.teacher.id,
        mode: "WHOLE_CLASS",
        startDate: f.start,
        endDate: add(f.d, 1),
      },
    });
    await tick(day(add(f.d, 2)) + "T10:00:00Z");
    const meta = await f.teacherAgent.send(
      "/discipline/meta?termId=" + f.term.id,
    );
    expect(meta.status, JSON.stringify(meta.data)).toBe(200);
    expect(meta.data.classes.some((x: any) => x.id === f.classes[0].id)).toBe(
      true,
    );
    expect(meta.data.pupils.some((x: any) => x.id === f.students[0].id)).toBe(
      true,
    );
    expect(meta.data.classes.some((x: any) => x.id === f.classes[1].id)).toBe(
      false,
    );
    expect(meta.data.pupils.some((x: any) => x.id === f.students[2].id)).toBe(
      false,
    );
  });
});
describe("discipline lesson picker scope", () => {
  it("cannot widen teacher lesson access by supplying another class ID", async () => {
    const f = fixture;
    const u = await fixtures.user.create({
        data: {
          schoolId: "school",
          login: "synthetic_other_teacher",
          name: "Synthetic other teacher",
          role: "TEACHER",
          passwordHash: f.users.TEACHER.passwordHash,
        },
      }),
      teacher = await fixtures.staffProfile.create({
        data: {
          schoolId: "school",
          userId: u.id,
          employeeNo: "SYN_OTHER_TEACHER",
          kind: "TEACHER",
          staffType: "TEACHER",
          position: "Teacher",
          firstName: "Synthetic",
          lastName: "Other",
          startDate: f.start,
        },
      });
    await fixtures.staffSubject.create({
      data: {
        schoolId: "school",
        staffId: teacher.id,
        subjectId: f.subject.id,
      },
    });
    const room = await fixtures.room.create({
        data: {
          schoolId: "school",
          code: "SYN_SECOND_ROOM",
          name: "Synthetic second room",
          capacity: 30,
          type: "GENERAL",
        },
      }),
      plan = await fixtures.classTeachingPlan.create({
        data: {
          schoolId: "school",
          classId: f.classes[1].id,
          subjectId: f.subject.id,
          teacherId: teacher.id,
          mode: "WHOLE_CLASS",
          startDate: add(f.d, 0),
          endDate: f.until,
        },
      }),
      source = await fixtures.scheduleLesson.create({
        data: {
          schoolId: "school",
          termId: f.term.id,
          slotId: f.slots[0].id,
          planId: plan.id,
          teacherId: teacher.id,
          roomId: room.id,
          startDate: add(f.d, 0),
          endDate: f.until,
          seriesId: randomUUID(),
        },
      });
    const opened = await f.a.send("/journal/lessons/open", "POST", {
      sourceId: source.id,
      date: f.d,
    });
    expect(opened.status, JSON.stringify(opened.data)).toBe(201);
    const all = await f.a.send(
      "/discipline/lessons?date=" + f.d + "&classId=" + f.classes[1].id,
    );
    expect(all.data.items).toHaveLength(1);
    const hidden = await f.teacherAgent.send(
      "/discipline/lessons?date=" + f.d + "&classId=" + f.classes[1].id,
    );
    expect(hidden.status, JSON.stringify(hidden.data)).toBe(200);
    expect(hidden.data.items).toHaveLength(0);
  });
});

describe("director approval center discipline decisions", () => {
  const center = "/director-approvals";
  it("approves proposed awards through the original workflow and returns proposals for correction", async () => {
    const c = await criterion("REWARD", {
      points: 20,
      rules: rules({ maximum: 20 }),
    });
    await record(c);
    const task = (await list()).tasks.find(
      (x: any) => x.key === "AWARD:bronze",
    );
    await post("tasks/" + task.id, { version: 0, status: "PROPOSED", reason });
    let response = await fixture.a.send(center);
    expect(
      response.data.items.some(
        (x: any) => x.id === task.id && x.kind === "AWARD",
      ),
    ).toBe(true);
    const body = {
      kind: "AWARD",
      version: 1,
      key: randomUUID(),
      action: "REJECT",
      reason,
    };
    response = await fixture.a.send(
      center + "/" + task.id + "/decide",
      "POST",
      body,
    );
    expect(response.status, JSON.stringify(response.data)).toBe(201);
    expect(
      (
        await fixtures.disciplineTask.findUniqueOrThrow({
          where: { id: task.id },
        })
      ).status,
    ).toBe("OPEN");
    await post("tasks/" + task.id, { version: 2, status: "PROPOSED", reason });
    response = await fixture.a.send(
      center + "/" + task.id + "/decide",
      "POST",
      { ...body, version: 3, key: randomUUID(), action: "APPROVE" },
    );
    expect(response.status, JSON.stringify(response.data)).toBe(201);
    expect(
      (
        await fixtures.disciplineTask.findUniqueOrThrow({
          where: { id: task.id },
        })
      ).status,
    ).toBe("APPROVED");
  });
});
