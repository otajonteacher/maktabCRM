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
import { readFileSync, readdirSync } from "node:fs";
import { Client } from "pg";
function target(value: string | undefined, role: string) {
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
const appTarget = target(process.env.DATABASE_URL, "maktabcrm_app"),
  ownerTarget = target(
    process.env.MIGRATION_DATABASE_URL,
    "maktabcrm_migrator",
  );
if (
  process.env.MAKTABCRM_TEST_DB !== "1" ||
  !appTarget ||
  !ownerTarget ||
  appTarget.pathname !== ownerTarget.pathname ||
  (appTarget.port || "5432") !== (ownerTarget.port || "5432")
)
  throw Error("Separate LOCAL test database required");
const require = createRequire(import.meta.url);
require("reflect-metadata");
const { PrismaClient } = require("@prisma/client"),
  { PrismaPg } = require("@prisma/adapter-pg"),
  argon2 = require("argon2");
const { createApp } = require("../apps/api/dist/app"),
  { digest, token, encrypt } = require("../apps/api/dist/crypto"),
  { totp, AuthService } = require("../apps/api/dist/auth");
const { UsersService } = require("../apps/api/dist/users"),
  {
    temporaryPassword,
    teacherLoginStem,
  } = require("../apps/api/dist/staff-credentials");
const fixtures = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: process.env.MIGRATION_DATABASE_URL,
    }),
    errorFormat: "minimal",
  }),
  db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    errorFormat: "minimal",
  }),
  migration = new Client({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
const password = "Synthetic-staff-access-tests-2026!",
  reason = "Synthetic reviewed staff access action",
  secret = "JBSWY3DPEHPK3PXP";
let app: any, base: string, hash: string, f: any;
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
    const r = await domainFixtureFetch(fixtures,base + "/api" + path, {
      method,
      headers: {
        origin: process.env.APP_ORIGIN!,
        cookie: [...this.cookies].map(([k, v]) => k + "=" + v).join("; "),
        ...(method === "GET"
          ? {}
          : { "content-type": "application/json", "x-csrf-token": this.csrf }),
        ...extra,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const c of r.headers.getSetCookie()) {
      const p = c.split(";")[0],
        at = p.indexOf("=");
      this.cookies.set(p.slice(0, at), p.slice(at + 1));
    }
    return {
      status: r.status,
      headers: r.headers,
      data: r.headers.get("content-type")?.includes("json")
        ? await r.json()
        : Buffer.from(await r.arrayBuffer()),
    };
  }
}
async function agent(user: any) {await prepareAccountantFixture(fixtures,user.id);
  const a = new Agent();
  await a.prepare();
  const raw = token();
  await fixtures.session.create({
    data: {
      userId: user.id,
      tokenHash: digest(raw),
      securityVersion: user.securityVersion,
      expiresAt: new Date(Date.now() + 43200000),
    },
  });
  a.cookies.set("maktab_session", raw);
  return a;
}
async function profile(firstName = "Shohijahon", extra: any = {}) {
  return fixtures.staffProfile.create({
    data: {
      schoolId: "school",
      employeeNo: "S" + randomUUID().slice(0, 10).toUpperCase(),
      lastName: "Synthetic",
      firstName,
      kind: "TEACHER",
      position: "Teacher",
      startDate: new Date("2026-01-01"),
      ...extra,
    },
  });
}
async function ok(a: Agent, path: string, body?: unknown) {
  const r = await a.send(path, body === undefined ? "GET" : "POST", body);
  expect(r.status, JSON.stringify(r.data)).toBe(body === undefined ? 200 : 201);
  return r.data;
}
beforeAll(async () => {
  await migration.connect();
  await migration.query(
    "DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app",
  );
  for (const d of readdirSync("apps/api/prisma/migrations", {
    withFileTypes: true,
  })
    .filter((d) => d.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name)))
    await migration.query(
      readFileSync(
        "apps/api/prisma/migrations/" + d.name + "/migration.sql",
        "utf8",
      ),
    );
  hash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
  });
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
  // listen() starts lifecycle timers; stop them afterwards so only explicit
  // worker ticks advance the fixtures, without a competing background refresh.
  for (const [m, n] of [
    ["staff-notifications", "StaffNotificationWorker"],
    ["kpi-studio-worker", "KpiStudioWorker"],
    ["level-groups", "LevelGroupService"],
    ["pupil-import", "PupilImportService"],
    ["staff-import", "StaffImportService"],
    ["teacher-import", "TeacherImportService"],
    ["student-import", "StudentImportService"],
    ["group-import", "GroupImportService"],
    ["schedule-import", "ScheduleImportService"],
  ])
    app.get(require("../apps/api/dist/" + m)[n]).onModuleDestroy();
});
beforeEach(async () => {
  await migration.query('TRUNCATE "School" CASCADE');
  await migration.query('TRUNCATE "RateLimit"');
  await fixtures.school.create({ data: { id: "school" } });
  const users: any = {},
    agents: any = {};
  for (const role of [
    "DIRECTOR",
    "ASSISTANT",
    "ACCOUNTANT",
    "TEACHER",
    "PARENT",
    "STUDENT",
  ]) {
    users[role] = await fixtures.user.create({
      data: {
        schoolId: "school",
        login: "staff_" + role.toLowerCase(),
        name: "Synthetic " + role,
        role,
        passwordHash: hash,
        ...(role === "DIRECTOR" ? { totpEncrypted: encrypt(secret) } : {}),
      },
    });
    agents[role] = await agent(users[role]);
  }
  const teacher = await profile("Teacher", { userId: users.TEACHER.id });
  await profile("Assistant", { userId: users.ASSISTANT.id, kind: "STAFF" });
  f = { users, ...agents, a: agents.DIRECTOR, teacher };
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

const root = "/kpi/studio";
const {
  starterKpi,
  criterionPercent,
  validateKpiSpec,
} = require("../apps/api/dist/kpi-studio-rules");
const { KpiStudioWorker } = require("../apps/api/dist/kpi-studio-worker");
const { schoolClock } = require("../apps/api/dist/school-clock");
const { kpiDay } = require("../apps/api/dist/kpi-studio-rules");
async function period() {
  const end = kpiDay(schoolClock().date, -1),
    start = kpiDay(end, -90),
    year = await fixtures.academicYear.create({
      data: {
        schoolId: "school",
        name: "Synthetic KPI year",
        startDate: new Date(start),
        endDate: new Date(kpiDay(end, 200)),
        status: "ACTIVE",
      },
    });
  return fixtures.term.create({
    data: {
      schoolId: "school",
      academicYearId: year.id,
      name: "Synthetic quarter",
      order: 1,
      startDate: new Date(start),
      endDate: new Date(end),
      status: "OPEN",
    },
  });
}
function simpleSpec() {
  const s = starterKpi("OTHER");
  s.name = "Synthetic teacher template";
  s.staffTypes = ["TEACHER"];
  s.settings.probationMonths = 0;
  s.groups = [
    {
      key: "work",
      name: "Work",
      color: "#35559c",
      weight: 100,
      criteria: [{ ...s.groups[0].criteria[0], key: "quality", weight: 100 }],
    },
  ];
  return s;
}
async function template(spec = simpleSpec()) {
  const t = await period(),
    row = await ok(f.a, root + "/templates", {
      effectiveTermId: t.id,
      spec,
      reason,
    });
  await ok(f.a, root + "/templates/" + row.id + "/approve", {
    version: 0,
    reason,
  });
  return { t, row };
}
async function cycle(approverIds: string[] = []) {
  const { t, row } = await template();
  const c = await ok(f.a, root + "/cycles", {
    requestKey: randomUUID(),
    termId: t.id,
    templateVersionId: row.id,
    title: "Synthetic KPI cycle",
    deadline: kpiDay(schoolClock().date, 5),
    approverIds,
    reason,
  });
  await ok(f.a, root + "/cycles/" + c.id + "/stage", {
    version: 0,
    action: "COLLECTING",
    reason,
  });
  const worker = app.get(KpiStudioWorker);
  const people = await fixtures.kpiParticipant.findMany({
    where: { cycleId: c.id },
  });
  for (const p of people) await worker.calculateOne(c.id, p.staffId);
  await worker.tick();
  await ok(f.a, root + "/cycles/" + c.id + "/stage", {
    version: 1,
    action: "MANUAL",
    reason,
  });
  return c;
}
async function matrix(c: any, a = f.a) {
  return ok(a, root + "/cycles/" + c.id + "/matrix");
}
async function ratings(c: any, points = 80, a = f.a) {
  const m = await matrix(c, a),
    cells = m.items.flatMap((p: any) =>
      p.cells.map((v: any) => ({
        assignmentId: v.assignmentId,
        version: v.version,
        points,
        comment: "Synthetic observed evidence",
      })),
    );
  return ok(a, root + "/cycles/" + c.id + "/ratings", { cells, reason });
}
describe("quarterly KPI templates, scoped evaluation and publication", () => {
  it("validates weights, source capabilities and calculation methods", () => {
    const s = starterKpi("TEACHER");
    expect(() => validateKpiSpec(s)).not.toThrow();
    expect(s.groups.reduce((n: any, g: any) => n + g.weight, 0)).toBe(100);
    expect(
      criterionPercent(
        { ...s.groups[1].criteria[1], weight: 8, zero: 60, target: 95 },
        82,
      ),
    ).toBeCloseTo(62.86);
    const wrong = structuredClone(s);
    wrong.groups[0].weight = 35;
    expect(() => validateKpiSpec(wrong)).toThrow();
  });
  it("denies unauthenticated, unrelated roles and overposted fields", async () => {
    const anon = new Agent();
    await anon.prepare();
    expect((await anon.send(root + "/meta")).status).toBe(401);
    for (const a of [f.TEACHER, f.PARENT, f.STUDENT, f.ACCOUNTANT, f.ASSISTANT])
      expect((await a.send(root + "/meta")).status).toBe(
        a === f.PARENT ? 401 : 403,
      );
    const t = await period();
    expect(
      (
        await f.a.send(root + "/templates", "POST", {
          effectiveTermId: t.id,
          spec: simpleSpec(),
          reason,
          ownerId: f.users.DIRECTOR.id,
        })
      ).status,
    ).toBe(400);
  });
  it("keeps approved versions immutable and validates the 100 point total", async () => {
    const { row } = await template();
    expect(
      (
        await f.a.send(root + "/templates/" + row.id, "POST", {
          version: 1,
          spec: simpleSpec(),
          reason,
        })
      ).status,
    ).toBe(409);
    await expect(
      db.kpiTemplateVersion.update({
        where: { id: row.id },
        data: { spec: {} },
      }),
    ).rejects.toThrow();
    expect(
      (
        await f.a.send(root + "/templates/" + row.id + "/approve", "POST", {
          version: 1,
          reason,
        })
      ).status,
    ).toBe(409);
  });
  it("requires assigned evaluators and rejects missing comments, excess and stale scores", async () => {
    const c = await cycle(),
      m = await matrix(c),
      cell = m.items[0].cells[0];
    expect(
      (
        await f.ASSISTANT.send(root + "/cycles/" + c.id + "/ratings", "POST", {
          cells: [
            {
              assignmentId: cell.assignmentId,
              version: 0,
              points: 80,
              comment: "Synthetic",
            },
          ],
          reason,
        })
      ).status,
    ).toBe(403);
    for (const body of [
      { points: 101, comment: "Synthetic" },
      { points: 100, comment: "" },
      { points: 30, comment: "" },
    ])
      expect(
        (
          await f.a.send(root + "/cycles/" + c.id + "/ratings", "POST", {
            cells: [{ assignmentId: cell.assignmentId, version: 0, ...body }],
            reason,
          })
        ).status,
      ).toBe(400);
    await ratings(c);
    expect(
      (
        await f.a.send(root + "/cycles/" + c.id + "/ratings", "POST", {
          cells: [
            {
              assignmentId: cell.assignmentId,
              version: 4,
              points: 80,
              comment: "Synthetic evidence",
            },
          ],
          reason,
        })
      ).status,
    ).toBe(409);
  });
  it("locks snapshots, publishes only by director, and exposes only the employee own published results", async () => {
    const c = await cycle();
    await ratings(c);
    expect((await ok(f.TEACHER, root + "/mine")).items).toHaveLength(0);
    await ok(f.a, root + "/cycles/" + c.id + "/stage", {
      version: 2,
      action: "REVIEW",
      reason,
    });
    await ok(f.a, root + "/cycles/" + c.id + "/stage", {
      version: 3,
      action: "CLOSED",
      reason,
    });
    const before = await ok(f.a, root + "/results?cycleId=" + c.id),
      final = before.items.find((p: any) => p.staffId === f.teacher.id);
    expect(final.score).toBe(80);
    expect((await f.TEACHER.send(root + "/finals/" + final.id)).status).toBe(
      404,
    );
    await ok(f.a, root + "/cycles/" + c.id + "/stage", {
      version: 4,
      action: "PUBLISH",
      reason,
    });
    const mine = await ok(f.TEACHER, root + "/mine");
    expect(mine.items[0].score).toBe(80);
    const card = await ok(f.TEACHER, root + "/finals/" + final.id);
    expect(card.snapshot.rank).toBeNull();
    expect(
      (
        await f.a.send(root + "/cycles/" + c.id + "/ratings", "POST", {
          cells: [
            {
              assignmentId: randomUUID(),
              version: 0,
              points: 50,
              comment: "Synthetic evidence",
            },
          ],
          reason,
        })
      ).status,
    ).toBe(409);
    await expect(
      db.kpiFinal.update({
        where: { id: final.id },
        data: { snapshot: { score: 99 } },
      }),
    ).rejects.toThrow();
  });
  it("keeps automatic values read-only and fails closed on missing evidence", async () => {
    const { t, row } = await template(starterKpi("TEACHER"));
    const c = await ok(f.a, root + "/cycles", {
      requestKey: randomUUID(),
      termId: t.id,
      templateVersionId: row.id,
      title: "Automatic cycle",
      deadline: kpiDay(schoolClock().date, 5),
      approverIds: [],
      reason,
    });
    await ok(f.a, root + "/cycles/" + c.id + "/stage", {
      version: 0,
      action: "COLLECTING",
      reason,
    });
    await app.get(KpiStudioWorker).calculateOne(c.id, f.teacher.id);
    await app.get(KpiStudioWorker).tick();
    await ok(f.a, root + "/cycles/" + c.id + "/stage", {
      version: 1,
      action: "MANUAL",
      reason,
    });
    expect(
      (
        await f.a.send(root + "/cycles/" + c.id + "/stage", "POST", {
          version: 2,
          action: "REVIEW",
          reason,
        })
      ).status,
    ).toBe(400);
    const review = await ok(f.a, root + "/cycles/" + c.id + "/review");
    expect(review.items[0].score).toBeNull();
  });
});
async function permittedAssistant() {
  await fixtures.communityPermission.create({
    data: {
      schoolId: "school",
      userId: f.users.ASSISTANT.id,
      canKpiRead: true,
      canKpiWrite: true,
    },
  });
}
async function move(c: any, action: string, a = f.a) {
  const row = await fixtures.kpiCycle.findUniqueOrThrow({
    where: { id: c.id },
  });
  return ok(a, root + "/cycles/" + c.id + "/stage", {
    version: row.version,
    action,
    reason,
  });
}
async function closed(publish = true) {
  const c = await cycle();
  await ratings(c);
  await move(c, "REVIEW");
  await move(c, "CLOSED");
  if (publish) await move(c, "PUBLISH");
  return c;
}
describe("KPI security, concurrency, fairness and financial recommendations", () => {
  it("limits an evaluator to assigned staff and own cells, and revokes access immediately", async () => {
    await permittedAssistant();
    const another = await profile("Another"),
      c = await cycle();
    await ok(f.a, root + "/cycles/" + c.id + "/assignments", {
      version: 2,
      evaluatorId: f.users.ASSISTANT.id,
      staffIds: [f.teacher.id],
      criteria: ["quality"],
      reason,
    });
    const m = await matrix(c, f.ASSISTANT);
    expect(m.items).toHaveLength(1);
    expect(m.items[0].staffId).toBe(f.teacher.id);
    expect(m.items[0].score).toBeNull();
    expect(
      (await f.ASSISTANT.send(root + "/cycles/" + c.id + "/review")).status,
    ).toBe(403);
    await ratings(c, 80, f.ASSISTANT);
    const rootCells = (await matrix(c)).items;
    expect(rootCells.some((p: any) => p.staffId === another.id)).toBe(true);
    expect(rootCells.some((p: any) => p.staffId === f.teacher.id)).toBe(false);
    await fixtures.communityPermission.update({
      where: { userId: f.users.ASSISTANT.id },
      data: { canKpiWrite: false },
    });
    const v = m.items[0].cells[0];
    expect(
      (
        await f.ASSISTANT.send(root + "/cycles/" + c.id + "/ratings", "POST", {
          reason,
          cells: [
            {
              assignmentId: v.assignmentId,
              version: 1,
              points: 70,
              comment: "Synthetic evidence",
            },
          ],
        })
      ).status,
    ).toBe(403);
  });
  it("rejects unrelated IDs, assignments to self, and stale initial rating writes", async () => {
    await permittedAssistant();
    const c = await cycle();
    const other = { id: randomUUID() };
    expect(
      (
        await f.a.send(root + "/cycles/" + c.id + "/assignments", "POST", {
          version: 2,
          evaluatorId: f.users.ASSISTANT.id,
          staffIds: [other.id],
          criteria: ["quality"],
          reason,
        })
      ).status,
    ).toBe(404);
    await fixtures.staffProfile.update({
      where: { id: f.teacher.id },
      data: { userId: null },
    });
    await fixtures.staffProfile.updateMany({
      where: { userId: f.users.ASSISTANT.id },
      data: { userId: null },
    });
    await fixtures.staffProfile.update({
      where: { id: f.teacher.id },
      data: { userId: f.users.ASSISTANT.id },
    }); // Snapshot already records the original user: API must still forbid new self assignments against fresh linkage.
    const before = (await matrix(c)).items[0].cells[0],
      body = {
        reason,
        cells: [
          {
            assignmentId: before.assignmentId,
            version: 0,
            points: 80,
            comment: "Synthetic observed evidence",
          },
        ],
      };
    const results = await Promise.all([
      f.a.send(root + "/cycles/" + c.id + "/ratings", "POST", body),
      f.a.send(root + "/cycles/" + c.id + "/ratings", "POST", body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    await expect(
      db.kpiAssignment.create({
        data: {
          schoolId: "school",
          cycleId: c.id,
          staffId: f.teacher.id,
          criterionKey: "quality",
          evaluatorId: f.users.ASSISTANT.id,
        },
      }),
    ).rejects.toThrow();
  });
  it("resolves multi rater differences with evidence hashes and invalidates decisions after score changes", async () => {
    await permittedAssistant();
    const c = await cycle();
    await ok(f.a, root + "/cycles/" + c.id + "/assignments", {
      version: 2,
      mode: "ADD",
      evaluatorId: f.users.ASSISTANT.id,
      staffIds: [f.teacher.id],
      criteria: ["quality"],
      reason,
    });
    await ratings(c, 90);
    await ratings(c, 50, f.ASSISTANT);
    const p = (await ok(f.a, root + "/cycles/" + c.id + "/review")).items[0],
      m = p.measures[0];
    expect(m.conflict).toBe(true);
    expect(
      (
        await f.a.send(root + "/cycles/" + c.id + "/stage", "POST", {
          version: 3,
          action: "REVIEW",
          reason,
        })
      ).status,
    ).toBe(400);
    await ok(f.a, root + "/cycles/" + c.id + "/resolutions", {
      version: 0,
      staffId: f.teacher.id,
      criterionKey: "quality",
      mode: "AVERAGE",
      sourceHash: m.sourceHash,
      reason,
    });
    expect(
      (await ok(f.a, root + "/cycles/" + c.id + "/review")).items[0].score,
    ).toBe(70);
    await ratings(c, 40, f.ASSISTANT);
    const after = (await ok(f.a, root + "/cycles/" + c.id + "/review"))
      .items[0];
    expect(after.conflicts).toBe(1);
    expect(
      (
        await f.a.send(root + "/cycles/" + c.id + "/resolutions", "POST", {
          version: 0,
          staffId: f.teacher.id,
          criterionKey: "quality",
          mode: "AVERAGE",
          sourceHash: m.sourceHash,
          reason,
        })
      ).status,
    ).toBe(409);
  });
  it("gives only the director publication/reopening and preserves withdrawn result history", async () => {
    await permittedAssistant();
    const c = await closed(),
      old = (await ok(f.TEACHER, root + "/mine")).items[0],
      snapshot = (await ok(f.a, root + "/finals/" + old.id)).snapshot;
    expect(
      (
        await f.ASSISTANT.send(root + "/cycles/" + c.id + "/stage", "POST", {
          version: 5,
          action: "REOPEN",
          reason,
        })
      ).status,
    ).toBe(403);
    await move(c, "REOPEN");
    await app.get(KpiStudioWorker).calculateOne(c.id, f.teacher.id);
    await app.get(KpiStudioWorker).tick();
    await ratings(c, 85);
    await move(c, "REVIEW");
    await move(c, "CLOSED");
    await move(c, "PUBLISH");
    const history = await ok(f.TEACHER, root + "/mine");
    expect(history.items).toHaveLength(2);
    expect(
      history.items.find((x: any) => x.id === old.id).voidedAt,
    ).toBeTruthy();
    expect((await ok(f.TEACHER, root + "/finals/" + old.id)).snapshot).toEqual({
      ...snapshot,
      rank: null,
    });
  });
  it("accepts one own appeal in five days, protects exports, and routes responses to the director", async () => {
    const c = await closed(),
      card = (await ok(f.TEACHER, root + "/mine")).items[0],
      a = await ok(f.TEACHER, root + "/finals/" + card.id + "/appeals", {
        body: "Synthetic supported objection",
      });
    expect(
      (
        await f.TEACHER.send(root + "/finals/" + card.id + "/appeals", "POST", {
          body: "Duplicate objection",
        })
      ).status,
    ).toBe(409);
    expect((await f.TEACHER.send(root + "/appeals")).status).toBe(403);
    await ok(f.a, root + "/appeals/" + a.id, {
      version: 0,
      reason: "Synthetic response to evidence",
    });
    const own = await ok(f.TEACHER, root + "/finals/" + card.id);
    expect(own.appeal.status).toBe("RESOLVED");
    expect(
      (
        await f.TEACHER.send(root + "/export", "POST", {
          format: "XLSX",
          cycleId: c.id,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.TEACHER.send(root + "/export", "POST", {
          format: "PDF",
          cycleId: c.id,
          staffId: randomUUID(),
        })
      ).status,
    ).toBe(404);
    const pdf = await ok(f.TEACHER, root + "/export", {
      format: "PDF",
      cycleId: c.id,
      staffId: f.teacher.id,
    });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  });
  it("expires appeals after the fifth local day", async () => {
    await closed();
    const card = (await ok(f.TEACHER, root + "/mine")).items[0];
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.now() + 6 * 86400000));
    const raw = token();
    await fixtures.session.create({
      data: {
        userId: f.users.TEACHER.id,
        tokenHash: digest(raw),
        securityVersion: 0,
        expiresAt: new Date(Date.now() + 43200000),
        lastSeenAt: new Date(),
      },
    });
    f.TEACHER.cookies.set("maktab_session", raw);
    expect(
      (
        await f.TEACHER.send(root + "/finals/" + card.id + "/appeals", "POST", {
          body: "Synthetic late objection",
        })
      ).status,
    ).toBe(400);
  });
  it("makes idempotent financial advice without creating any payment and limits accountant access", async () => {
    const c = await closed(),
      requestKey = randomUUID(),
      a = await ok(f.a, root + "/cycles/" + c.id + "/payroll", {
        requestKey,
        reason,
      }),
      again = await ok(f.a, root + "/cycles/" + c.id + "/payroll", {
        requestKey,
        reason,
      });
    expect(again.id).toBe(a.id);
    expect(await fixtures.kpiPayrollAdvice.count()).toBe(1);
    expect(await fixtures.financeOperation.count()).toBe(0);
    expect((await f.TEACHER.send(root + "/payroll")).status).toBe(403);
    const list = await ok(f.ACCOUNTANT, root + "/payroll");
    expect(list.items[0].items[0].percent).toBe(7);
    expect(list.items[0].items[0].amount).toBeNull();
    expect(JSON.stringify(list)).not.toContain("measures");
    await ok(f.ACCOUNTANT, root + "/payroll/" + a.id, {
      version: 0,
      status: "ACCEPTED",
      reason,
    });
    expect(
      (
        await f.ACCOUNTANT.send(root + "/payroll/" + a.id, "POST", {
          version: 0,
          status: "ACCEPTED",
          reason,
        })
      ).status,
    ).toBe(409);
    expect(await fixtures.financeOperation.count()).toBe(0);
    expect(
      (await f.ACCOUNTANT.send(root + "/cycles/" + c.id + "/review")).status,
    ).toBe(403);
  });
  it("creates private daily reminders once and excludes completed evaluators", async () => {
    const c = await cycle(),
      worker = app.get(KpiStudioWorker);
    expect(await worker.remind(c.id)).toBe(1);
    expect(await worker.remind(c.id)).toBe(0);
    expect((await ok(f.a, root + "/reminders")).items).toHaveLength(1);
    expect((await f.TEACHER.send(root + "/reminders")).status).toBe(403);
    await ratings(c);
    expect(await worker.remind(c.id)).toBe(0);
  });
  it("preserves historical templates and only permits later effective versions", async () => {
    const c = await closed(),
      t = await fixtures.kpiTemplateVersion.findFirstOrThrow(),
      old = await fixtures.kpiFinal.findFirstOrThrow();
    expect(
      (
        await f.a.send(root + "/templates/" + t.id + "/copy", "POST", {
          effectiveTermId: t.effectiveTermId,
          reason,
        })
      ).status,
    ).toBe(400);
    const original = await fixtures.term.findUniqueOrThrow({
        where: { id: t.effectiveTermId },
      }),
      next = await fixtures.term.create({
        data: {
          schoolId: "school",
          academicYearId: original.academicYearId,
          name: "Next quarter",
          order: 2,
          startDate: new Date(
            kpiDay(original.endDate.toISOString().slice(0, 10), 1),
          ),
          endDate: new Date(
            kpiDay(original.endDate.toISOString().slice(0, 10), 90),
          ),
          status: "PLANNED",
        },
      });
    const copy = await ok(f.a, root + "/templates/" + t.id + "/copy", {
      effectiveTermId: next.id,
      reason,
    });
    expect(copy.revision).toBe(2);
    expect(
      (await fixtures.kpiFinal.findUniqueOrThrow({ where: { id: old.id } }))
        .snapshot,
    ).toEqual(old.snapshot);
  });
  it("normalizes eligibility using worked days and excludes probation without fabricating scores", async () => {
    const { KpiStudioSources } = require("../apps/api/dist/kpi-studio-sources"),
      sources = app.get(KpiStudioSources),
      t = await period(),
      spec = simpleSpec(),
      person = await app
        .get(require("../apps/api/dist/kpi-studio-core").KpiStudioCore)
        .person(fixtures, "school", f.teacher.id);
    await fixtures.teacherAbsence.create({
      data: {
        schoolId: "school",
        teacherId: f.teacher.id,
        requestKey: randomUUID(),
        startDate: t.startDate,
        endDate: new Date(kpiDay(t.endDate.toISOString().slice(0, 10), -10)),
        reason: "SICK",
        note: "Synthetic absence",
        status: "ACTIVE",
        ordinals: [],
        createdById: f.users.DIRECTOR.id,
      },
    });
    const eligibility = await sources.eligibility(
      fixtures,
      { schoolId: "school", term: t, spec },
      person,
    );
    expect(eligibility.state).toBe("NOT_EVALUATED");
    expect(eligibility.percent).toBeLessThan(50);
    const probation = await sources.eligibility(
      fixtures,
      {
        schoolId: "school",
        term: t,
        spec: { ...spec, settings: { ...spec.settings, probationMonths: 2 } },
      },
      { ...person, startDate: kpiDay(schoolClock().date, -5) },
    );
    expect(probation.state).toBe("PROBATION");
  });
});

it("lets a designated deputy submit review while final approval, publication and reopening remain exclusive to the director", async () => {
  await permittedAssistant();
  const c = await cycle([f.users.ASSISTANT.id]);
  await ratings(c);
  await move(c, "REVIEW", f.ASSISTANT);
  const pending=await fixtures.kpiCycle.findUniqueOrThrow({where:{id:c.id}});
  expect((await f.ASSISTANT.send(root+"/cycles/"+c.id+"/stage","POST",{version:pending.version,action:"CLOSED",reason})).status).toBe(403);
  await move(c,"CLOSED");
  expect(
    (
      await f.ASSISTANT.send(root + "/cycles/" + c.id + "/stage", "POST", {
        version: 4,
        action: "PUBLISH",
        reason,
      })
    ).status,
  ).toBe(403);
  await move(c, "PUBLISH");
  expect(
    (
      await f.ASSISTANT.send(root + "/cycles/" + c.id + "/stage", "POST", {
        version: 5,
        action: "REOPEN",
        reason,
      })
    ).status,
  ).toBe(403);
});
it("automatically assigns methodical work to a permitted OIBDO deputy and keeps all other staff private", async () => {
  await permittedAssistant();
  await fixtures.staffProfile.updateMany({
    where: { userId: f.users.ASSISTANT.id },
    data: { staffType: "OIBDO" },
  });
  const { t, row } = await template(starterKpi("TEACHER")),
    c = await ok(f.a, root + "/cycles", {
      requestKey: randomUUID(),
      termId: t.id,
      templateVersionId: row.id,
      title: "Synthetic assigned cycle",
      deadline: kpiDay(schoolClock().date, 5),
      approverIds: [],
      reason,
    });
  const m = await matrix(c, f.ASSISTANT);
  expect(m.criteria.map((k: any) => k.groupKey)).toEqual([
    "methodical",
    "methodical",
  ]);
  expect(m.items).toHaveLength(1);
  expect(m.items[0].score).toBeNull();
  expect(
    (await f.ASSISTANT.send(root + "/cycles/" + c.id + "/review")).status,
  ).toBe(403);
});
it("normalizes inapplicable homeroom criteria and caps the final score including additional achievements", async () => {
  const { KpiStudioCompute } = require("../apps/api/dist/kpi-studio-compute"),
    compute = app.get(KpiStudioCompute),
    spec = simpleSpec();
  spec.groups[0].criteria = [
    { ...spec.groups[0].criteria[0], weight: 70 },
    {
      ...spec.groups[0].criteria[0],
      key: "homeroom",
      name: "Homeroom work",
      weight: 30,
      homeroomOnly: true,
    },
  ];
  const person = await app
      .get(require("../apps/api/dist/kpi-studio-core").KpiStudioCore)
      .person(fixtures, "school", f.teacher.id),
    p = {
      id: randomUUID(),
      staffId: f.teacher.id,
      person,
      eligibility: { state: "ELIGIBLE" },
      automatic: [],
      excluded: false,
      bonus: 10,
      bonusReason: reason,
      autoUpdatedAt: new Date(),
    },
    assignment = {
      id: randomUUID(),
      staffId: f.teacher.id,
      criterionKey: "quality",
      evaluatorId: f.users.DIRECTOR.id,
    },
    graph = {
      people: [p],
      assignments: [assignment],
      ratings: [
        {
          assignmentId: assignment.id,
          points: 63,
          comment: reason,
          version: 1,
        },
      ],
      resolutions: [],
      users: [f.users.DIRECTOR],
    },
    result = compute.compute(spec, p, graph);
  expect(result.max).toBe(70);
  expect(result.base).toBe(90);
  expect(result.score).toBe(100);
  expect(
    result.measures.find((m: any) => m.key === "homeroom").applicable,
  ).toBe(false);
});

describe("KPI results design projections, filters and bonus estimates", () => {
  it("uses the same server filters for tables, summaries and exports", async () => {
    const another = await profile("Unrelated"),
      subject = await fixtures.subject.create({
        data: {
          schoolId: "school",
          code: "KPI_MATH",
          name: "Synthetic mathematics",
        },
      });
    await fixtures.staffSubject.create({
      data: {
        schoolId: "school",
        staffId: f.teacher.id,
        subjectId: subject.id,
      },
    });
    const c = await cycle();
    await ratings(c, 80);
    const m = await matrix(c),
      cell = m.items.find((v: any) => v.staffId === f.teacher.id).cells[0];
    await ok(f.a, root + "/cycles/" + c.id + "/ratings", {
      reason,
      cells: [
        {
          assignmentId: cell.assignmentId,
          version: cell.version,
          points: 40,
          comment: reason,
        },
      ],
    });
    await move(c, "REVIEW");
    await move(c, "CLOSED");
    await move(c, "PUBLISH");
    const all = await ok(f.a, root + "/results?cycleId=" + c.id);
    expect(all.summary.evaluated).toBe(2);
    expect(all.summary.average).toBe(60);
    expect(all.legend[0].name).toBe("Work");
    expect(all.policies[0].settings.excellent).toBe(90);
    expect(all.cycles[0].period.yearName).toBe("Synthetic KPI year");
    const filtered = await ok(
      f.a,
      root +
        "/results?subjectId=" +
        subject.id +
        "&level=LOW&staffType=TEACHER",
    );
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].staffId).toBe(f.teacher.id);
    expect(filtered.summary.average).toBe(40);
    expect(filtered.summary.low).toBe(1);
    expect(
      filtered.analysis.levels.find((v: any) => v.level === "LOW").count,
    ).toBe(1);
    expect(filtered.analysis.lowestCriterion.name).toBeTruthy();
    const exported = await ok(f.a, root + "/export", {
        format: "XLSX",
        subjectId: subject.id,
        level: "LOW",
      }),
      { readXlsx } = await import("./fixtures/read-xlsx"),
      sheets = await readXlsx(exported);
    expect(JSON.stringify(sheets)).toContain(f.teacher.employeeNo);
    expect(JSON.stringify(sheets)).not.toContain(another.employeeNo);
    expect((await f.a.send(root + "/results?subjectId=invalid")).status).toBe(
      400,
    );
    expect((await f.a.send(root + "/results?level=ADMIN")).status).toBe(400);
    expect(
      (await f.TEACHER.send(root + "/results?subjectId=" + subject.id)).status,
    ).toBe(403);
  });
  it("computes decimal salary estimates, keeps them private and sends an idempotent recommendation without paying", async () => {
    const c = await closed(),
      empty = await ok(f.a, root + "/results/estimate", {
        cycleId: c.id,
        rates: [],
      });
    expect(empty.missing).toBe(1);
    expect(empty.total).toBeNull();
    const rates = [{ staffId: f.teacher.id, monthlySalary: "5000000.08" }],
      estimate = await ok(f.a, root + "/results/estimate", {
        cycleId: c.id,
        rates,
      });
    expect(estimate.total).toBe("350000.01");
    expect(estimate.items[0].amount).toBe("350000.01");
    expect(await fixtures.financeOperation.count()).toBe(0);
    for (const a of [f.TEACHER, f.ACCOUNTANT, f.ASSISTANT])
      expect(
        (
          await a.send(root + "/results/estimate", "POST", {
            cycleId: c.id,
            rates,
          })
        ).status,
      ).toBe(403);
    const body = { requestKey: randomUUID(), revision: 1, rates, reason },
      first = await ok(f.a, root + "/cycles/" + c.id + "/payroll", body),
      again = await ok(f.a, root + "/cycles/" + c.id + "/payroll", body);
    expect(again.id).toBe(first.id);
    const finance = await ok(f.ACCOUNTANT, root + "/payroll");
    expect(finance.items[0].items[0].amount).toBe("350000.01");
    expect(finance.items[0].items[0].monthlySalary).toBe("5000000.08");
    expect((await ok(f.a, root + "/results")).payroll.amount).toBe("350000.01");
    await permittedAssistant();
    const read = await ok(f.ASSISTANT, root + "/results");
    expect(read.payroll).toBeNull();
    expect(JSON.stringify(read)).not.toContain("5000000.08");
    expect(JSON.stringify(read)).not.toContain("350000.01");
    expect(
      (
        await f.a.send(root + "/cycles/" + c.id + "/payroll", "POST", {
          ...body,
          rates: [{ staffId: f.teacher.id, monthlySalary: "6000000" }],
        })
      ).status,
    ).toBe(409);
    expect(await fixtures.financeOperation.count()).toBe(0);
  });
  it("rejects unknown staff, duplicate salaries, invalid money and extra financial fields", async () => {
    const c = await closed(),
      path = root + "/results/estimate";
    expect(
      (
        await f.a.send(path, "POST", {
          cycleId: c.id,
          rates: [{ staffId: randomUUID(), monthlySalary: "1" }],
        })
      ).status,
    ).toBe(404);
    const rate = { staffId: f.teacher.id, monthlySalary: "1000000" };
    expect(
      (await f.a.send(path, "POST", { cycleId: c.id, rates: [rate, rate] }))
        .status,
    ).toBe(400);
    for (const monthlySalary of [
      "-1",
      "1e10",
      "5,00",
      "0.001",
      "9999999999999",
    ])
      expect(
        (
          await f.a.send(path, "POST", {
            cycleId: c.id,
            rates: [{ ...rate, monthlySalary }],
          })
        ).status,
      ).toBe(400);
    expect(
      (
        await f.a.send(path, "POST", {
          cycleId: c.id,
          rates: [{ ...rate, amount: "999999" }],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await f.a.send(root + "/cycles/" + c.id + "/payroll", "POST", {
          requestKey: randomUUID(),
          revision: 2,
          rates: [rate],
          reason,
        })
      ).status,
    ).toBe(409);
  });
  it("compares periods by term dates even when an older result was entered later", async () => {
    const c = await closed(),
      current = await fixtures.kpiFinal.findFirstOrThrow(),
      person = await fixtures.kpiParticipant.findFirstOrThrow(),
      currentTerm = await fixtures.term.findFirstOrThrow(),
      start = kpiDay(currentTerm.startDate.toISOString().slice(0, 10), -100),
      end = kpiDay(currentTerm.startDate.toISOString().slice(0, 10), -1),
      year = await fixtures.academicYear.create({
        data: {
          schoolId: "school",
          name: "Prior synthetic year",
          startDate: new Date(start),
          endDate: new Date(end),
          status: "DRAFT",
        },
      }),
      term = await fixtures.term.create({
        data: {
          schoolId: "school",
          academicYearId: year.id,
          name: "Prior quarter",
          order: 1,
          startDate: new Date(start),
          endDate: new Date(end),
          status: "CLOSED",
        },
      }),
      template = await fixtures.kpiTemplateVersion.findFirstOrThrow(),
      old = await fixtures.kpiCycle.create({
        data: {
          schoolId: "school",
          requestKey: randomUUID(),
          termId: term.id,
          templateVersionId: template.id,
          title: "Prior synthetic KPI cycle",
          deadline: new Date(end),
          createdById: f.users.DIRECTOR.id,
        },
      });
    await fixtures.kpiParticipant.create({
      data: {
        schoolId: "school",
        cycleId: old.id,
        staffId: f.teacher.id,
        person: person.person,
        eligibility: person.eligibility,
      },
    });
    await fixtures.kpiCycle.update({
      where: { id: old.id },
      data: { stage: "CLOSED", revision: 1, publishedAt: new Date() },
    });
    await fixtures.kpiFinal.create({
      data: {
        schoolId: "school",
        cycleId: old.id,
        staffId: f.teacher.id,
        revision: 1,
        snapshot: { ...current.snapshot, score: 70 },
        score: 70,
        publishedAt: new Date(),
        approvedById: f.users.DIRECTOR.id,
      },
    });
    const dashboard = await ok(f.a, "/dashboard/widgets?section=hr");
    expect(dashboard.month).toBe(currentTerm.name);
    expect(dashboard.total).toBe(1);
    expect(dashboard.highest[0].score).toBe(80);
    const ranking = await ok(f.a, root + "/results?cycleId=" + c.id);
    expect(ranking.items[0].previousScore).toBe(70);
    expect(ranking.items[0].change).toBe(10);
    expect(ranking.summary.previousAverage).toBe(70);
    const card = await ok(f.TEACHER, root + "/finals/" + current.id);
    expect(card.change).toBe(10);
    expect(card.history[0].termName).toBe("Prior quarter");
    expect(card.history[0].yearName).toBe("Prior synthetic year");
    expect(card.snapshot.rank).toBeNull();
    expect(card.policy.revision).toBe(1);
    expect(card.appealDeadline).toBeTruthy();
  });
  it("exports only the exact authorized KPI card, including a withdrawn historical revision", async () => {
    await profile("Other teacher");
    const c = await closed(),
      mine = (await ok(f.TEACHER, root + "/mine")).items[0],
      other = await fixtures.kpiFinal.findFirstOrThrow({
        where: { staffId: { not: f.teacher.id } },
      });
    expect(
      (
        await f.TEACHER.send(root + "/export", "POST", {
          format: "PDF",
          finalId: other.id,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await f.TEACHER.send(root + "/export", "POST", {
          format: "XLSX",
          finalId: mine.id,
        })
      ).status,
    ).toBe(403);
    const pdf = await ok(f.TEACHER, root + "/export", {
      format: "PDF",
      finalId: mine.id,
    });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    await move(c, "REOPEN");
    const archived = await ok(f.TEACHER, root + "/export", {
      format: "PDF",
      finalId: mine.id,
    });
    expect(archived.subarray(0, 4).toString()).toBe("%PDF");
    expect(archived.equals(pdf)).toBe(false);
    expect(
      (await ok(f.TEACHER, root + "/finals/" + mine.id)).voidedAt,
    ).toBeTruthy();
  });
});

describe('deputy open lesson observation',()=>{
 async function observationFixture(){
  await permittedAssistant();await fixtures.staffProfile.updateMany({where:{userId:f.users.ASSISTANT.id},data:{staffType:'OIBDO'}});
  const spec=simpleSpec();spec.groups[0].criteria[0].name='Ochiq dars';spec.groups[0].criteria[0].method='RUBRIC';
  const{t,row}=await template(spec),c=await ok(f.a,root+'/cycles',{requestKey:randomUUID(),termId:t.id,templateVersionId:row.id,title:'Synthetic observed lessons',deadline:kpiDay(schoolClock().date,5),approverIds:[],reason});
  await ok(f.a,root+'/cycles/'+c.id+'/assignments',{version:0,mode:'REPLACE',evaluatorId:f.users.ASSISTANT.id,staffIds:[f.teacher.id],criteria:['quality'],reason});
  await ok(f.a,root+'/cycles/'+c.id+'/stage',{version:1,action:'COLLECTING',reason});
  const worker=app.get(KpiStudioWorker);for(const p of await fixtures.kpiParticipant.findMany({where:{cycleId:c.id}}))await worker.calculateOne(c.id,p.staffId);await worker.tick();
  await ok(f.a,root+'/cycles/'+c.id+'/stage',{version:2,action:'MANUAL',reason});const m=await matrix(c,f.ASSISTANT),cell=m.items.find((p:any)=>p.staffId===f.teacher.id).cells[0];
  return {c,cell,body:{cycleId:c.id,assignmentId:cell.assignmentId,version:0,date:t.endDate.toISOString().slice(0,10),scores:[4,5,4,4,5],comment:'Synthetic observed lesson evidence'}};
 }
 it('calculates rubric points on the server from the approved weight and keeps the five ratings in the audit-backed record',async()=>{
  const{body}=await observationFixture(),r=await f.ASSISTANT.send('/deputy/kpi/observation','POST',body);expect(r.status,JSON.stringify(r.data)).toBe(201);const saved=await fixtures.kpiRating.findUniqueOrThrow({where:{assignmentId:body.assignmentId}});expect(saved.points.toString()).toBe('88');expect(saved.comment).toContain('Dars maqsadi va tuzilishi: 4/5');expect(saved.comment).toContain('Xulosa va uy vazifasi: 5/5');
  expect((await f.ASSISTANT.send('/deputy/kpi/observation','POST',body)).status).toBe(409);
 });
 it('rejects forged assignment IDs, supplied totals, invalid scales, future observations, wrong roles and CSRF',async()=>{
  const{body}=await observationFixture();for(const patch of [{points:100},{scores:[6,5,5,5,5]},{scores:[5,5]}])expect((await f.ASSISTANT.send('/deputy/kpi/observation','POST',{...body,...patch})).status).toBe(400);
  expect((await f.ASSISTANT.send('/deputy/kpi/observation','POST',{...body,assignmentId:randomUUID()})).status).toBe(404);expect((await f.ASSISTANT.send('/deputy/kpi/observation','POST',{...body,date:kpiDay(schoolClock().date,1)})).status).toBe(400);expect((await f.TEACHER.send('/deputy/kpi/observation','POST',body)).status).toBe(403);expect((await f.ASSISTANT.send('/deputy/kpi/observation','POST',body,{'x-csrf-token':''})).status).toBe(403);expect(await fixtures.kpiRating.count()).toBe(0);
 });
});

describe("director approval center KPI final approval", () => {
  const center = "/director-approvals";
  async function decide(c: any, action = "APPROVE") {
    const row = await fixtures.kpiCycle.findUniqueOrThrow({
      where: { id: c.id },
    });
    return f.a.send(center + "/" + c.id + "/decide", "POST", {
      kind: "KPI",
      version: row.version,
      key: randomUUID(),
      action,
      reason,
    });
  }
  it("shows real distributions, closes and publishes atomically, and exposes final scores to the employee", async () => {
    const c = await cycle();
    await ratings(c);
    await move(c, "REVIEW");
    const view = await ok(f.a, center + "/kpi/" + c.id);
    expect(view.canApprove).toBe(true);
    expect(view.average).toBe(80);
    expect(view.bins.reduce((n: number, x: any) => n + x.count, 0)).toBe(
      view.evaluated,
    );
    expect(view.groups.find((x: any) => x.label === "O‘qituvchi").count).toBe(
      view.staff,
    );
    const response = await decide(c);
    expect(response.status, JSON.stringify(response.data)).toBe(201);
    const saved = await fixtures.kpiCycle.findUniqueOrThrow({
      where: { id: c.id },
    });
    expect(saved.stage).toBe("CLOSED");
    expect(saved.publishedAt).not.toBeNull();
    const finals = await fixtures.kpiFinal.findMany({
      where: { cycleId: c.id, revision: saved.revision },
    });
    expect(finals.length).toBeGreaterThan(0);
    expect(finals.every((x: any) => x.publishedAt)).toBe(true);
    expect((await f.TEACHER.send(root + "/mine")).status).toBe(200);
    expect((await ok(f.a, center)).items.some((x: any) => x.id === c.id)).toBe(
      false,
    );
    expect([404, 409]).toContain((await decide(c)).status);
  });
  it("returns review to manual evaluation with a reason and rejects stale or non-director decisions", async () => {
    const c = await cycle();
    await ratings(c);
    await move(c, "REVIEW");
    await fixtures.kpiCycle.update({
      where: { id: c.id },
      data: { deadline: new Date(kpiDay(schoolClock().date, -1)) },
    });
    const row = await fixtures.kpiCycle.findUniqueOrThrow({
      where: { id: c.id },
    });
    expect(
      (
        await f.ASSISTANT.send(center + "/" + c.id + "/decide", "POST", {
          kind: "KPI",
          version: row.version,
          key: randomUUID(),
          action: "APPROVE",
          reason,
        })
      ).status,
    ).toBe(403);
    expect((await decide(c, "REJECT")).status).toBe(201);
    expect(
      (await fixtures.kpiCycle.findUniqueOrThrow({ where: { id: c.id } }))
        .stage,
    ).toBe("MANUAL");
    const corrected = await fixtures.kpiCycle.findUniqueOrThrow({
      where: { id: c.id },
    });
    expect(corrected.deadline.toISOString().slice(0, 10)).toBe(
      kpiDay(schoolClock().date, 5),
    );
    expect((await ok(f.a, root + "/cycles/" + c.id)).cycle.returnReason).toBe(
      reason,
    );
    await ratings(c, 75);
    expect(await fixtures.kpiFinal.count()).toBe(0);
    expect(
      (await ok(f.a, center + "?history=true")).history.some(
        (x: any) => x.action === "KPI_STUDIO_RETURNED" && x.reason === reason,
      ),
    ).toBe(true);
  });
  it("rolls final creation and publication back when the required publication audit fails", async () => {
    const c = await cycle();
    await ratings(c);
    await move(c, "REVIEW");
    await migration.query(
      `CREATE FUNCTION center_kpi_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='KPI_STUDIO_PUBLISHED' THEN RAISE EXCEPTION 'Synthetic publication audit failure';END IF;RETURN NEW;END $$;CREATE TRIGGER center_kpi_audit_failure BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION center_kpi_audit_failure()`,
    );
    try {
      expect((await decide(c)).status).toBe(500);
      expect(
        (await fixtures.kpiCycle.findUniqueOrThrow({ where: { id: c.id } }))
          .stage,
      ).toBe("REVIEW");
      expect(await fixtures.kpiFinal.count()).toBe(0);
    } finally {
      await migration.query(
        'DROP TRIGGER center_kpi_audit_failure ON "AuditEvent";DROP FUNCTION center_kpi_audit_failure()',
      );
    }
  });
});
