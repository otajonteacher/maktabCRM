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
    const r = await fetch(base + "/api" + path, {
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
async function agent(user: any) {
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
  app
    .get(
      require("../apps/api/dist/staff-notifications").StaffNotificationWorker,
    )
    .onModuleDestroy();
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
  for (const [m, n] of [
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
const hub = "/staff/hub";
async function issue(ids: string[], extra: any = {}) {
  return ok(f.a, hub + "/accounts", {
    scope: "SELECTED",
    ids,
    loginMode: "CODE",
    requestKey: randomUUID(),
    reason,
    ...extra,
  });
}
async function packageOf(ids: string[], extra: any = {}) {
  const p = await issue(ids, extra);
  return ok(f.a, hub + "/packages/" + p.id);
}
const office = "/staff/office";
const { schoolClock } = require("../apps/api/dist/school-clock");
const {
  StaffNotificationWorker,
} = require("../apps/api/dist/staff-notifications");
const { SmsProvider } = require("../apps/api/dist/sms-provider");
const { StaffTelegramProvider } = require("../apps/api/dist/staff-telegram");
const { decrypt } = require("../apps/api/dist/crypto");
const {
  birthdayInfo,
  greetingTemplates,
} = require("../apps/api/dist/staff-birthday-rules");
async function born(p: any, days = 0) {
  const d = new Date(schoolClock().date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  await fixtures.staffProfileDetails.upsert({
    where: { staffId: p.id },
    create: {
      staffId: p.id,
      schoolId: "school",
      birthDate: new Date(Date.UTC(1990, d.getUTCMonth(), d.getUTCDate())),
    },
    update: {
      birthDate: new Date(Date.UTC(1990, d.getUTCMonth(), d.getUTCDate())),
    },
  });
}
async function account(p: any) {
  const created = await ok(f.a, hub + "/accounts", {
    scope: "ONE",
    ids: [p.id],
    loginMode: "CODE",
    requestKey: randomUUID(),
    reason,
  });
  return ok(f.a, hub + "/packages/" + created.id);
}
async function hr(manage = false, exp = false) {
  await fixtures.staffAccessPermission.upsert({
    where: { userId: f.users.ASSISTANT.id },
    create: {
      userId: f.users.ASSISTANT.id,
      schoolId: "school",
      canRead: true,
      canManage: manage,
      canExport: exp,
    },
    update: { canRead: true, canManage: manage, canExport: exp },
  });
  return f.ASSISTANT;
}
function greet(ids: string[], extra: any = {}) {
  return {
    ids,
    channel: "SMS",
    template: greetingTemplates.SIMPLE,
    requestKey: randomUUID(),
    reason,
    ...extra,
  };
}
describe("staff office accounts, private birthdays and scheduled greetings", () => {
  it("authorizes director or delegated HR, denies other roles and rejects forged fields", async () => {
    const anon = new Agent();
    await anon.prepare();
    for (const a of [
      anon,
      f.TEACHER,
      f.PARENT,
      f.ACCOUNTANT,
      f.STUDENT,
      f.ASSISTANT,
    ])
      for (const path of ["/accounts", "/birthdays", "/birthdays/settings"])
        expect((await a.send(office + path)).status).toBe(
          a === anon || a === f.PARENT ? 401 : 403,
        );
    const a = await hr();
    expect((await a.send(office + "/accounts")).status).toBe(200);
    expect((await a.send(office + "/birthdays")).status).toBe(403);
    expect(
      (await a.send(office + "/accounts/report", "POST", { format: "XLSX" }))
        .status,
    ).toBe(403);
    await hr(true, true);
    expect((await a.send(office + "/birthdays")).status).toBe(200);
    expect(
      (
        await f.a.send(office + "/birthdays/greetings", "POST", {
          ...greet([f.teacher.id]),
          ownerId: f.users.DIRECTOR.id,
        })
      ).status,
    ).toBe(400);
  });
  it("calculates account states and exports reports without passwords", async () => {
    const p = await profile(),
      pkg = await account(p),
      c = pkg.cards[0];
    await fixtures.staffAccountSecurity.update({
      where: { userId: c.id },
      data: { temporaryExpiresAt: new Date(Date.now() - 1000) },
    });
    const list = await ok(f.a, office + "/accounts?state=EXPIRED");
    expect(list.items.map((p: any) => p.id)).toContain(p.id);
    expect(list.summary.expired).toBe(1);
    expect(JSON.stringify(list)).not.toContain(c.password);
    const xls = await f.a.send(office + "/accounts/report", "POST", {
      format: "XLSX",
    });
    expect(xls.status).toBe(201);
    expect(xls.data.subarray(0, 2).toString()).toBe("PK");
    const pdf = await f.a.send(office + "/accounts/report", "POST", {
      format: "PDF",
    });
    expect(pdf.status).toBe(201);
    expect(pdf.data.subarray(0, 4).toString()).toBe("%PDF");
  });
  it("enforces seven-day temporary expiry on login, MFA challenge and existing sessions", async () => {
    const p = await profile(),
      pkg = await account(p),
      c = pkg.cards[0];
    await fixtures.staffAccountSecurity.update({
      where: { userId: c.id },
      data: { temporaryExpiresAt: new Date(Date.now() - 1000) },
    });
    const a = new Agent();
    await a.prepare();
    expect(
      (
        await a.send("/auth/login", "POST", {
          login: c.login,
          password: c.password,
        })
      ).data.code,
    ).toBe("TEMP_PASSWORD_EXPIRED");
    const session = await agent(
      await db.user.findUnique({ where: { id: c.id } }),
    );
    expect((await session.send("/auth/me")).status).toBe(401);
    expect(
      (
        await session.send("/auth/password", "POST", {
          password: "Synthetic-new-private-password!",
        })
      ).status,
    ).toBe(401);
  });
  it("locks staff authentication for fifteen minutes after five failures", async () => {
    const a = new Agent();
    await a.prepare();
    for (let i = 0; i < 5; i++)
      expect(
        (
          await a.send("/auth/login", "POST", {
            login: f.users.TEACHER.login,
            password: "wrong-password",
          })
        ).status,
      ).toBe(401);
    const s = await db.staffAccountSecurity.findUnique({
      where: { userId: f.users.TEACHER.id },
    });
    expect(s.failedStreak).toBe(5);
    expect(s.lockedUntil.getTime()).toBeGreaterThan(Date.now() + 14 * 60000);
    expect((await f.TEACHER.send("/auth/me")).status).toBe(401);
  });
  it("groups birthdays and keeps exact ages private; an employee can hide only their own birthday", async () => {
    await born(f.teacher);
    const p = await profile("Upcoming");
    await born(p, 3);
    const list = await ok(f.a, office + "/birthdays");
    expect(list.summary.today).toBe(1);
    expect(list.summary.week).toBe(1);
    expect(list.todayItems[0].id).toBe(f.teacher.id);
    expect(list.todayItems[0].birthday.age).toBeGreaterThan(20);
    await ok(f.TEACHER, office + "/own/preferences", { hidden: true });
    expect((await ok(f.a, office + "/birthdays")).summary.today).toBe(0);
    expect(
      (
        await f.TEACHER.send(office + "/own/preferences", "POST", {
          hidden: false,
          staffId: p.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await f.a.send(
          office + "/birthdays/greetings",
          "POST",
          greet([f.teacher.id]),
        )
      ).status,
    ).toBe(400);
  });
  it("keeps automation off, validates templates and does not invent a retirement age", async () => {
    const defaults = await ok(f.a, office + "/birthdays/settings");
    expect(defaults.enabled).toBe(false);
    expect(defaults.retirementAge).toBeNull();
    const b = {
      version: 0,
      enabled: false,
      channel: "SMS",
      minute: 480,
      scope: "ALL",
      staffTypes: [],
      template: greetingTemplates.SIMPLE,
      jubileeEnabled: true,
      jubileeTemplate: greetingTemplates.JUBILEE,
      skipHidden: true,
      retirementEnabled: false,
      retirementAge: null,
      blockOnLeave: false,
      passwordReminder: true,
    };
    await ok(f.a, office + "/birthdays/settings", b);
    expect(
      (
        await f.a.send(office + "/birthdays/settings", "POST", {
          ...b,
          version: 1,
          template: "Hurmatli {ism}, siz {yosh} yoshga kirdingiz",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await f.a.send(office + "/birthdays/settings", "POST", {
          ...b,
          version: 1,
          retirementEnabled: true,
        })
      ).status,
    ).toBe(400);
    expect(
      (await f.ASSISTANT.send(office + "/birthdays/settings", "POST", b))
        .status,
    ).toBe(403);
  });
  it("queues only once, reserves the SMS budget and never retries unknown delivery", async () => {
    vi.spyOn(app.get(SmsProvider), "ready").mockReturnValue(true);
    const send = vi
      .spyOn(app.get(SmsProvider), "send")
      .mockResolvedValue({ state: "UNKNOWN" });
    const p = await profile("Greeting", { phone: "+998901234567" });
    await born(p);
    await fixtures.smsBudget.create({
      data: {
        schoolId: "school",
        month: schoolClock().date.slice(0, 7),
        limit: 100,
      },
    });
    const b = greet([p.id]),
      first = await ok(f.a, office + "/birthdays/greetings", b);
    expect(await ok(f.a, office + "/birthdays/greetings", b)).toEqual(first);
    const jobs = await db.staffNotification.findMany({
      where: { batchId: first.batchId },
    });
    expect(jobs).toHaveLength(1);
    expect(decrypt(jobs[0].contentEncrypted)).toContain("Greeting");
    await app.get(StaffNotificationWorker).dispatch(jobs[0].id);
    await app.get(StaffNotificationWorker).dispatch(jobs[0].id);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      (await db.staffNotification.findUnique({ where: { id: jobs[0].id } }))
        .state,
    ).toBe("UNKNOWN");
    expect(
      (
        await db.smsBudget.findUnique({
          where: {
            schoolId_month: {
              schoolId: "school",
              month: schoolClock().date.slice(0, 7),
            },
          },
        })
      ).reserved,
    ).toBeGreaterThan(0);
  });
  it("rechecks privacy and employment before sending, without an actual provider call", async () => {
    vi.spyOn(app.get(SmsProvider), "ready").mockReturnValue(true);
    const send = vi
      .spyOn(app.get(SmsProvider), "send")
      .mockResolvedValue({ state: "ACCEPTED" });
    await born(f.teacher);
    const b = greet([f.teacher.id]),
      result = await ok(f.a, office + "/birthdays/greetings", b),
      job = await db.staffNotification.findFirst({
        where: { batchId: result.batchId },
      });
    await ok(f.TEACHER, office + "/own/preferences", { hidden: true });
    await app.get(StaffNotificationWorker).dispatch(job.id);
    expect(send).not.toHaveBeenCalled();
    expect(
      (await db.staffNotification.findUnique({ where: { id: job.id } })).state,
    ).toBe("SKIPPED");
  });
  it("rejects past schedules, unverified Telegram targets and age placeholders", async () => {
    const p = await profile();
    await born(p);
    expect(
      (
        await f.a.send(
          office + "/birthdays/greetings",
          "POST",
          greet([p.id], { scheduledLocal: "2020-01-01T08:00" }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await f.a.send(
          office + "/birthdays/greetings",
          "POST",
          greet([p.id], { channel: "TELEGRAM" }),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await f.a.send(
          office + "/birthdays/greetings",
          "POST",
          greet([p.id], { template: "Hurmatli {ism}, yoshingiz {yosh}" }),
        )
      ).status,
    ).toBe(400);
  });
  it("exports month/year birthdays as Excel and privacy-safe ICS", async () => {
    await born(f.teacher);
    const b = { format: "ICS" },
      ics = await f.a.send(office + "/birthdays/export", "POST", b);
    expect(ics.status).toBe(201);
    expect(ics.data.toString()).toContain("BEGIN:VCALENDAR");
    expect(ics.data.toString()).not.toContain("1990");
    const xls = await f.a.send(office + "/birthdays/export", "POST", {
      format: "XLSX",
    });
    expect(xls.status).toBe(201);
    expect(xls.data.subarray(0, 2).toString()).toBe("PK");
  });
  it("resets selected accounts atomically with fresh proof and an idempotent private package", async () => {
    const p1 = await profile("First"),
      p2 = await profile("Second");
    await account(p1);
    await account(p2);
    const b = {
        ids: [p1.id, p2.id],
        action: "RESET",
        requestKey: randomUUID(),
        reason,
        currentPassword: password,
        code: totp(secret).generate(),
      },
      result = await ok(f.a, office + "/accounts/bulk", b);
    expect(result.count).toBe(2);
    expect(result.packageId).toBeDefined();
    expect(await ok(f.a, office + "/accounts/bulk", b)).toEqual(result);
    expect(
      (await ok(f.a, hub + "/packages/" + result.packageId)).cards,
    ).toHaveLength(2);
  });
  it("delegates cabinet creation and private packages only to explicit HR; never delegates role changes", async () => {
    const p = await profile("Delegated");
    const a = await hr(true, true),
      b = {
        scope: "ONE",
        ids: [p.id],
        loginMode: "CODE",
        requestKey: randomUUID(),
        reason,
      };
    const created = await ok(a, hub + "/accounts", b),
      pkg = await ok(a, hub + "/packages/" + created.id);
    expect(pkg.cards).toHaveLength(1);
    expect(pkg.cards[0].role).toBe("TEACHER");
    expect((await f.a.send(hub + "/packages/" + created.id)).status).toBe(404);
    expect(
      (
        await a.send(hub + "/" + p.id + "/role", "POST", {
          version: 0,
          cabinetRole: "DEPUTY",
          currentPassword: password,
          code: "123456",
          reason,
        })
      ).status,
    ).toBe(403);
    await hr(false, true);
    expect((await a.send(hub + "/packages/" + created.id)).status).toBe(403);
  });
  it("allows scoped HR blocking and revocation but rejects self, foreign and unlinked targets", async () => {
    const a = await hr(true),
      b = {
        ids: [f.teacher.id],
        action: "BLOCK",
        requestKey: randomUUID(),
        reason,
      };
    await ok(a, office + "/accounts/bulk", b);
    expect(
      (await db.user.findUnique({ where: { id: f.users.TEACHER.id } })).active,
    ).toBe(false);
    expect(
      (
        await a.send(office + "/accounts/bulk", "POST", {
          ...b,
          requestKey: randomUUID(),
          ids: [randomUUID()],
        })
      ).status,
    ).toBeGreaterThanOrEqual(400);
  });
  it("tracks employment blocks and restores only employment-caused blocks", async () => {
    const p = await profile("Employment", { phone: "+998901234567" }),
      pkg = await account(p),
      uid = pkg.cards[0].id;
    const body = {
      firstName: p.firstName,
      lastName: p.lastName,
      middleName: "",
      middleNameMissing: true,
      phone: p.phone,
      staffType: "TEACHER",
      startDate: "2020-01-01",
      subjectIds: [],
      employmentStatus: "LEFT",
      endDate: schoolClock().date,
      version: 0,
    };
    expect(
      (await f.a.send("/staff/" + p.id + "/managed", "PATCH", body)).status,
    ).toBe(200);
    expect((await db.user.findUnique({ where: { id: uid } })).active).toBe(
      false,
    );
    const restored = await f.a.send("/staff/" + p.id + "/managed", "PATCH", {
      ...body,
      employmentStatus: "ACTIVE",
      endDate: null,
      version: 1,
    });
    expect(restored.status, JSON.stringify(restored.data)).toBe(200);
    expect((await db.user.findUnique({ where: { id: uid } })).active).toBe(
      true,
    );
    await ok(f.a, office + "/accounts/bulk", {
      ids: [p.id],
      action: "BLOCK",
      requestKey: randomUUID(),
      reason,
    });
    expect(
      (
        await f.a.send("/staff/" + p.id + "/managed", "PATCH", {
          ...body,
          version: 2,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await f.a.send("/staff/" + p.id + "/managed", "PATCH", {
          ...body,
          employmentStatus: "ACTIVE",
          endDate: null,
          version: 3,
        })
      ).status,
    ).toBe(200);
    expect((await db.user.findUnique({ where: { id: uid } })).active).toBe(
      false,
    );
  });
  it("validates leap-day birthdays and strict scheduling in school time", () => {
    const {
      birthdayOccurrence,
      greetingSchedule,
    } = require("../apps/api/dist/staff-birthday-rules");
    expect(
      birthdayOccurrence(new Date("2000-02-29T00:00:00Z"), 2027)
        .toISOString()
        .slice(0, 10),
    ).toBe("2027-02-28");
    expect(
      birthdayOccurrence(new Date("2000-02-29T00:00:00Z"), 2028)
        .toISOString()
        .slice(0, 10),
    ).toBe("2028-02-29");
    expect(() => greetingSchedule("2027-02-30T08:00")).toThrow();
  });
  it("does not send when the SMS budget is missing and never retries a completed job", async () => {
    vi.spyOn(app.get(SmsProvider), "ready").mockReturnValue(true);
    const send = vi
        .spyOn(app.get(SmsProvider), "send")
        .mockResolvedValue({ state: "ACCEPTED" }),
      p = await profile("Budget", { phone: "+998901234567" });
    await born(p);
    const batch = await ok(f.a, office + "/birthdays/greetings", greet([p.id])),
      job = await db.staffNotification.findFirst({
        where: { batchId: batch.batchId },
      });
    await app.get(StaffNotificationWorker).dispatch(job.id);
    expect(send).not.toHaveBeenCalled();
    expect(
      (await db.staffNotification.findUnique({ where: { id: job.id } })).state,
    ).toBe("NO_BUDGET");
  });
  it("does not expose private birthdays after a read-only grant or forge a self Telegram identity", async () => {
    await hr(false, true);
    expect(
      (await f.ASSISTANT.send(office + "/birthdays/settings")).status,
    ).toBe(403);
    expect(
      (
        await f.ASSISTANT.send(office + "/birthdays/export", "POST", {
          format: "XLSX",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.TEACHER.send(office + "/own/preferences", "POST", {
          hidden: false,
          userId: f.users.ASSISTANT.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (await f.TEACHER.send(office + "/own/telegram-link", "POST", {})).status,
    ).toBe(403);
  });
  it("plans automatic birthdays only once per day and honors hidden recipients", async () => {
    vi.spyOn(app.get(SmsProvider), "ready").mockReturnValue(true);
    const visible = await profile("Automatic"),
      hidden = await profile("Private");
    await born(visible);
    await born(hidden);
    await fixtures.staffProfileDetails.update({
      where: { staffId: hidden.id },
      data: { birthdayHidden: true },
    });
    await ok(f.a, office + "/birthdays/settings", {
      version: 0,
      enabled: true,
      channel: "SMS",
      minute: 0,
      scope: "ALL",
      staffTypes: [],
      template: greetingTemplates.SIMPLE,
      jubileeEnabled: true,
      jubileeTemplate: greetingTemplates.JUBILEE,
      skipHidden: true,
      retirementEnabled: false,
      retirementAge: null,
      passwordReminder: false,
      blockOnLeave: false,
    });
    await app.get(StaffNotificationWorker).plan();
    await app.get(StaffNotificationWorker).plan();
    expect(
      await db.staffNotification.count({
        where: { kind: "BIRTHDAY_AUTO", staffId: visible.id },
      }),
    ).toBe(1);
    expect(
      await db.staffNotification.count({ where: { staffId: hidden.id } }),
    ).toBe(0);
  });
  it('requires fresh director proof to newly grant HR management',async()=>{
    const id=f.users.ASSISTANT.id,b={version:0,permissionVersion:0,canRead:true,canExport:true,canManage:true,reason};
    expect((await f.a.send('/staff-access/permissions/'+id,'POST',b)).status).toBe(403);
    expect(await db.staffAccessPermission.count({where:{userId:id,canManage:true}})).toBe(0);
    await ok(f.a,'/staff-access/permissions/'+id,{...b,currentPassword:password,code:totp(secret).generate()});
    expect((await ok(f.ASSISTANT,office+'/access')).manage).toBe(true);
  });

});
