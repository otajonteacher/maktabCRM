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
const require = createRequire(import.meta.url);
require("reflect-metadata");
const { PrismaClient } = require("@prisma/client"),
  { PrismaPg } = require("@prisma/adapter-pg");
const { createApp } = require("../apps/api/dist/app"),
  { digest, token, decrypt } = require("../apps/api/dist/crypto"),
  { totp } = require("../apps/api/dist/auth");
const { Database } = require("../apps/api/dist/database"),
  { JournalService } = require("../apps/api/dist/journal");
if (
  process.env.MAKTABCRM_TEST_DB !== "1" ||
  !/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(
    new URL(process.env.DATABASE_URL!).pathname,
  )
)
  throw Error("Separate test database required");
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
  if (fixture)
    for (const a of [
      fixture.a,
      fixture.teacherAgent,
      fixture.parent,
      fixture.student,
      fixture.assistant,
      fixture.accountant,
    ])
      await a.prepare();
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
      notifications: true,
      confirmedById: users.DIRECTOR.id,
      validFrom: start,
    },
  });
  const a = await agent(users.DIRECTOR.id),
    teacherAgent = await agent(users.TEACHER.id),
    parent = await agent(users.PARENT.id),
    student = await agent(users.STUDENT.id),
    assistant = await agent(users.ASSISTANT.id),
    accountant = await agent(users.ACCOUNTANT.id);
  await fixtures.schoolClass.update({
    where: { id: classes[0].id },
    data: { homeroomTeacherId: teacher.id },
  });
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
afterEach(() => vi.useRealTimers());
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
const query = (f = fixture) =>
  new URLSearchParams({
    termId: f.term.id,
    scopeId: f.plan.id,
    from: f.d,
    to: day(add(f.d, 28)),
  }).toString();
function saveBody(
  d: any,
  studentId = fixture.students[0].id,
  score: number | null = 80,
) {
  return {
    version: d.lesson.version,
    assessmentId: d.assessments[0].id,
    topic: "Synthetic equations",
    privateNote: "Private teacher note",
    marks: [
      {
        studentId,
        score,
        status: score === null ? "PENDING" : "SCORED",
        comment: "Synthetic private comment",
        visibleComment: false,
        version:
          d.marks.find(
            (m: any) =>
              m.studentId === studentId &&
              m.assessmentId === d.assessments[0].id,
          )?.version ?? -1,
      },
    ],
    attendance: [],
  };
}
const policy = (f = fixture, extra = {}) => ({
  academicYearId: f.year.id,
  subjectId: f.subject.id,
  effectiveFrom: day(f.start),
  minimumCount: 1,
  rounding: "INTEGER",
  annualPrecision: "EXACT",
  retake: "LAST",
  reason: "Synthetic approved grading rule",
  ...extra,
});

const request = (f = fixture, extra = {}) => ({
  studentId: f.students[0].id,
  date: f.d,
  endDate: f.d,
  reason: "ILLNESS",
  ordinals: [],
  note: "Synthetic reason",
  notifyParents: true,
  requestKey: randomUUID(),
  ...extra,
});
async function submit(a = fixture.parent, extra = {}) {
  const r = await a.send(
    "/student-excuses/create",
    "POST",
    request(fixture, extra),
  );
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  return r.data.id;
}
async function detail(id: string, a = fixture.a) {
  const r = await a.send("/student-excuses/" + id);
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  return r.data;
}
async function approve(id: string, a = fixture.a) {
  const d = await detail(id);
  return a.send("/student-excuses/" + id + "/approve", "POST", {
    version: d.version,
    reason: "",
  });
}
async function upload(
  id: string,
  bytes: Buffer,
  filename: string,
  a = fixture.parent,
) {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)]), filename);
  const r = await domainFixtureFetch(fixtures,base + "/api/student-excuses/" + id + "/document", {
    method: "POST",
    headers: {
      cookie: [...a.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
      origin: process.env.APP_ORIGIN!,
      "x-csrf-token": a.csrf,
    },
    body: form,
  });
  return { status: r.status, data: await r.json() };
}
describe("student excuses: real APIs and scoped workflow", () => {
  it("denies unauthenticated, student, accountant and ordinary assistant access", async () => {
    const anon = new Agent();
    await anon.prepare();
    expect((await anon.send("/student-excuses/list", "POST", {})).status).toBe(
      401,
    );
    for (const a of [fixture.student, fixture.accountant, fixture.assistant])
      expect((await a.send("/student-excuses/list", "POST", {})).status).toBe(
        403,
      );
  });
  it("parents see only linked children and cannot forge approval, files or other-child IDs", async () => {
    const f = fixture;
    expect(
      (
        await f.parent.send(
          "/student-excuses/create",
          "POST",
          request(f, { studentId: f.students[1].id }),
        )
      ).status,
    ).toBe(404);
    const own = await submit(),
      other = await submit(f.a, { studentId: f.students[1].id });
    expect((await f.parent.send("/student-excuses/" + other)).status).toBe(404);
    expect(
      (await f.parent.send("/student-excuses/" + other + "/document")).status,
    ).toBe(404);
    expect((await approve(own, f.parent)).status).toBe(403);
    const list = await f.parent.send("/student-excuses/list", "POST", {});
    expect(list.data.students.map((x: any) => x.id)).toEqual([
      f.students[0].id,
    ]);
    expect(JSON.stringify(list.data)).not.toContain(f.students[1].id);
  });
  it("keeps pending requests out of attendance and the grade block until approved", async () => {
    const f = fixture,
      id = await submit();
    const before = await f.teacherAgent.send("/journal/grid?" + query());
    expect(
      before.data.attendance.some((x: any) => x.attendance === "EXCUSED"),
    ).toBe(false);
    expect((await approve(id, f.teacherAgent)).status).toBe(201);
    const after = await f.teacherAgent.send("/journal/grid?" + query());
    expect(
      after.data.attendance.some(
        (x: any) =>
          x.studentId === f.students[0].id && x.attendance === "EXCUSED",
      ),
    ).toBe(true);
    expect(
      (
        await f.teacherAgent.send("/journal/marks/quick", "POST", {
          sourceId: f.source.id,
          date: f.d,
          studentId: f.students[0].id,
          score: 90,
          version: -1,
        })
      ).data.code,
    ).toBe("JOURNAL_ABSENT");
  });
  it("ordinary subject teachers cannot read medical requests or create them", async () => {
    const f = fixture;
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: null },
    });
    expect(
      (await f.teacherAgent.send("/student-excuses/list", "POST", {})).status,
    ).toBe(403);
    expect(
      (await f.teacherAgent.send("/student-excuses/create", "POST", request()))
        .status,
    ).toBe(403);
  });
  it("homeroom teachers cannot inspect another class through filters or IDs", async () => {
    const f = fixture,
      id = await submit(f.a, { studentId: f.students[2].id });
    expect((await f.teacherAgent.send("/student-excuses/" + id)).status).toBe(
      404,
    );
    expect(
      (
        await f.teacherAgent.send("/student-excuses/list", "POST", {
          classId: f.classes[1].id,
        })
      ).status,
    ).toBe(403);
  });
  it("requires deputy approval above 3 days and a real document for long illness", async () => {
    const f = fixture,
      id = await submit(f.parent, { endDate: day(add(f.d, 3)) });
    expect((await approve(id, f.teacherAgent)).status).toBe(403);
    expect((await approve(id)).status).toBe(400);
    const d = await detail(id);
    expect(d.impact).toMatchObject({
      days: 4,
      requiresDeputy: true,
      documentRequired: true,
    });
  });
  it("accepts sanitised PDF, encrypts it at rest and allows long approval", async () => {
    const f = fixture,
      id = await submit(f.parent, { endDate: day(add(f.d, 3)) });
    const { PDFDocument } = require("pdf-lib");
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText("Synthetic medical document");
    const up = await upload(id, Buffer.from(await pdf.save()), "medical.pdf");
    expect(up.status, JSON.stringify(up.data)).toBe(201);
    const stored = await fixtures.studentExcuse.findUnique({ where: { id } });
    // Random Base64 ciphertext can contain "PDF". Check the authenticated
    // envelope and the actual decrypted bytes instead of a short substring.
    const envelope = stored.document.split(".");
    expect(envelope).toHaveLength(3);
    expect(
      envelope.slice(0, 2).map((part: string) => Buffer.from(part, "base64").length),
    ).toEqual([12, 16]);
    expect(stored.documentMime).toBe("application/pdf");
    const doc = await f.parent.send("/student-excuses/" + id + "/document");
    expect(doc.status).toBe(200);
    expect(doc.data.subarray(0, 5).toString()).toBe("%PDF-");
    const plainDocument = doc.data.toString("base64");
    expect(stored.document).not.toBe(plainDocument);
    expect(decrypt(stored.document)).toBe(plainDocument);
    expect(Buffer.from(envelope[2], "base64").length).toBe(
      Buffer.byteLength(plainDocument),
    );
    expect(doc.headers.get("cache-control")).toContain("no-store");
    expect((await approve(id)).status).toBe(201);
  });
  it("rejects fake, scripted PDF and oversized uploads", async () => {
    const id = await submit();
    expect(
      (await upload(id, Buffer.from("<script>bad</script>"), "medical.pdf"))
        .status,
    ).toBe(400);
    const { PDFDocument, PDFName, PDFString } = require("pdf-lib");
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.catalog.set(
      PDFName.of("OpenAction"),
      pdf.context.obj({
        S: PDFName.of("JavaScript"),
        JS: PDFString.of("alert(1)"),
      }),
    );
    expect(
      (await upload(id, Buffer.from(await pdf.save()), "medical.pdf")).status,
    ).toBe(400);
    expect(
      (await upload(id, Buffer.alloc(2 * 1024 * 1024 + 1), "large.png")).status,
    ).toBe(413);
  });
  it("re-encodes genuine image documents and rejects disguised SVG", async () => {
    const id = await submit();
    const image = await require("sharp")({
      create: { width: 32, height: 32, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    expect((await upload(id, image, "medical.png")).status).toBe(201);
    expect(
      (await upload(id, Buffer.from('<svg onload="alert(1)"/>'), "fake.png"))
        .status,
    ).toBe(400);
  });
  it("applies partial-day S only to selected lessons", async () => {
    const f = fixture;
    await fixtures.scheduleLesson.create({
      data: {
        ...f.source,
        id: randomUUID(),
        slotId: f.slots[1].id,
        seriesId: randomUUID(),
      },
    });
    const id = await submit(f.parent, { ordinals: [2] });
    expect((await approve(id)).status).toBe(201);
    const g = await f.teacherAgent.send("/journal/grid?" + query());
    const c1 = g.data.columns.find(
        (c: any) => c.date === f.d && c.ordinal === 1,
      ),
      c2 = g.data.columns.find((c: any) => c.date === f.d && c.ordinal === 2);
    expect(
      g.data.attendance.some(
        (x: any) => x.lessonId === c1.key && x.attendance === "EXCUSED",
      ),
    ).toBe(false);
    expect(
      g.data.attendance.some(
        (x: any) => x.lessonId === c2.key && x.attendance === "EXCUSED",
      ),
    ).toBe(true);
  });
  it("computes preview from published timetable and validates ordinals and dates", async () => {
    const f = fixture,
      b = request();
    delete (b as any).requestKey;
    const r = await f.parent.send("/student-excuses/preview", "POST", b);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(r.data).toMatchObject({ days: 1, lessons: 1 });
    expect(
      (
        await f.parent.send("/student-excuses/preview", "POST", {
          ...b,
          ordinals: [0],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await f.parent.send(
          "/student-excuses/create",
          "POST",
          request(f, { date: day(add(f.d, -8)) }),
        )
      ).status,
    ).toBe(400);
  });
  it("retroactively converts ABSENT, audits it, marks control not submitted and cancels pending absence SMS", async () => {
    const f = fixture,
      d = await open();
    await fixtures.journalParticipant.update({
      where: {
        lessonId_studentId: {
          lessonId: d.lesson.id,
          studentId: f.students[0].id,
        },
      },
      data: { attendance: "ABSENT" },
    });
    const c = await fixtures.journalAssessment.create({
      data: {
        schoolId: "school",
        lessonId: d.lesson.id,
        kind: "CONTROL",
        name: "Synthetic control",
      },
    });
    const id = await submit();
    expect((await approve(id)).status).toBe(201);
    expect(
      await db.journalParticipant.findUnique({
        where: {
          lessonId_studentId: {
            lessonId: d.lesson.id,
            studentId: f.students[0].id,
          },
        },
      }),
    ).toMatchObject({ attendance: "EXCUSED" });
    expect(
      await db.journalMark.findFirst({ where: { assessmentId: c.id } }),
    ).toMatchObject({ status: "NOT_SUBMITTED", score: null });
    expect(
      await db.auditEvent.count({
        where: { action: "ATTENDANCE_EXCUSE_APPLIED" },
      }),
    ).toBe(1);
  });
  it("rejects with required reason, leaves ABSENT and queues a parent notice", async () => {
    const f = fixture,
      id = await submit();
    expect(
      (
        await f.teacherAgent.send(
          "/student-excuses/" + id + "/reject",
          "POST",
          { version: 0, reason: "" },
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await f.teacherAgent.send(
          "/student-excuses/" + id + "/reject",
          "POST",
          { version: 0, reason: "Synthetic insufficient basis" },
        )
      ).status,
    ).toBe(201);
    expect((await detail(id)).status).toBe("REJECTED");
    expect(
      await db.attendanceNotice.count({ where: { event: "EXCUSE_REJECTED" } }),
    ).toBe(1);
  });
  it("prevents double approval, extra owner/status fields and CSRF bypass", async () => {
    const f = fixture,
      id = await submit();
    expect(
      (
        await f.parent.send("/student-excuses/create", "POST", {
          ...request(),
          status: "APPROVED",
        })
      ).status,
    ).toBe(400);
    expect((await approve(id)).status).toBe(201);
    expect(
      (
        await f.a.send("/student-excuses/" + id + "/approve", "POST", {
          version: 0,
          reason: "",
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await f.a.send(
          "/student-excuses/" + id + "/cancel",
          "POST",
          { version: 1, reason: "Synthetic reason" },
          { "x-csrf-token": "" },
        )
      ).status,
    ).toBe(403);
  });
  it("replays identical request keys without duplicating records", async () => {
    const f = fixture,
      b = request();
    const a = await f.parent.send("/student-excuses/create", "POST", b),
      c = await f.parent.send("/student-excuses/create", "POST", b);
    expect(c.data.id).toBe(a.data.id);
    expect(await db.studentExcuse.count()).toBe(1);
  });
  it("merges overlapping pending dates into one request, retaining history", async () => {
    const f = fixture;
    const a = await submit(f.parent, { endDate: day(add(f.d, 1)) }),
      b = await submit(f.parent, {
        date: day(add(f.d, 1)),
        endDate: day(add(f.d, 2)),
      });
    expect(a).not.toBe(b);
    expect((await detail(a)).status).toBe("MERGED");
    const list = await f.a.send("/student-excuses/list", "POST", {});
    expect(list.data.items).toHaveLength(1);
    expect(list.data.items[0].days).toBe(3);
    expect(
      await db.studentExcuseEvent.count({ where: { action: "MERGED" } }),
    ).toBe(1);
  });
  it("merges overlapping approved intervals without losing cancellation restoration", async () => {
    const f = fixture,
      a = await submit(f.parent, { reason: "FAMILY" });
    expect((await approve(a)).status).toBe(201);
    const b = await submit(f.parent, {
      reason: "FAMILY",
      endDate: day(add(f.d, 1)),
    });
    expect((await approve(b)).status).toBe(201);
    expect((await detail(a)).status).toBe("MERGED");
    expect((await detail(b)).endDate).toBe(day(add(f.d, 1)));
  });
  it("restores attendance on cancellation and keeps all actions audited", async () => {
    const f = fixture,
      d = await open(),
      id = await submit();
    expect((await approve(id)).status).toBe(201);
    expect(
      (
        await f.a.send("/student-excuses/" + id + "/cancel", "POST", {
          version: 1,
          reason: "Synthetic cancellation",
        })
      ).status,
    ).toBe(201);
    expect(
      await db.journalParticipant.findUnique({
        where: {
          lessonId_studentId: {
            lessonId: d.lesson.id,
            studentId: f.students[0].id,
          },
        },
      }),
    ).toMatchObject({ attendance: "UNKNOWN" });
    expect((await detail(id)).history.map((h: any) => h.action)).toEqual([
      "CREATED",
      "APPROVED",
      "CANCELLED",
    ]);
  });
  it("does not mutate a locked quarter", async () => {
    const f = fixture,
      d = await open(),
      id = await submit();
    await fixtures.journalTermState.create({
      data: {
        schoolId: "school",
        termId: f.term.id,
        closedAt: new Date(),
        results: [],
        version: 0,
      },
    });
    const r = await approve(id);
    expect(r.status, JSON.stringify(r.data)).toBe(409);
    expect((await detail(id)).status).toBe("PENDING");
    expect(
      await db.journalParticipant.findUnique({
        where: {
          lessonId_studentId: {
            lessonId: d.lesson.id,
            studentId: f.students[0].id,
          },
        },
      }),
    ).toMatchObject({ attendance: "UNKNOWN" });
  });
  it("parents cannot export, while a homeroom export is private and scoped", async () => {
    const f = fixture;
    await submit();
    await submit(f.a, { studentId: f.students[2].id });
    expect(
      (await f.parent.send("/student-excuses/export", "POST", {})).status,
    ).toBe(403);
    const ex = await f.teacherAgent.send("/student-excuses/export", "POST", {});
    expect(ex.status).toBe(201);
    expect(ex.headers.get("cache-control")).toContain("no-store");
    expect(ex.data.subarray(0, 2).toString()).toBe("PK");
    expect(
      await db.auditEvent.count({
        where: { action: "ATTENDANCE_EXCUSE_EXPORTED" },
      }),
    ).toBe(1);
  });
  it("the active OIBDO deputy approves long requests but an MMIBDO cannot manage medical records", async () => {
    const f = fixture;
    const profile = await fixtures.staffProfile.create({
      data: {
        schoolId: "school",
        userId: f.users.ASSISTANT.id,
        employeeNo: "SD1",
        lastName: "Synthetic",
        firstName: "Deputy",
        kind: "STAFF",
        position: "Deputy",
        staffType: "OIBDO",
        employmentStatus: "ACTIVE",
        startDate: f.start,
      },
    });
    const id = await submit(f.parent, {
      reason: "FAMILY",
      endDate: day(add(f.d, 3)),
    });
    expect((await approve(id, f.assistant)).status).toBe(201);
    await fixtures.staffProfile.update({
      where: { id: profile.id },
      data: { staffType: "MMIBDO" },
    });
    expect(
      (await f.assistant.send("/student-excuses/list", "POST", {})).status,
    ).toBe(403);
  });
  it("school duty does not reduce attendance percentage and no absence notice is created", async () => {
    const f = fixture,
      id = await submit(f.parent, { reason: "COMPETITION" });
    expect((await approve(id)).status).toBe(201);
    const d = await f.teacherAgent.send("/attendance/lesson", "POST", {
      sourceId: f.source.id,
      date: f.d,
    });
    expect(d.data.rows[0].excuse.schoolDuty).toBe(true);
    const save = await f.teacherAgent.send("/attendance/save", "POST", {
      sourceId: f.source.id,
      date: f.d,
      version: d.data.version,
      rows: d.data.rows.map((p: any) => ({
        studentId: p.id,
        status: p.excuse ? "EXCUSED" : "PRESENT",
        note: "",
      })),
      finalize: true,
      reason: "",
    });
    expect(save.status, JSON.stringify(save.data)).toBe(201);
    const month = await f.teacherAgent.send("/attendance/month", "POST", {
      classId: f.classes[0].id,
      month: f.d.slice(0, 7),
    });
    expect(month.status, JSON.stringify(month.data)).toBe(201);
    expect(
      month.data.rows.find((p: any) => p.id === f.students[0].id).known,
    ).toBe(0);
    expect(
      month.data.rows.find((p: any) => p.id === f.students[1].id).rate,
    ).toBe(100);
    expect(
      await db.attendanceNotice.count({
        where: { event: { in: ["ABSENT", "SKIP"] } },
      }),
    ).toBe(0);
  });
  it("a lesson teacher confirms early return, keeps earlier S and ends later projections", async () => {
    const f = fixture,
      second = await fixtures.scheduleLesson.create({
        data: {
          ...f.source,
          id: randomUUID(),
          slotId: f.slots[1].id,
          seriesId: randomUUID(),
        },
      });
    const id = await submit(f.parent, { endDate: day(add(f.d, 2)) });
    expect((await approve(id)).status).toBe(201);
    await open();
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: null },
    });
    const ret = await f.teacherAgent.send(
      "/student-excuses/" + id + "/return",
      "POST",
      { sourceId: second.id, date: f.d, version: 1, reason: "" },
    );
    expect(ret.status, JSON.stringify(ret.data)).toBe(201);
    const first = await f.teacherAgent.send("/attendance/lesson", "POST", {
        sourceId: f.source.id,
        date: f.d,
      }),
      later = await f.teacherAgent.send("/attendance/lesson", "POST", {
        sourceId: second.id,
        date: f.d,
      });
    expect(
      first.data.rows.find((p: any) => p.id === f.students[0].id).status,
    ).toBe("EXCUSED");
    expect(
      later.data.rows.find((p: any) => p.id === f.students[0].id).excuse,
    ).toBe(null);
    expect(
      (
        await f.parent.send("/student-excuses/" + id + "/return", "POST", {
          sourceId: second.id,
          date: f.d,
          version: 2,
          reason: "",
        })
      ).status,
    ).toBe(403);
  });
  it("cancels S applied when a lesson was opened after approval", async () => {
    const f = fixture,
      id = await submit();
    expect((await approve(id)).status).toBe(201);
    const d = await open();
    expect(
      (
        await f.a.send("/student-excuses/" + id + "/cancel", "POST", {
          version: 1,
          reason: "Synthetic cancelled after open",
        })
      ).status,
    ).toBe(201);
    expect(
      await db.journalParticipant.findUnique({
        where: {
          lessonId_studentId: {
            lessonId: d.lesson.id,
            studentId: f.students[0].id,
          },
        },
      }),
    ).toMatchObject({ attendance: "UNKNOWN" });
  });
  it("flags more than 15 distinct excused days in a quarter without double counting overlap", async () => {
    const f = fixture,
      id = await submit(f.parent, {
        reason: "FAMILY",
        endDate: day(add(f.d, 15)),
      });
    expect((await approve(id)).status).toBe(201);
    const list = await f.a.send("/student-excuses/list", "POST", {
      tab: "ACTIVE",
    });
    expect(list.data.items[0]).toMatchObject({
      reviewRequired: true,
      termDays: 16,
    });
  });

  it("cancels already queued absence SMS atomically when an excuse is approved", async () => {
    const f = fixture,
      provider = app.get(require("../apps/api/dist/sms-provider").SmsProvider),
      spy = vi.spyOn(provider, "ready").mockReturnValue(true);
    try {
      await fixtures.guardian.update({
        where: { id: f.guardian.id },
        data: { phone: "+998900000099" },
      });
      f.parent = await agent(f.users.PARENT.id);
      const d = await f.teacherAgent.send("/attendance/lesson", "POST", {
        sourceId: f.source.id,
        date: f.d,
      });
      const saved = await f.teacherAgent.send("/attendance/save", "POST", {
        sourceId: f.source.id,
        date: f.d,
        version: 0,
        rows: d.data.rows.map((p: any) => ({
          studentId: p.id,
          status: p.id === f.students[0].id ? "ABSENT" : "PRESENT",
          note: "",
        })),
        finalize: true,
        reason: "",
      });
      expect(saved.status, JSON.stringify(saved.data)).toBe(201);
      expect(
        await db.attendanceNotice.count({
          where: { event: "ABSENT", smsState: "QUEUED" },
        }),
      ).toBe(1);
      const id = await submit();
      expect((await approve(id)).status).toBe(201);
      expect(
        await db.attendanceNotice.count({
          where: { event: "ABSENT", smsState: "QUEUED" },
        }),
      ).toBe(0);
      expect(
        await db.attendanceNotice.count({
          where: { event: "ABSENT", smsState: "SKIPPED" },
        }),
      ).toBe(1);
      expect((await db.attendanceSeal.findFirst()).finalizedAt).not.toBe(null);
    } finally {
      spy.mockRestore();
    }
  });
  it("allows a linked parent to attach the requested document to a homeroom-created request", async () => {
    const f = fixture,
      id = await submit(f.teacherAgent, { endDate: day(add(f.d, 3)) });
    const image = await require("sharp")({
      create: { width: 32, height: 32, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    expect((await upload(id, image, "requested.png")).status).toBe(201);
    expect((await approve(id)).status).toBe(201);
  });
  it("rolls back approval, attendance and history when the required audit fails", async () => {
    const f = fixture,
      d = await open(),
      id = await submit();
    const service = app.get(JournalService),
      spy = vi
        .spyOn(service, "record")
        .mockRejectedValueOnce(Error("Synthetic audit failure"));
    try {
      expect((await approve(id)).status).toBe(500);
    } finally {
      spy.mockRestore();
    }
    expect((await detail(id)).status).toBe("PENDING");
    expect(
      await db.journalParticipant.findUnique({
        where: {
          lessonId_studentId: {
            lessonId: d.lesson.id,
            studentId: f.students[0].id,
          },
        },
      }),
    ).toMatchObject({ attendance: "UNKNOWN" });
    expect(
      await db.studentExcuseEvent.count({
        where: { excuseId: id, action: "APPROVED" },
      }),
    ).toBe(0);
  });
  it("retains administrative access to archived medical request history after departure", async () => {
    const f = fixture,
      id = await submit();
    expect((await approve(id)).status).toBe(201);
    await fixtures.classEnrollment.updateMany({
      where: { studentId: f.students[0].id },
      data: { endDate: f.start },
    });
    const d = await detail(id);
    expect(d.id).toBe(id);
    const list = await f.a.send("/student-excuses/list", "POST", {
      tab: "ALL",
    });
    expect(list.data.items.some((e: any) => e.id === id)).toBe(true);
    expect(list.data.students.some((p: any) => p.id === f.students[0].id)).toBe(
      false,
    );
  });
  it("delivers budgeted workflow SMS and rechecks the guardian before the next delivery", async () => {
    const f = fixture,
      provider = app.get(require("../apps/api/dist/sms-provider").SmsProvider),
      worker = app.get(
        require("../apps/api/dist/attendance-worker").AttendanceWorker,
      );
    await fixtures.guardian.update({
      where: { id: f.guardian.id },
      data: { phone: "+998900000009" },
    });
    await fixtures.smsBudget.create({
      data: { schoolId: "school", month: f.d.slice(0, 7), limit: 50 },
    });
    const ready = vi.spyOn(provider, "ready").mockReturnValue(true),
      send = vi
        .spyOn(provider, "send")
        .mockResolvedValue({ state: "ACCEPTED", id: "synthetic-excuse-sms" });
    try {
      const id = await submit(f.a, { endDate: day(add(f.d, 3)) });
      expect(
        await db.attendanceNotice.count({
          where: { event: "EXCUSE_DOCUMENT_REQUESTED", smsState: "QUEUED" },
        }),
      ).toBe(1);
      await worker.once();
      expect(send).toHaveBeenCalledTimes(1);
      expect(
        await db.attendanceNotice.count({
          where: { event: "EXCUSE_DOCUMENT_REQUESTED", smsState: "ACCEPTED" },
        }),
      ).toBe(1);
      expect(
        (
          await f.a.send("/student-excuses/" + id + "/reject", "POST", {
            version: 0,
            reason: "Synthetic unverified request",
          })
        ).status,
      ).toBe(201);
      await fixtures.guardian.update({
        where: { id: f.guardian.id },
        data: { notifyAttendance: false },
      });
      await worker.once();
      expect(send).toHaveBeenCalledTimes(1);
      expect(
        await db.attendanceNotice.count({
          where: { event: "EXCUSE_REJECTED", smsState: "SKIPPED" },
        }),
      ).toBe(1);
    } finally {
      ready.mockRestore();
      send.mockRestore();
    }
  });
  it("permits approval in an upcoming automatic quarter while retaining closed-quarter protection", async () => {
    const f = fixture;
    await fixtures.scheduleLesson.update({
      where: { id: f.source.id },
      data: { endDate: add(f.d, 7), version: { increment: 1 } },
    });
    await fixtures.term.update({
      where: { id: f.term.id },
      data: { endDate: add(f.d, 6) },
    });
    await fixtures.term.create({
      data: {
        schoolId: "school",
        academicYearId: f.year.id,
        name: "Synthetic upcoming quarter",
        order: 2,
        startDate: add(f.d, 7),
        endDate: f.end,
        status: "PLANNED",
        autoCalendar: true,
      },
    });
    const id = await submit(f.parent, {
      date: day(add(f.d, 7)),
      endDate: day(add(f.d, 7)),
    });
    expect((await approve(id)).status).toBe(201);
  });
});
