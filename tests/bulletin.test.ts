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
const { PrismaClient, Prisma } = require("@prisma/client"),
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
    ["report-studio", "ReportStudio"],
    ["staff-notifications", "StaffNotificationWorker"],
    ["kpi-studio-worker", "KpiStudioWorker"],
    ["attendance-worker", "AttendanceWorker"],
    ["substitution-worker", "SubstitutionWorker"],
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
const month = () => fixture.d.slice(0, 7);
const draft = (extra: any = {}) => ({
  requestKey: randomUUID(),
  kind: "ANNOUNCEMENT",
  channel: "PLATFORM",
  title: "Synthetic important notice",
  body: "Synthetic school announcement",
  audience: { type: "STAFF", ids: [] },
  publishAt: new Date(Date.now() - 1000).toISOString(),
  pinned: true,
  ...extra,
});
async function post(path: string, body: any, who = fixture.a) {
  if (path === "/community/communications" && !body.previewToken) {
    const p = await who.send("/community/communications/preview", "POST", body);
    expect(p.status, JSON.stringify(p.data)).toBe(201);
    body = { ...body, previewToken: p.data.previewToken };
  }
  const r = await who.send(path, "POST", body);
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  return r.data;
}
async function published(b: any) {
  const c = await post("/community/communications", b);
  return post("/community/communications/" + c.id + "/publish", {
    version: c.version,
    reason,
  });
}
async function criterion(kind = "REWARD", points = 5) {
  return post("/student-points/criteria", {
    version: 0,
    kind,
    name: "Synthetic participation criterion",
    points,
    active: true,
    reason,
  });
}
const pointBody = (
  lessonId: string,
  criterionId: string,
  studentId = fixture.students[0].id,
) => ({
  requestKey: randomUUID(),
  lessonId,
  criterionId,
  studentId,
  note: "Synthetic participation",
});
const teacherRules = (extra: any = {}) => ({
  effectiveMonth: month(),
  criteria: [
    {
      key: "journal",
      name: "Synthetic timely journal",
      staffKind: "TEACHER",
      position: "",
      source: "JOURNAL",
      weight: 60,
      maximum: 100,
    },
    {
      key: "learning",
      name: "Synthetic learning",
      staffKind: "TEACHER",
      position: "",
      source: "ACHIEVEMENT",
      weight: 40,
      maximum: 100,
    },
  ],
  reason,
  ...extra,
});
const evaluation = (extra: any = {}) => ({
  staffId: fixture.teacher.id,
  month: month(),
  version: 0,
  manual: [],
  reason,
  ...extra,
});
async function completeJournal() {
  const f = fixture,
    d = await open();
  const b = {
    version: d.lesson.version,
    assessmentId: d.assessments[0].id,
    topic: "Synthetic completed lesson",
    privateNote: "Private synthetic note must stay private",
    marks: [],
    attendance: d.students.map((p: any) => ({
      studentId: p.id,
      attendance: "PRESENT",
      attendanceNote: "Private synthetic attendance note",
    })),
  };
  await post("/journal/lessons/" + d.lesson.id + "/save", b, f.teacherAgent);
  return d;
}
const message = (extra: any = {}) => ({
  key: randomUUID(),
  kind: "MESSAGE",
  category: "GENERAL",
  title: "Synthetic one-way bulletin",
  body: "{o‘quvchi}: Synthetic verified message for {sinf}.",
  selector: {
    profileKind: "GUARDIAN",
    classIds: [fixture.classes[0].id],
    groupIds: [],
    ids: [],
  },
  sms: false,
  telegram: false,
  publishAt: new Date(Date.now() + 60000).toISOString(),
  pinned: false,
  banner: false,
  requireAck: false,
  version: 0,
  ...extra,
});
async function bulletinDraft(b: any, who = fixture.a) {
  const preview = await who.send("/bulletin/preview", "POST", b);
  expect(preview.status, JSON.stringify(preview.data)).toBe(201);
  const saved = await who.send("/bulletin/posts", "POST", {
    ...b,
    fingerprint: preview.data.fingerprint,
  });
  expect(saved.status, JSON.stringify(saved.data)).toBe(201);
  return saved.data;
}
async function bulletinSend(
  id: string,
  version: number,
  who = fixture.a,
  action = "submit",
) {
  const ready = await who.send("/bulletin/posts/" + id + "/ready", "POST", {});
  expect(ready.status, JSON.stringify(ready.data)).toBe(201);
  const sent = await who.send("/bulletin/posts/" + id + "/" + action, "POST", {
    key: randomUUID(),
    version,
    reason: "Synthetic reviewed bulletin publication",
    fingerprint: ready.data.fingerprint,
  });
  expect(sent.status, JSON.stringify(sent.data)).toBe(201);
  return sent.data;
}
describe("bulletin studio: scoped one-way workflow", () => {
  it.each(["Asia/Tashkent", "Pacific/Honolulu", "UTC"])(
    "initializes the catalog with a real current session in database timezone %s",
    async (zone) => {
      await tick(new Date(vi.getRealSystemTime()).toISOString());
      const journal = app.get(JournalService),
        original = journal.transaction.bind(journal),
        transaction = vi
          .spyOn(journal, "transaction")
          .mockImplementation((r: any, work: any, readOnly: any, others: any) =>
            original(
              r,
              async (tx: any) => {
                await tx.$queryRaw`SELECT set_config('TimeZone',${zone},true)`;
                return work(tx);
              },
              readOnly,
              others,
            ),
          );
      try {
        const response = await fixture.a.send("/bulletin/catalog");
        expect(response.status, JSON.stringify(response.data)).toBe(200);
        expect(response.data.templates).toHaveLength(22);
        expect(await fixtures.bulletinTemplateVersion.count()).toBe(22);
        expect(
          await fixtures.auditEvent.count({
            where: {
              action: "BULLETIN_TEMPLATE_CREATED",
              entityId: { in: response.data.templates.map((t: any) => t.id) },
            },
          }),
        ).toBe(22);
      } finally {
        transaction.mockRestore();
      }
    },
  );
  it.each(["Asia/Tashkent", "Pacific/Honolulu", "UTC"])(
    "keeps expired, idle and changed sessions outside bulletin RLS in database timezone %s",
    async (zone) => {
      const now = vi.getRealSystemTime();
      await tick(new Date(now).toISOString());
      const user = fixture.users.DIRECTOR,
        session = await fixtures.session.findUnique({
          where: { tokenHash: digest(fixture.a.cookies.get("maktab_session")) },
        });
      const allowed = (actorId = user.id, schoolId = "school", sessionId = session.id) =>
        db.$transaction(async (tx: any) => {
          await tx.$queryRaw`SELECT set_config('TimeZone',${zone},true),set_config('app.bulletin_actor',${actorId},true),set_config('app.bulletin_school',${schoolId},true),set_config('app.bulletin_session',${sessionId},true)`;
          const [row] =
            await tx.$queryRaw`SELECT public.bulletin_context_valid('school') AS allowed`;
          return row.allowed;
        });
      expect(await allowed()).toBe(true);
      expect(await allowed(user.id, "other")).toBe(false);
      expect(await allowed(fixture.users.TEACHER.id)).toBe(false);
      await fixtures.session.update({
        where: { id: session.id },
        data: { expiresAt: new Date(now - 60000) },
      });
      expect(await allowed()).toBe(false);
      await fixtures.session.update({
        where: { id: session.id },
        data: {
          expiresAt: new Date(now + 43200000),
          lastSeenAt: new Date(now - 91 * 60000),
        },
      });
      expect(await allowed()).toBe(false);
      await fixtures.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(now) },
      });
      await fixtures.user.update({
        where: { id: user.id },
        data: { securityVersion: { increment: 1 } },
      });
      expect(await allowed()).toBe(false);
      await fixtures.session.update({
        where: { id: session.id },
        data: { securityVersion: user.securityVersion + 1 },
      });
      expect(await allowed()).toBe(true);

      // Director accounts are protected against deactivation. Test the inactive
      // session owner with a teacher and that teacher's own valid session.
      const teacher = fixture.users.TEACHER;
      const teacherSession = await fixtures.session.findUniqueOrThrow({
        where: { tokenHash: digest(fixture.teacherAgent.cookies.get("maktab_session")) },
      });
      expect(await allowed(teacher.id, "school", teacherSession.id)).toBe(true);
      await fixtures.user.update({
        where: { id: teacher.id },
        data: { active: false },
      });
      expect(await allowed(teacher.id, "school", teacherSession.id)).toBe(false);
    },
  );
  it("rolls back a failed catalog initialization, exposes only a safe phase code and recovers on retry", async () => {
    const config = app.get(
        require("../apps/api/dist/bulletin-config").BulletinConfig,
      ),
      privateText = "synthetic-secret-cookie-student-postgresql-private-host",
      error = new Prisma.PrismaClientKnownRequestError(privateText, {
        code: "P2028",
        clientVersion: "synthetic",
      }),
      choices = vi.spyOn(config.core, "choices").mockRejectedValueOnce(error);
    try {
      const failed = await fixture.a.send("/bulletin/catalog");
      expect(failed.status).toBe(500);
      expect(failed.data).toEqual({
        message:
          "Axborotnoma sozlamalari yuklanmadi. Texnik kod: BLT-CHOICES-P2028.",
      });
      expect(JSON.stringify(failed.data)).not.toContain(privateText);
      expect(await fixtures.bulletinTemplate.count()).toBe(0);
      expect(await fixtures.bulletinTemplateVersion.count()).toBe(0);
      expect(
        await fixtures.auditEvent.count({
          where: {
            action: "BULLETIN_TEMPLATE_CREATED",
            actorId: fixture.users.DIRECTOR.id,
          },
        }),
      ).toBe(0);
      const retry = await fixture.a.send("/bulletin/catalog");
      expect(retry.status, JSON.stringify(retry.data)).toBe(200);
      expect(retry.data.templates).toHaveLength(22);
      expect(await fixtures.bulletinTemplateVersion.count()).toBe(22);
      expect(
        await fixtures.auditEvent.count({
          where: {
            action: "BULLETIN_TEMPLATE_CREATED",
            actorId: fixture.users.DIRECTOR.id,
          },
        }),
      ).toBe(22);
    } finally {
      choices.mockRestore();
    }
  });
  it("requires authentication and sender scope and rejects extra reply and Telegram fields", async () => {
    const f = fixture,
      anon = new Agent();
    expect((await anon.send("/bulletin/catalog")).status).toBe(401);
    expect((await f.parent.send("/bulletin/catalog")).status).toBe(403);
    expect(
      (
        await f.a.send("/bulletin/preview", "POST", {
          ...message(),
          replies: true,
        })
      ).status,
    ).toBe(400);
    expect(
      (await f.a.send("/bulletin/preview", "POST", message({ telegram: true })))
        .status,
    ).toBe(400);
    expect(
      (
        await f.teacherAgent.send(
          "/bulletin/preview",
          "POST",
          message({
            selector: {
              profileKind: "GUARDIAN",
              classIds: [f.classes[1].id],
              groupIds: [],
              ids: [],
            },
          }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await f.teacherAgent.send(
          "/bulletin/preview",
          "POST",
          message({ category: "FINANCE" }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await f.a.send(
          "/bulletin/preview",
          "POST",
          message({
            category: "FINANCE",
            selector: {
              profileKind: "STUDENT",
              classIds: [f.classes[0].id],
              groupIds: [],
              ids: [],
            },
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await f.a.send(
          "/bulletin/preview",
          "POST",
          message({
            selector: {
              profileKind: "GUARDIAN",
              classIds: [f.classes[0].id],
              groupIds: [],
              ids: [],
              smart: "DEBT",
            },
          }),
        )
      ).status,
    ).toBe(400);
    const c = await f.teacherAgent.send("/bulletin/catalog");
    expect(c.status, JSON.stringify(c.data)).toBe(200);
    expect(c.data.classes.map((x: any) => x.id)).toEqual([f.classes[0].id]);
  });
  it("previews without sending, saves once, publishes an immutable revision and rechecks each child before showing family text", async () => {
    const f = fixture,
      b = message(),
      before = await fixtures.communication.count(),
      preview = await f.a.send("/bulletin/preview", "POST", b);
    expect(preview.status).toBe(201);
    expect(preview.data.summary.recipients).toBe(1);
    expect(await fixtures.communication.count()).toBe(before);
    const saved = await bulletinDraft(b);
    expect(
      (
        await f.a.send("/bulletin/posts", "POST", {
          ...b,
          fingerprint: preview.data.fingerprint,
        })
      ).data.id,
    ).toBe(saved.id);
    await bulletinSend(saved.id, saved.version);
    expect(
      await fixtures.bulletinRevision.count({ where: { postId: saved.id } }),
    ).toBe(2);
    const post = await fixtures.bulletinPost.findUnique({
      where: { id: saved.id },
    });
    expect(
      (
        await f.a.send(
          "/community/communications/" + post.currentId + "/publish",
          "POST",
          { version: 0, reason },
        )
      ).status,
    ).toBe(404);
    await tick(new Date(Date.now() + 61000).toISOString());
    const feed = await f.parent.send("/bulletin/inbox");
    expect(feed.status, JSON.stringify(feed.data)).toBe(200);
    expect(feed.data.items).toHaveLength(1);
    expect(feed.data.items[0].body).toContain("Pupil 0");
    expect(feed.data.items[0].body).not.toContain("{o‘quvchi}");
    const receipt = feed.data.items[0].receiptId;
    expect(
      (await f.student.send("/bulletin/inbox/" + receipt + "/ack", "POST", {}))
        .status,
    ).toBe(404);
    expect(
      (await f.parent.send("/bulletin/inbox/" + receipt + "/ack", "POST", {}))
        .status,
    ).toBe(201);
    expect(
      (
        await fixtures.communicationRecipient.findUnique({
          where: { id: receipt },
        })
      ).acknowledgedAt,
    ).toBeTruthy();
  });
  it("keeps templates private and creates audited, immutable template versions", async () => {
    const f = fixture,
      c = await f.a.send("/bulletin/catalog");
    expect(c.status, JSON.stringify(c.data)).toBe(200);
    expect(c.data.templates).toHaveLength(22);
    const system = c.data.templates.find(
        (t: any) => t.key === "ATTENDANCE" && t.language === "uz",
      ),
      body = {
        id: system.id,
        name: system.name,
        category: system.category,
        language: "uz",
        body: "{o‘quvchi}: Synthetic revised attendance template.",
        version: 0,
        reason,
      };
    expect(
      (await f.teacherAgent.send("/bulletin/templates", "POST", body)).status,
    ).toBe(403);
    expect((await f.a.send("/bulletin/templates", "POST", body)).status).toBe(
      201,
    );
    expect(
      await fixtures.bulletinTemplateVersion.count({
        where: { templateId: system.id },
      }),
    ).toBe(2);
    await expect(
      db.bulletinTemplateVersion.updateMany({
        where: { templateId: system.id },
        data: { body: "tampered" },
      }),
    ).rejects.toThrow();
  });
});

describe("bulletin studio: approval, source and privacy boundaries", () => {
  it("defers ordinary messages through quiet hours and keeps mandatory financial mail protected", async () => {
    const f = fixture;
    await tick(f.d + "T17:00:00Z");
    const p = await f.a.send(
      "/bulletin/preview",
      "POST",
      message({ publishAt: new Date().toISOString() }),
    );
    expect(p.status, JSON.stringify(p.data)).toBe(201);
    expect(p.data.summary.firstAt).toContain("T02:00:00.000Z");
    expect(new Date(p.data.summary.firstAt).getDate()).not.toBe(
      new Date().getDate(),
    );
    const u = await f.a.send(
      "/bulletin/preview",
      "POST",
      message({ category: "URGENT", publishAt: new Date().toISOString() }),
    );
    expect(u.status).toBe(201);
    expect(u.data.summary.requiresApproval).toBe(true);
    expect(new Date(u.data.summary.firstAt).getTime()).toBeLessThanOrEqual(
      Date.now(),
    );
  });
  it("enforces approval for a scoped teacher without widening the audience and preserves the owner", async () => {
    const f = fixture,
      cat = await f.a.send("/bulletin/settings");
    const {
      quietStart,
      quietEnd,
      dailyLimit,
      dedupeMinutes,
      smsUnitPrice,
      version,
    } = cat.data;
    expect(
      (
        await f.a.send("/bulletin/settings", "POST", {
          quietStart,
          quietEnd,
          dailyLimit,
          dedupeMinutes,
          smsUnitPrice,
          version,
          approvalThreshold: 1,
          reason,
        })
      ).status,
    ).toBe(201);
    const draft = await bulletinDraft(
      message({ category: "URGENT" }),
      f.teacherAgent,
    );
    await bulletinSend(draft.id, draft.version, f.teacherAgent);
    const pending = await fixtures.bulletinPost.findUnique({
      where: { id: draft.id },
    });
    expect(pending.state).toBe("PENDING");
    expect((await f.parent.send("/bulletin/inbox")).data.total).toBe(0);
    expect(
      (
        await f.teacherAgent.send(
          "/bulletin/posts/" + draft.id + "/approve",
          "POST",
          { key: randomUUID(), version: pending.version, reason },
        )
      ).status,
    ).toBe(403);
    await bulletinSend(draft.id, pending.version, f.a, "approve");
    const live = await fixtures.bulletinPost.findUnique({
        where: { id: draft.id },
      }),
      c = await fixtures.communication.findUnique({
        where: { id: live.currentId },
      });
    expect(c.createdById).toBe(f.users.TEACHER.id);
    expect(
      await fixtures.communicationRecipient.count({
        where: { communicationId: c.id },
      }),
    ).toBe(1);
  });
  it("keeps scheduled revisions editable and prevents cancelling an already sent message", async () => {
    const f = fixture,
      draft = await bulletinDraft(
        message({ publishAt: new Date(Date.now() + 86400000).toISOString() }),
      );
    await bulletinSend(draft.id, draft.version);
    const d = await f.a.send("/bulletin/posts/" + draft.id);
    expect(d.status, JSON.stringify(d.data)).toBe(200);
    const input = {
      ...d.data.input,
      key: randomUUID(),
      title: "Synthetic revised future bulletin",
    };
    const preview = await f.a.send("/bulletin/preview", "POST", input);
    expect(preview.status).toBe(201);
    const edit = await f.a.send(
      "/bulletin/posts/" + draft.id + "/edit",
      "POST",
      { ...input, fingerprint: preview.data.fingerprint },
    );
    expect(edit.status, JSON.stringify(edit.data)).toBe(201);
    expect(
      await fixtures.bulletinRevision.count({ where: { postId: draft.id } }),
    ).toBe(3);
    const immediate = await bulletinDraft(
      message({
        key: randomUUID(),
        title: "Synthetic immediate bulletin",
        body: "Synthetic distinct immediate content.",
        publishAt: new Date().toISOString(),
      }),
    );
    await bulletinSend(immediate.id, immediate.version);
    const sent = await fixtures.bulletinPost.findUnique({
      where: { id: immediate.id },
    });
    expect(
      (
        await f.a.send("/bulletin/posts/" + sent.id + "/cancel", "POST", {
          key: randomUUID(),
          version: sent.version,
          reason,
        })
      ).status,
    ).toBe(409);
  });
  it("honors optional preferences, rejects stale versions, and retains mandatory messages", async () => {
    const f = fixture,
      pr = await f.parent.send("/bulletin/preferences");
    const {
        attendance,
        grades,
        discipline,
        announcements,
        cabinet,
        sms,
        version,
      } = pr.data,
      b = {
        attendance,
        grades,
        discipline,
        announcements: false,
        cabinet,
        sms: false,
        version,
      };
    expect(
      (await f.parent.send("/bulletin/preferences", "POST", b)).status,
    ).toBe(201);
    expect(
      (await f.parent.send("/bulletin/preferences", "POST", b)).status,
    ).toBe(409);
    const optional = await f.a.send("/bulletin/preview", "POST", message());
    expect(optional.data.summary.suppressed).toBe(1);
    const urgent = await f.a.send(
      "/bulletin/preview",
      "POST",
      message({ category: "URGENT" }),
    );
    expect(urgent.data.summary.suppressed).toBe(0);
    expect((await f.parent.send("/bulletin/settings")).status).toBe(403);
    expect(
      (
        await f.teacherAgent.send("/bulletin/rules", "POST", {
          key: "ATTENDANCE",
          enabled: true,
          sms: false,
          quiet: true,
          dailyLimit: 1,
          version: 0,
          reason,
        })
      ).status,
    ).toBe(403);
  });
  it("rechecks every family child on read, search, counts and attachment authorization", async () => {
    const f = fixture;
    await fixtures.studentGuardian.create({
      data: { cabinetAccess:true,
        schoolId: "school",
        studentId: f.students[1].id,
        guardianId: f.guardian.id,
        relationship: "FATHER",
        notifications: true,
        confirmedById: f.users.DIRECTOR.id,
        validFrom: new Date(Date.now() - 60000),
      },
    });
    f.parent = await agent(f.users.PARENT.id);
    const b = message({
        selector: {
          profileKind: "GUARDIAN",
          classIds: [],
          groupIds: [],
          ids: [],
        },
        publishAt: new Date().toISOString(),
      }),
      draft = await bulletinDraft(b);
    await bulletinSend(draft.id, draft.version);
    const p = await fixtures.bulletinPost.findUnique({
        where: { id: draft.id },
      }),
      receipt = await fixtures.communicationRecipient.findFirst({
        where: { communicationId: p.currentId },
      });
    expect((await f.parent.send("/bulletin/inbox")).data.total).toBe(1);
    await fixtures.studentGuardian.updateMany({
      where: { guardianId: f.guardian.id, studentId: f.students[0].id },
      data: { validTo: new Date(Date.now() - 1000) },
    });
    f.parent = await agent(f.users.PARENT.id);
    const inbox = await f.parent.send("/bulletin/inbox");
    expect(inbox.status).toBe(200);
    expect(inbox.data.total).toBe(0);
    expect(inbox.data.unread).toBe(0);
    expect(
      (
        await f.parent.send(
          "/bulletin/inbox/" + receipt.id + "/ack",
          "POST",
          {},
        )
      ).status,
    ).toBe(404);
    expect((await f.parent.send("/bulletin/posts/" + draft.id)).status).toBe(
      403,
    );
    expect(
      (await f.parent.send("/bulletin/attachments/" + randomUUID())).status,
    ).toBe(404);
  });
  it("publishes active announcements, records seen separately, never bulk-acknowledges and reminds only unseen recipients", async () => {
    const f = fixture,
      d = await bulletinDraft(
        message({
          kind: "ANNOUNCEMENT",
          category: "PARENTS_MEETING",
          body: "Synthetic upcoming school meeting.",
          publishAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
          pinned: true,
          banner: true,
          requireAck: true,
        }),
      );
    await bulletinSend(d.id, d.version);
    const feed = await f.parent.send("/bulletin/inbox?tab=announcements"),
      item = feed.data.items[0];
    expect(item.requireAck).toBe(true);
    expect(
      (
        await f.parent.send(
          "/bulletin/inbox/" + item.receiptId + "/seen",
          "POST",
          {},
        )
      ).status,
    ).toBe(201);
    let receipt = await fixtures.communicationRecipient.findUnique({
      where: { id: item.receiptId },
    });
    expect(receipt.seenAt).toBeTruthy();
    expect(receipt.readAt).toBeNull();
    expect(receipt.acknowledgedAt).toBeNull();
    await f.parent.send("/bulletin/inbox/read-all", "POST", {});
    receipt = await fixtures.communicationRecipient.findUnique({
      where: { id: item.receiptId },
    });
    expect(receipt.readAt).toBeTruthy();
    expect(receipt.acknowledgedAt).toBeNull();
    expect(
      (
        await f.a.send(
          "/bulletin/posts/" + d.id + "/remind/preview",
          "POST",
          {},
        )
      ).status,
    ).toBe(400);
    const banner = await f.parent.send("/bulletin/banner");
    expect(banner.data.title).toBe("Synthetic one-way bulletin");
    const post = await fixtures.bulletinPost.findUnique({
      where: { id: d.id },
    });
    expect(
      (
        await f.a.send("/bulletin/posts/" + d.id + "/cancel", "POST", {
          key: randomUUID(),
          version: post.version,
          reason,
        })
      ).status,
    ).toBe(201);
    expect((await f.parent.send("/bulletin/banner")).data).toBeNull();
  });
  it("executes all eleven source queries and bridges a configured attendance event exactly once without duplicate legacy delivery", async () => {
    const f = fixture,
      { rules } = require("../apps/api/dist/bulletin-types");
    for (const [key] of rules)
      expect(
        (
          await f.a.send("/bulletin/rules", "POST", {
            key,
            enabled: true,
            sms: false,
            quiet: true,
            dailyLimit: 2,
            version: 0,
            reason,
          })
        ).status,
      ).toBe(201);
    const notice = await fixtures.attendanceNotice.create({
      data: {
        schoolId: "school",
        sourceId: f.source.id,
        date: add(f.d, -1),
        studentId: f.students[0].id,
        event: "ABSENT",
        profileId: f.guardian.id,
        profileKind: "GUARDIAN",
        userId: f.users.PARENT.id,
        title: "Synthetic absence",
        body: "Pupil 0 is absent. Synthetic source.",
        dedupe: "synthetic:" + randomUUID(),
        createdAt: new Date(),
        createdById: f.users.TEACHER.id,
        securityVersion: 0,
      },
    });
    const worker = app.get(
      require("../apps/api/dist/bulletin-worker").BulletinWorker,
    );
    await worker.once();
    worker.cursor = "";
    await worker.once();
    expect(
      await fixtures.bulletinPost.count({
        where: { sourceKey: "SOURCE:ATTENDANCE:" + notice.id },
      }),
    ).toBe(1);
    const feed = await f.parent.send("/bulletin/inbox");
    expect(feed.status, JSON.stringify(feed.data)).toBe(200);
    expect(feed.data.items).toHaveLength(1);
    expect(feed.data.items[0].body).toContain("Pupil 0");
    expect(feed.data.items[0].body).toContain(day(add(f.d, -1)));
    const ruleData = await f.a.send("/bulletin/rules");
    expect(
      ruleData.data.items.find((x: any) => x.key === "ATTENDANCE").today,
    ).toBe(1);
  });
  it("includes old real communications in history and exports with an audited, private data-only workbook", async () => {
    const f = fixture;
    const recent = await bulletinDraft(
      message({ publishAt: new Date().toISOString() }),
    );
    await bulletinSend(recent.id, recent.version);
    await tick(new Date(Date.now() + 60000).toISOString());
    const b = await post(
        "/community/communications",
        draft({ kind: "MESSAGE", pinned: false }),
      ),
      p = await f.a.send(
        "/community/communications/" + b.id + "/publish",
        "POST",
        { version: 0, reason },
      );
    expect(p.status).toBe(201);
    const d = await f.a.send("/bulletin/data?kind=MESSAGE&tab=sent");
    expect(d.status, JSON.stringify(d.data)).toBe(200);
    expect(d.data.items.some((x: any) => x.id === b.id && x.legacy)).toBe(true);
    expect(d.data.items[0].id).toBe(b.id);
    const detail = await f.a.send("/bulletin/posts/" + b.id);
    expect(detail.status, JSON.stringify(detail.data)).toBe(200);
    expect(detail.data.post.legacy).toBe(true);
    const out = await f.a.send("/bulletin/export", "POST", {
      kind: "MESSAGE",
      tab: "sent",
      format: "xlsx",
      masked: true,
      page: 1,
    });
    expect(out.status, JSON.stringify(out.data)).toBe(201);
    expect(out.headers.get("content-type")).toContain("spreadsheet");
    expect(
      (
        await f.parent.send("/bulletin/export", "POST", {
          kind: "MESSAGE",
          tab: "sent",
          format: "xlsx",
          masked: true,
          page: 1,
        })
      ).status,
    ).toBe(403);
  });
});

async function smsSetup() {
  const f = fixture,
    provider = app.get(require("../apps/api/dist/sms-provider").SmsProvider);
  vi.spyOn(provider, "ready").mockReturnValue(true);
  await fixtures.guardian.update({
    where: { id: f.guardian.id },
    data: { phone: "+998901234567" },
  });
  await post("/community/sms-budget", {
    month: month(),
    limit: 5000,
    version: 0,
    reason,
  });
  const old = (await f.a.send("/bulletin/settings")).data;
  await post("/bulletin/settings", {
    quietStart: old.quietStart,
    quietEnd: old.quietEnd,
    dailyLimit: old.dailyLimit,
    approvalThreshold: old.approvalThreshold,
    dedupeMinutes: old.dedupeMinutes,
    smsUnitPrice: "55.00",
    version: old.version,
    reason,
  });
  return provider;
}
describe("bulletin studio: actual SMS outbox and safe retries", () => {
  it("dispatches a teacher message with current scope, renders the actual child and replays only a proven failed SMS once", async () => {
    const f = fixture,
      provider = await smsSetup(),
      spy = vi.spyOn(provider, "send").mockResolvedValue({ state: "FAILED" }),
      d = await bulletinDraft(
        message({ sms: true, publishAt: new Date().toISOString() }),
        f.teacherAgent,
      );
    await bulletinSend(d.id, d.version, f.teacherAgent);
    const dispatcher = app.get(
        require("../apps/api/dist/sms-dispatcher").SmsDispatcher,
      ),
      result = await dispatcher.once();
    expect(result.state).toBe("FAILED");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][1]).toContain("kabinet");
    expect(spy.mock.calls[0][1]).not.toContain("Pupil 0");
    expect(spy.mock.calls[0][1]).not.toContain("{o‘quvchi}");
    const plan = await f.teacherAgent.send(
      "/bulletin/posts/" + d.id + "/retry/preview",
      "POST",
      {},
    );
    expect(plan.status, JSON.stringify(plan.data)).toBe(201);
    expect(plan.data.summary.sms).toBe(1);
    const current = await fixtures.bulletinPost.findUnique({
        where: { id: d.id },
      }),
      b = {
        key: randomUUID(),
        version: current.version,
        fingerprint: plan.data.fingerprint,
        reason,
      };
    const send = await f.teacherAgent.send(
      "/bulletin/posts/" + d.id + "/retry",
      "POST",
      b,
    );
    expect(send.status, JSON.stringify(send.data)).toBe(201);
    expect(
      (
        await f.teacherAgent.send(
          "/bulletin/posts/" + d.id + "/retry",
          "POST",
          b,
        )
      ).status,
    ).toBe(201);
    expect(
      await fixtures.bulletinRevision.count({ where: { postId: d.id } }),
    ).toBe(3);
    expect(
      (
        await f.teacherAgent.send(
          "/bulletin/posts/" + d.id + "/retry/preview",
          "POST",
          {},
        )
      ).status,
    ).toBe(400);
    spy.mockResolvedValue({ state: "ACCEPTED", id: "synthetic-provider-id" });
    await dispatcher.once();
    expect(spy).toHaveBeenCalledTimes(2);
    expect((await dispatcher.once()).state).toBe("DONE");
  });
  it("never repeats UNKNOWN and stops queued mail after current phone or teacher scope changes", async () => {
    const f = fixture,
      provider = await smsSetup(),
      spy = vi.spyOn(provider, "send").mockResolvedValue({ state: "UNKNOWN" }),
      d = await bulletinDraft(
        message({ sms: true, publishAt: new Date().toISOString() }),
      );
    await bulletinSend(d.id, d.version);
    const dispatcher = app.get(
      require("../apps/api/dist/sms-dispatcher").SmsDispatcher,
    );
    expect((await dispatcher.once()).state).toBe("UNKNOWN");
    expect(
      (await f.a.send("/bulletin/posts/" + d.id + "/retry/preview", "POST", {}))
        .status,
    ).toBe(400);
    await dispatcher.once();
    expect(spy).toHaveBeenCalledTimes(1);
    const future = await bulletinDraft(
      message({
        sms: true,
        title: "Synthetic phone check",
        body: "Synthetic distinct queued contact check.",
        publishAt: new Date().toISOString(),
      }),
    );
    await bulletinSend(future.id, future.version);
    await fixtures.guardian.update({
      where: { id: f.guardian.id },
      data: { phone: "+998909876543" },
    });
    await dispatcher.once();
    expect(spy).toHaveBeenCalledTimes(1);
    const current = await fixtures.bulletinPost.findUnique({
      where: { id: future.id },
    });
    expect(
      (
        await fixtures.communicationRecipient.findFirst({
          where: { communicationId: current.currentId },
        })
      ).smsState,
    ).toBe("SKIPPED");
  });
  it("creates an idempotent cabinet reminder and keeps another recipient profile out of the announcement statistics", async () => {
    const f = fixture,
      d = await bulletinDraft(
        message({
          kind: "ANNOUNCEMENT",
          publishAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
          requireAck: true,
        }),
      );
    await bulletinSend(d.id, d.version);
    const p = await fixtures.bulletinPost.findUnique({ where: { id: d.id } }),
      preview = await f.a.send(
        "/bulletin/posts/" + d.id + "/remind/preview",
        "POST",
        {},
      );
    expect(preview.status, JSON.stringify(preview.data)).toBe(201);
    expect(preview.data.summary.recipients).toBe(1);
    const b = {
      key: randomUUID(),
      version: p.version,
      reason,
      fingerprint: preview.data.fingerprint,
    };
    const sent = await f.a.send(
      "/bulletin/posts/" + d.id + "/remind",
      "POST",
      b,
    );
    expect(sent.status, JSON.stringify(sent.data)).toBe(201);
    expect(
      (await f.a.send("/bulletin/posts/" + d.id + "/remind", "POST", b)).status,
    ).toBe(201);
    expect(
      await fixtures.bulletinPost.count({
        where: { sourceKey: { startsWith: "REMINDER:" } },
      }),
    ).toBe(1);
    const inbox = await f.parent.send("/bulletin/inbox?tab=messages");
    expect(inbox.status).toBe(200);
    expect(inbox.data.items).toHaveLength(1);
    expect(inbox.data.items[0].title).toContain("Eslatma:");
    expect((await f.student.send("/bulletin/posts/" + d.id)).status).toBe(403);
  });
});

async function uploadBulletin(
  who: Agent,
  bytes: Buffer,
  name = "synthetic.png",
) {
  const data = new FormData();
  data.append("file", new Blob([new Uint8Array(bytes)]), name);
  const response = await domainFixtureFetch(fixtures,base + "/api/bulletin/attachments", {
    method: "POST",
    headers: {
      cookie: [...who.cookies].map(([k, v]) => k + "=" + v).join("; "),
      origin: process.env.APP_ORIGIN!,
      "x-csrf-token": who.csrf,
    },
    body: data,
  });
  return { status: response.status, data: await response.json() };
}
describe("bulletin studio: private files and tenant isolation", () => {
  it("sanitizes a real image, denies unrelated users and schools, and preserves private export headers", async () => {
    const f = fixture,
      png = await require("sharp")({
        create: { width: 4, height: 4, channels: 3, background: "#245a88" },
      })
        .png()
        .toBuffer(),
      file = await uploadBulletin(f.a, png);
    expect(file.status, JSON.stringify(file.data)).toBe(201);
    expect(file.data).not.toHaveProperty("encrypted");
    expect(
      (
        await uploadBulletin(
          f.a,
          Buffer.from("<script>synthetic</script>"),
          "fake.png",
        )
      ).status,
    ).toBe(400);
    expect(
      (await f.parent.send("/bulletin/attachments/" + file.data.id)).status,
    ).toBe(404);
    expect(
      (
        await f.teacherAgent.send(
          "/bulletin/preview",
          "POST",
          message({ attachmentId: file.data.id }),
        )
      ).status,
    ).toBe(404);
    const saved = await bulletinDraft(
      message({
        attachmentId: file.data.id,
        publishAt: new Date().toISOString(),
      }),
    );
    await bulletinSend(saved.id, saved.version);
    const parent = await f.parent.send("/bulletin/attachments/" + file.data.id);
    expect(parent.status).toBe(200);
    expect(parent.headers.get("content-type")).toContain("image/png");
    expect(parent.headers.get("cache-control")).toContain("no-store");
    expect(
      (await f.student.send("/bulletin/attachments/" + file.data.id)).status,
    ).toBe(404);
    await expect(
      fixtures.school.create({ data: { id: "synthetic-other" } }),
    ).rejects.toThrow();
    expect(
      (
        await f.a.send("/bulletin/preview", "POST", {
          ...message(),
          schoolId: "synthetic-other",
        })
      ).status,
    ).toBe(400);
    expect((await f.a.send("/bulletin/posts/" + randomUUID())).status).toBe(
      404,
    );
    expect(
      (await f.a.send("/bulletin/attachments/" + randomUUID())).status,
    ).toBe(404);
    expect(
      (await f.parent.send("/bulletin/posts/" + randomUUID())).status,
    ).toBe(403);
    const excel = await f.a.send("/bulletin/export", "POST", {
      postId: saved.id,
      format: "xlsx",
      recipients: "all",
      kind: "MESSAGE",
      tab: "sent",
      masked: true,
      page: 1,
    });
    expect(excel.status, JSON.stringify(excel.data)).toBe(201);
    expect(excel.headers.get("cache-control")).toContain("no-store");
    expect(excel.data.subarray(0, 2).toString()).toBe("PK");
  });
  it("purges abandoned encrypted uploads while retaining immutable audit metadata", async () => {
    const f = fixture,
      file = await fixtures.bulletinAttachment.create({
        data: {
          schoolId: "school",
          ownerId: f.users.DIRECTOR.id,
          name: "Synthetic abandoned upload",
          mime: "image/png",
          size: 1,
          encrypted: "synthetic-expired-only",
          expiresAt: new Date(0),
        },
      }),
      worker = app.get(
        require("../apps/api/dist/bulletin-worker").BulletinWorker,
      );
    worker.cursor = "";
    await worker.once();
    const row = await fixtures.bulletinAttachment.findUnique({
      where: { id: file.id },
    });
    expect(row.encrypted).toBe("");
    expect(row.name).toBe("Synthetic abandoned upload");
    expect(
      await fixtures.auditEvent.count({
        where: { action: "BULLETIN_ATTACHMENT_EXPIRED", entityId: file.id },
      }),
    ).toBe(1);
    await expect(
      db.bulletinAttachment.delete({ where: { id: file.id } }),
    ).rejects.toThrow();
  });
});

describe("bulletin studio: explicit grants and atomic audit", () => {
  it("applies financial template scope before filters and denies shared template edits to a sender without approval", async () => {
    const f = fixture,
      all = await f.a.send("/bulletin/catalog"),
      accountant = await f.accountant.send("/bulletin/catalog");
    expect(accountant.status).toBe(200);
    expect(accountant.data.templates.length).toBeGreaterThan(0);
    expect(
      accountant.data.templates.every((t: any) => t.category === "FINANCE"),
    ).toBe(true);
    expect(
      (await f.accountant.send("/bulletin/templates?category=GENERAL")).status,
    ).toBe(403);
    await post("/community/permissions/" + f.users.ASSISTANT.id, {
      canMessage: true,
      canKpiRead: false,
      canKpiWrite: false,
      version: 0,
      reason,
    });
    const privateTemplate = await post(
      "/bulletin/templates",
      {
        name: "Synthetic private teacher wording",
        category: "GENERAL",
        language: "uz",
        body: "Synthetic private lesson-specific wording.",
        version: 0,
        reason,
      },
      f.teacherAgent,
    );
    const other = await f.assistant.send("/bulletin/catalog");
    expect(other.status).toBe(200);
    expect(
      other.data.templates.some((t: any) => t.id === privateTemplate.id),
    ).toBe(false);
    const template = all.data.templates.find(
      (t: any) => t.key === "ATTENDANCE" && t.language === "uz",
    );
    expect(
      (
        await f.assistant.send("/bulletin/templates", "POST", {
          id: template.id,
          name: template.name,
          category: template.category,
          language: template.language,
          body: "Synthetic unauthorized shared edit.",
          version: template.version,
          reason,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.assistant.send(
          "/bulletin/templates/" + privateTemplate.id + "/history",
        )
      ).status,
    ).toBe(404);
    await post("/bulletin/permissions/" + f.users.ASSISTANT.id, {
      canSend: false,
      canApprove: false,
      canExport: false,
      version: 0,
      reason,
    });
    expect((await f.assistant.send("/bulletin/catalog")).status).toBe(401);
    const fresh = await agent(f.users.ASSISTANT.id);
    expect((await fresh.send("/bulletin/catalog")).status).toBe(403);
    expect((await fresh.send("/community/catalog")).status).toBe(403);
  });
  it("rolls back metadata without its same-transaction audit and scopes contextual entry points", async () => {
    const f = fixture,
      raw = f.parent.cookies.get("maktab_session"),
      session = await fixtures.session.findFirst({
        where: { tokenHash: digest(raw) },
      }),
      user = await fixtures.user.findUnique({
        where: { id: f.users.PARENT.id },
      }),
      request = {
        actor: {
          id: user.id,
          name: user.name,
          login: user.login,
          role: user.role,
          schoolId: user.schoolId,
          securityVersion: user.securityVersion,
        },
        sessionId: session.id,
      },
      core = app.get(require("../apps/api/dist/bulletin-core").BulletinCore);
    await expect(
      core.run(
        request,
        (tx: any) =>
          tx.bulletinPreference.create({
            data: { schoolId: "school", userId: user.id },
          }),
        true,
      ),
    ).rejects.toThrow();
    expect(
      await fixtures.bulletinPreference.count({ where: { userId: user.id } }),
    ).toBe(0);
    const context = await f.teacherAgent.send(
      "/bulletin/context?studentId=" +
        f.students[0].id +
        "&category=ATTENDANCE",
    );
    expect(context.status, JSON.stringify(context.data)).toBe(200);
    expect(context.data.body).toContain("Pupil 0");
    expect(
      (
        await f.teacherAgent.send(
          "/bulletin/context?studentId=" +
            f.students[2].id +
            "&category=ATTENDANCE",
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await f.teacherAgent.send(
          "/bulletin/context?studentId=" +
            f.students[0].id +
            "&category=FINANCE",
        )
      ).status,
    ).toBe(403);
    expect(
      (await f.parent.send("/bulletin/context?studentId=" + f.students[0].id))
        .status,
    ).toBe(403);
  });
  it("records provider delivery only after an authenticated, phone-bound status refresh", async () => {
    const f = fixture,
      provider = await smsSetup();
    vi.spyOn(provider, "send").mockResolvedValue({
      state: "ACCEPTED",
      id: "synthetic-delivery-proof",
    });
    const d = await bulletinDraft(
      message({ sms: true, publishAt: new Date().toISOString() }),
    );
    await bulletinSend(d.id, d.version);
    await app
      .get(require("../apps/api/dist/sms-dispatcher").SmsDispatcher)
      .once();
    vi.spyOn(provider, "statuses").mockResolvedValue([
      {
        id: "synthetic-delivery-proof",
        phone: "998901234567",
        state: "DELIVERED",
      },
    ]);
    const check = await f.a.send(
      "/bulletin/posts/" + d.id + "/status",
      "POST",
      { page: 1 },
    );
    expect(check.status, JSON.stringify(check.data)).toBe(201);
    expect(check.data.updated).toBe(1);
    const detail = await f.a.send("/bulletin/posts/" + d.id);
    expect(detail.data.recipients[0].smsState).toBe("DELIVERED");
    f.parent = await agent(f.users.PARENT.id);
    expect(
      (
        await f.parent.send("/bulletin/posts/" + d.id + "/status", "POST", {
          page: 1,
        })
      ).status,
    ).toBe(403);
  });
});
it("reviews an announcement edit against its existing audience and preserves the published text as an immutable revision", async () => {
  const f = fixture,
    d = await bulletinDraft(
      message({
        kind: "ANNOUNCEMENT",
        publishAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
        requireAck: true,
      }),
    );
  await bulletinSend(d.id, d.version);
  const original = await fixtures.bulletinPost.findUnique({
      where: { id: d.id },
    }),
    detail = await f.a.send("/bulletin/posts/" + d.id),
    input = {
      ...detail.data.input,
      key: randomUUID(),
      expiresAt: new Date(Date.now() + 8 * 86400000).toISOString(),
    };
  const preview = await f.a.send(
    "/bulletin/posts/" + d.id + "/preview",
    "POST",
    input,
  );
  expect(preview.status, JSON.stringify(preview.data)).toBe(201);
  const saved = await f.a.send("/bulletin/posts/" + d.id + "/edit", "POST", {
    ...input,
    fingerprint: preview.data.fingerprint,
  });
  expect(saved.status, JSON.stringify(saved.data)).toBe(201);
  expect(
    (
      await fixtures.communication.findUnique({
        where: { id: original.currentId },
      })
    ).body,
  ).toBe(detail.data.post.body);
  await bulletinSend(d.id, saved.data.version);
  expect(
    await fixtures.bulletinRevision.count({ where: { postId: d.id } }),
  ).toBe(4);
  expect(
    (await f.parent.send("/bulletin/inbox?tab=announcements")).data.items,
  ).toHaveLength(1);
  const home=await f.a.send("/dashboard/widgets?section=system");
  expect(home.status,JSON.stringify(home.data)).toBe(200);
  expect(home.data.announcements.filter((x:any)=>x.id===d.id)).toHaveLength(1);
  const inbox=await f.a.send("/community/inbox");
  expect(home.data.unread).toBe(inbox.data.unread);
});
it("reserves a future SMS month separately and does not dispatch before its scheduled time", async () => {
  const f = fixture,
    provider = await smsSetup(),
    spy = vi
      .spyOn(provider, "send")
      .mockResolvedValue({ state: "ACCEPTED", id: "synthetic-future-only" }),
    target = new Date(
      Date.UTC(Number(month().slice(0, 4)), Number(month().slice(5, 7)), 1, 4),
    ),
    next = target.toISOString().slice(0, 7);
  await post("/community/sms-budget", {
    month: next,
    limit: 1000,
    version: 0,
    reason,
  });
  const d = await bulletinDraft(
    message({ sms: true, publishAt: target.toISOString() }),
  );
  await bulletinSend(d.id, d.version);
  const budget = await f.a.send("/bulletin/budget?month=" + next);
  expect(budget.status, JSON.stringify(budget.data)).toBe(200);
  expect(budget.data.reserved).toBeGreaterThan(0);
  expect(
    (await f.a.send("/bulletin/budget?month=" + month())).data.reserved,
  ).toBe(0);
  expect(
    (await f.teacherAgent.send("/bulletin/budget?month=" + next)).status,
  ).toBe(403);
  await app
    .get(require("../apps/api/dist/sms-dispatcher").SmsDispatcher)
    .once();
  expect(spy).not.toHaveBeenCalled();
});

it("applies current preferences to legacy sources and scheduled cabinet delivery while keeping urgent mail visible", async () => {
  const f = fixture;
  await fixtures.attendanceNotice.create({
    data: {
      schoolId: "school",
      sourceId: f.source.id,
      date: new Date(f.d),
      studentId: f.students[0].id,
      event: "ABSENT",
      profileId: f.guardian.id,
      profileKind: "GUARDIAN",
      userId: f.users.PARENT.id,
      title: "Synthetic legacy preference check",
      body: "Synthetic legacy attendance notice.",
      dedupe: "synthetic-pref:" + randomUUID(),
      createdAt: new Date(),
    },
  });
  expect((await f.parent.send("/bulletin/inbox")).data.total).toBe(1);
  const d = await bulletinDraft(
    message({
      title: "Synthetic future preference check",
      body: "Synthetic optional future cabinet message.",
      publishAt: new Date(Date.now() + 3600000).toISOString(),
    }),
  );
  await bulletinSend(d.id, d.version);
  await f.parent.send("/bulletin/preferences", "POST", {
    attendance: false,
    grades: true,
    discipline: false,
    announcements: false,
    cabinet: true,
    sms: false,
    version: 0,
  });
  await tick(new Date(Date.now() + 3601000).toISOString());
  const feed = await f.parent.send("/bulletin/inbox");
  expect(feed.status, JSON.stringify(feed.data)).toBe(200);
  expect(feed.data.total).toBe(0);
  expect(feed.data.unread).toBe(0);
  const u = await bulletinDraft(
    message({
      title: "Synthetic mandatory preference check",
      body: "Synthetic urgent cabinet message.",
      category: "URGENT",
      publishAt: new Date().toISOString(),
    }),
  );
  await bulletinSend(u.id, u.version);
  const urgent = await f.parent.send("/bulletin/inbox");
  expect(urgent.status).toBe(200);
  expect(urgent.data.items).toHaveLength(1);
  expect(urgent.data.items[0].mandatory).toBe(true);
  const [allowed] =
    await fixtures.$queryRaw`SELECT bulletin_preference_allowed(${"school"},${f.users.PARENT.id}::uuid,'ATTENDANCE','SMS',false) AS value`;
  expect(allowed.value).toBe(false);
});

it("continues bulk reads beyond the first 500 entries without acknowledging announcements", async () => {
  const f = fixture;
  await fixtures.communication.createMany({
    data: Array.from({ length: 501 }, () => ({
      id: randomUUID(),
      schoolId: "school",
      requestKey: randomUUID(),
      kind: "MESSAGE",
      channel: "PLATFORM",
      title: "Synthetic bulk-read fixture",
      body: "Synthetic private bulletin history.",
      audience: {
        type: "SELECTED",
        profileKind: "GUARDIAN",
        ids: [f.guardian.id],
      },
      status: "PUBLISHED",
      publishAt: new Date(),
      createdById: f.users.DIRECTOR.id,
    })),
  });
  const messages = await fixtures.communication.findMany({
    where: { schoolId: "school", title: "Synthetic bulk-read fixture" },
    select: { id: true },
  });
  await fixtures.communicationRecipient.createMany({
    data: messages.map((m) => ({
      schoolId: "school",
      communicationId: m.id,
      recipientKey: "GUARDIAN:" + f.guardian.id,
      profileKind: "GUARDIAN",
      profileId: f.guardian.id,
      userId: f.users.PARENT.id,
      studentIds: [f.students[0].id],
    })),
  });
  const first = await f.parent.send("/bulletin/inbox/read-all", "POST", {});
  expect(first.status, JSON.stringify(first.data)).toBe(201);
  expect(first.data.marked).toBe(500);
  expect(first.data.hasNext).toBe(true);
  const second = await f.parent.send("/bulletin/inbox/read-all", "POST", {});
  expect(second.status, JSON.stringify(second.data)).toBe(201);
  expect(second.data.marked).toBe(1);
  expect(second.data.hasNext).toBe(false);
  expect(
    await fixtures.communicationRecipient.count({
      where: { userId: f.users.PARENT.id, readAt: null },
    }),
  ).toBe(0);
  expect(
    await fixtures.communicationRecipient.count({
      where: { userId: f.users.PARENT.id, acknowledgedAt: { not: null } },
    }),
  ).toBe(0);
}, 60000);
