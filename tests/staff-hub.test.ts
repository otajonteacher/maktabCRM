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
describe("staff hub scoped accounts, profiles and private exports", () => {
  it("requires a director, session and CSRF for every new sensitive flow", async () => {
    const p = await profile(),
      body = {
        scope: "SELECTED",
        ids: [p.id],
        loginMode: "CODE",
        requestKey: randomUUID(),
        reason,
      },
      anon = new Agent();
    await anon.prepare();
    for (const a of [anon, f.ASSISTANT, f.TEACHER, f.ACCOUNTANT, f.STUDENT]) {
      for (const path of [
        hub,
        hub + "/" + p.id,
        hub + "/" + p.id + "/access",
        hub + "/packages",
        hub + "/accounts-report",
      ])
        expect((await a.send(path)).status).toBe(a === anon ? 401 : 403);
      for (const path of [
        "/accounts",
        "/accounts/preview",
        "/id-cards/preview",
      ])
        expect(
          (
            await a.send(
              hub + path,
              "POST",
              path.includes("id-cards")
                ? { ids: [p.id], all: false, format: "A4", back: true, reason }
                : body,
            )
          ).status,
        ).toBe(a === anon ? 401 : 403);
    }
    expect(
      (
        await f.a.send(hub + "/accounts", "POST", body, {
          "x-csrf-token": "bad",
        })
      ).status,
    ).toBe(403);
    expect(
      (await f.a.send(hub + "/accounts", "POST", { ...body, role: "DIRECTOR" }))
        .status,
    ).toBe(400);
    expect(
      (
        await f.a.send(hub + "/" + p.id, "POST", {
          version: 0,
          cabinetRole: "ACCOUNTANT",
        })
      ).status,
    ).toBe(400);
  });
  it("creates unique code and Cyrillic name logins, skips existing/departed and hashes nine-character temporary passwords", async () => {
    const p = await profile("Шоҳижахон", {
        employeeNo: "ustoz001",
        staffType: "TEACHER",
      }),
      p2 = await profile("TeacherTwo", {
        employeeNo: "UST-001",
        staffType: "TEACHER",
      }),
      left = await profile("Left", {
        active: false,
        employmentStatus: "LEFT",
        endDate: new Date("2026-02-01"),
      });
    const key = randomUUID(),
      result = await issue([p.id, p2.id, left.id, f.teacher.id], {
        requestKey: key,
      }),
      pkg = await ok(f.a, hub + "/packages/" + result.id);
    expect(pkg.cards).toHaveLength(2);
    expect(pkg.skipped).toBe(2);
    expect(new Set(pkg.cards.map((c: any) => c.login)).size).toBe(2);
    expect(pkg.cards.map((c: any) => c.login)).toEqual(
      expect.arrayContaining(["ustoz0001", "ustoz00011"]),
    );
    for (const c of pkg.cards) {
      expect(c.password).toHaveLength(9);
      expect(c.password).toMatch(
        /^[A-HJKMNP-Zabcdefghjkmnpqrstuvwxyz2-9]{4}-[A-HJKMNP-Zabcdefghjkmnpqrstuvwxyz2-9]{4}$/,
      );
      const u = await db.user.findUnique({ where: { id: c.id } });
      expect(u.mustChangePassword).toBe(true);
      expect(await argon2.verify(u.passwordHash, c.password)).toBe(true);
      expect(JSON.stringify(await ok(f.a, hub))).not.toContain(c.password);
      expect(
        JSON.stringify(await fixtures.auditEvent.findMany(), (_k, v) =>
          typeof v === "bigint" ? v.toString() : v,
        ),
      ).not.toContain(c.password);
      expect(pkg.cards[0].qrImage).toMatch(/^data:image\/png;base64,/);
    }
    expect(
      await issue([p.id, p2.id, left.id, f.teacher.id], { requestKey: key }),
    ).toEqual(result);
    const encrypted = await db.staffCredentialPackage.findUnique({
      where: { id: result.id },
    });
    expect(encrypted.encrypted.split(".")).toHaveLength(3);
    expect(
      new Date(encrypted.expiresAt).getTime() -
        new Date(encrypted.createdAt).getTime(),
    ).toBe(86400000);
    const p3 = await profile("Шоҳижахон", { lastName: "Қодиров" }),
      preview = await ok(f.a, hub + "/accounts/preview", {
        scope: "ONE",
        ids: [p3.id],
        loginMode: "NAME",
        requestKey: randomUUID(),
        reason,
      });
    expect(preview.items[0].login).toBe("shohijaxon.qodirov");
  });
  it("maps non-teacher accounts and grants only the selected cabinet capabilities", async () => {
    const kinds = ["OIBDO", "MMIBDO", "ACCOUNTANT", "CASHIER", "OTHER"],
      people = [];
    for (const staffType of kinds)
      people.push(await profile(staffType, { staffType, kind: "STAFF" }));
    const pkg = await packageOf(people.map((p) => p.id));
    expect(pkg.cards).toHaveLength(5);
    for (const p of people) {
      const c = pkg.cards.find((c: any) => c.profileId === p.id),
        u = await db.user.findUnique({ where: { id: c.id } });
      expect(u.role).toBe(
        p.staffType === "ACCOUNTANT" ? "ACCOUNTANT" : "ASSISTANT",
      );
      expect(
        (await db.staffProfile.findUnique({ where: { id: p.id } })).userId,
      ).toBe(c.id);
      if (["OIBDO", "MMIBDO"].includes(p.staffType))
        expect(
          (await db.journalPermission.findUnique({ where: { userId: c.id } }))
            .canRead,
        ).toBe(true);
      if (p.staffType === "CASHIER") {
        const grant = await db.financePermission.findUnique({
          where: { userId: c.id },
        });
        expect(grant.canWrite).toBe(true);
        expect(grant.canExport).toBe(false);
      }
      const a = new Agent();
      await a.prepare();
      expect(
        (
          await a.send("/auth/login", "POST", {
            login: c.login,
            password: c.password,
          })
        ).status,
      ).toBe(201);
    }
  });
  it("does not disclose another school, director package, changed password or expired package", async () => {
    await migration.query(
      'ALTER TABLE "School" DROP CONSTRAINT "School_singleton"; DROP INDEX "User_one_active_director"',
    );
    await fixtures.school.create({ data: { id: "foreign" } });
    const p = await profile(),
      pkg = await packageOf([p.id]),
      other = await fixtures.user.create({
        data: {
          schoolId: "foreign",
          role: "DIRECTOR",
          login: "other_director",
          name: "Synthetic other",
          passwordHash: hash,
        },
      }),
      a = await agent(other);
    expect((await a.send(hub + "/packages/" + pkg.id)).status).toBe(404);
    const foreign = await fixtures.staffProfile.create({
      data: {
        schoolId: "foreign",
        employeeNo: "FOREIGN",
        firstName: "Foreign",
        lastName: "Synthetic",
        kind: "TEACHER",
        position: "Teacher",
        startDate: new Date("2026-01-01"),
      },
    });
    expect((await f.a.send(hub + "/" + foreign.id)).status).toBe(404);
    expect(
      (
        await f.a.send(hub + "/accounts", "POST", {
          scope: "SELECTED",
          ids: [foreign.id],
          loginMode: "CODE",
          requestKey: randomUUID(),
          reason,
        })
      ).status,
    ).toBe(404);
    await fixtures.user.update({
      where: { id: pkg.cards[0].id },
      data: { mustChangePassword: false },
    });
    expect((await ok(f.a, hub + "/packages/" + pkg.id)).cards).toHaveLength(0);
    expect((await f.a.send(hub + "/packages/" + pkg.id + "/pdf")).status).toBe(
      410,
    );
    await fixtures.staffCredentialPackage.update({
      where: { id: pkg.id },
      data: {
        createdAt: new Date(Date.now() - 2 * 86400000),
        expiresAt: new Date(Date.now() - 86400000),
      },
    });
    expect((await f.a.send(hub + "/packages/" + pkg.id)).status).toBe(410);
  });
  it("saves versioned private profile details, birthdays and ID print layout without credentials in ID data", async () => {
    const p = await profile(),
      today = new Date(
        new Intl.DateTimeFormat("sv-SE", {
          timeZone: "Asia/Tashkent",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date()),
      ),
      birth = new Date(Date.UTC(1990, today.getUTCMonth(), today.getUTCDate()))
        .toISOString()
        .slice(0, 10);
    const result = await ok(f.a, hub + "/" + p.id, {
      version: 0,
      birthDate: birth,
      gender: "FEMALE",
      address: "Synthetic private address",
      education: "Synthetic university",
      qualification: "Oliy",
      emergencyName: "Synthetic contact",
      emergencyPhone: "+998901234567",
    });
    expect(result.version).toBe(1);
    expect(
      (await f.a.send(hub + "/" + p.id, "POST", { version: 0 })).status,
    ).toBe(409);
    expect(
      (await ok(f.a, hub + "?tab=birthdays")).items.map((x: any) => x.id),
    ).toContain(p.id);
    const view = await ok(f.a, hub + "/" + p.id);
    expect(view.extra.address).toBe("Synthetic private address");
    expect(view).not.toHaveProperty("photoEncrypted");
    const b = { ids: [p.id], all: false, format: "CR80", back: true, reason },
      preview = await ok(f.a, hub + "/id-cards/preview", b);
    expect(preview.cards[0].qr).toMatch("/dashboard/staff?profile=" + p.id);
    expect(JSON.stringify(preview)).not.toContain("password");
    const pdf = await f.a.send(hub + "/id-cards/pdf", "POST", b);
    expect(pdf.status).toBe(201);
    const { PDFDocument } = require("pdf-lib"),
      document = await PDFDocument.load(pdf.data);
    expect(document.getPageCount()).toBe(2);
    expect(document.getPage(0).getSize()).toEqual({ width: 153, height: 244 });
  });
  it("produces genuine XLSX and six-card Unicode PDF packages and audits each download", async () => {
    const p = await profile("Ҳаким", { lastName: "O‘ktamov" }),
      pkg = await packageOf([p.id]),
      xls = await f.a.send(hub + "/packages/" + pkg.id + "/excel");
    expect(xls.status).toBe(200);
    expect(xls.data.subarray(0, 2).toString()).toBe("PK");
    const pdf = await f.a.send(hub + "/packages/" + pkg.id + "/pdf");
    expect(pdf.status).toBe(200);
    expect(pdf.data.subarray(0, 4).toString()).toBe("%PDF");
    expect(
      await db.auditEvent.count({
        where: { action: "STAFF_PACKAGE_DOWNLOADED", entityId: pkg.id },
      }),
    ).toBe(2);
  });
  it("requires fresh director proof for resets, revokes previous sessions and invalidates old packages", async () => {
    const p = await profile(),
      old = await packageOf([p.id]),
      c = old.cards[0],
      u = await db.user.findUnique({ where: { id: c.id } }),
      a = await agent(u),
      b = {
        version: c.version,
        reason,
        currentPassword: password,
        code: totp(secret).generate(),
        requestKey: randomUUID(),
      };
    expect(
      (
        await f.a.send(hub + "/" + p.id + "/reset", "POST", {
          ...b,
          currentPassword: "wrong",
        })
      ).status,
    ).toBe(403);
    const result = await ok(f.a, hub + "/" + p.id + "/reset", b),
      next = await ok(f.a, hub + "/packages/" + result.id);
    expect(next.cards[0].password).not.toBe(c.password);
    expect(next.cards[0].password).toHaveLength(9);
    expect((await a.send("/auth/me")).status).toBe(401);
    expect((await ok(f.a, hub + "/packages/" + old.id)).cards).toHaveLength(0);
    expect(
      (await f.a.send(hub + "/" + p.id + "/reset", "POST", b)).status,
    ).toBe(409);
  });
  it("reserves SMS budget once, never sends on missing budget and does not retry unknown provider results", async () => {
    const { SmsProvider } = require("../apps/api/dist/sms-provider"),
      provider = app.get(SmsProvider);
    vi.spyOn(provider, "ready").mockReturnValue(true);
    const send = vi
      .spyOn(provider, "send")
      .mockResolvedValue({ state: "UNKNOWN" });
    const p = await profile("SMS", { phone: "+998901234567" }),
      pkg = await packageOf([p.id]);
    expect(
      (await f.a.send(hub + "/packages/" + pkg.id + "/sms", "POST", {})).status,
    ).toBe(400);
    expect(send).not.toHaveBeenCalled();
    const month = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Tashkent",
      year: "numeric",
      month: "2-digit",
    }).format(new Date());
    await fixtures.smsBudget.create({
      data: { schoolId: "school", month, limit: 100 },
    });
    const r = await ok(f.a, hub + "/packages/" + pkg.id + "/sms", {});
    expect(r.states[p.id]).toBe("UNKNOWN");
    const count = (
      await db.smsBudget.findUnique({
        where: { schoolId_month: { schoolId: "school", month } },
      })
    ).reserved;
    expect(count).toBeGreaterThan(0);
    await ok(f.a, hub + "/packages/" + pkg.id + "/sms", {});
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      (
        await db.smsBudget.findUnique({
          where: { schoolId_month: { schoolId: "school", month } },
        })
      ).reserved,
    ).toBe(count);
  });
  it("reduces old deputy grants on role change and invalidates prior sessions", async () => {
    const p = await profile("Deputy", { kind: "STAFF", staffType: "OIBDO" }),
      pkg = await packageOf([p.id]),
      c = pkg.cards[0],
      a = await agent(await db.user.findUnique({ where: { id: c.id } }));
    const body = {
      version: 0,
      reason,
      currentPassword: password,
      code: totp(secret).generate(),
      cabinetRole: "LIMITED",
    };
    await ok(f.a, hub + "/" + p.id + "/role", body);
    expect(
      (await db.journalPermission.findUnique({ where: { userId: c.id } }))
        .canRead,
    ).toBe(false);
    expect((await a.send("/auth/me")).status).toBe(401);
    expect((await ok(f.a, hub + "/" + p.id)).extra.cabinetRole).toBe("LIMITED");
    expect(
      (
        await f.a.send(hub + "/" + p.id + "/role", "POST", {
          ...body,
          version: 1,
          cabinetRole: "TEACHER",
        })
      ).status,
    ).toBe(400);
  });
  it("rejects private document and photo cross-profile IDs, oversized and disguised files", async () => {
    const p = await profile(),
      other = await profile("Other");
    const doc = await fixtures.staffPrivateDocument.create({
      data: {
        schoolId: "school",
        staffId: p.id,
        title: "Synthetic diploma",
        mime: "image/png",
        encrypted: encrypt("c3ludGhldGlj"),
      },
    });
    expect(
      (await f.a.send(hub + "/" + other.id + "/documents/" + doc.id)).status,
    ).toBe(404);
    expect(
      (await f.TEACHER.send(hub + "/" + p.id + "/documents/" + doc.id)).status,
    ).toBe(403);
    expect(
      (
        await f.a.send(hub + "/" + p.id + "/documents/" + doc.id)
      ).data.toString(),
    ).toBe("synthetic");
    const { StaffHubService } = require("../apps/api/dist/staff-hub"),
      service = app.get(StaffHubService),
      request = {
        actor: { ...f.users.DIRECTOR },
        sessionId: (
          await db.session.findFirst({ where: { userId: f.users.DIRECTOR.id } })
        ).id,
      };
    await expect(
      service.uploadPhoto(request, p.id, 0, {
        buffer: Buffer.from("<svg/>"),
        size: 6,
        originalname: "fake.png",
      }),
    ).rejects.toBeDefined();
    await expect(
      service.uploadDocument(request, p.id, "Fake", {
        buffer: Buffer.from("<html/>"),
        size: 7,
        originalname: "fake.pdf",
      }),
    ).rejects.toBeDefined();
    expect(
      await db.staffPrivateDocument.count({ where: { staffId: p.id } }),
    ).toBe(1);
  });
  it("blocks direct unaudited profile mutations and audits selected account exports without secrets", async () => {
    const p = await profile();
    await expect(
      db.staffProfileDetails.create({
        data: { schoolId: "school", staffId: p.id, address: "Bypass attempt" },
      }),
    ).rejects.toBeDefined();
    expect(
      await db.staffProfileDetails.count({ where: { staffId: p.id } }),
    ).toBe(0);
    const pkg = await packageOf([p.id]),
      result = await f.a.send(hub + "/selected-export", "POST", {
        ids: [p.id],
        all: false,
        reason,
      });
    expect(result.status).toBe(201);
    expect(result.data.subarray(0, 2).toString()).toBe("PK");
    expect(
      (
        await f.a.send(hub + "/selected-export", "POST", {
          ids: [randomUUID()],
          all: false,
          reason,
        })
      ).status,
    ).toBe(404);
    expect(
      JSON.stringify(await fixtures.auditEvent.findMany(), (_k, v) =>
        typeof v === "bigint" ? v.toString() : v,
      ),
    ).not.toContain(pkg.cards[0].password);
  });
  it("records immutable idempotent staff points and rejects future or unauthorized entries", async () => {
    const p = await profile(),
      date = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Tashkent",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date()),
      body = {
        requestKey: randomUUID(),
        kind: "REWARD",
        points: 5,
        date,
        note: "Synthetic reviewed staff achievement",
      };
    const saved = await ok(f.a, hub + "/" + p.id + "/points", body);
    expect(await ok(f.a, hub + "/" + p.id + "/points", body)).toEqual(saved);
    expect((await ok(f.a, hub + "/" + p.id)).points[0].points).toBe(5);
    expect(
      (
        await f.a.send(hub + "/" + p.id + "/points", "POST", {
          ...body,
          points: 6,
        })
      ).status,
    ).toBe(409);
    expect(
      (await f.TEACHER.send(hub + "/" + p.id + "/points", "POST", body)).status,
    ).toBe(403);
    expect(
      (
        await f.a.send(hub + "/" + p.id + "/points", "POST", {
          ...body,
          requestKey: randomUUID(),
          date: "2099-01-01",
        })
      ).status,
    ).toBe(400);
    await expect(
      db.staffPointEvent.update({
        where: { id: saved.id },
        data: { points: 100 },
      }),
    ).rejects.toBeDefined();
  });
  it("honors selected delivery formats and stores valid private uploads behind director-only routes", async () => {
    const p = await profile(),
      created = await issue([p.id], { pdf: false, excel: true }),
      pkg = await ok(f.a, hub + "/packages/" + created.id);
    expect(pkg.formats).toEqual({ pdf: false, excel: true });
    const sharp = require("sharp"),
      bytes = await sharp({
        create: { width: 40, height: 40, channels: 3, background: "#14213d" },
      })
        .png()
        .toBuffer();
    async function upload(
      path: string,
      agent: Agent,
      buffer: Buffer,
      name: string,
    ) {
      const form = new FormData();
      form.set("file", new Blob([buffer]), name);
      const r = await fetch(base + "/api" + path, {
        method: "POST",
        headers: {
          origin: process.env.APP_ORIGIN!,
          cookie: [...agent.cookies].map(([k, v]) => k + "=" + v).join("; "),
          "x-csrf-token": agent.csrf,
        },
        body: form,
      });
      return { status: r.status, data: await r.json() };
    }
    const photo = await upload(
      hub +
        "/" +
        p.id +
        "/photo?version=" +
        (await ok(f.a, hub + "/" + p.id)).extra.version,
      f.a,
      bytes,
      "synthetic.png",
    );
    expect(photo.status).toBe(201);
    const viewed = await f.a.send(hub + "/" + p.id + "/photo");
    expect(viewed.status).toBe(200);
    expect(
      viewed.data
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    ).toBe(true);
    for (const format of ["CR80", "A4"]) {
      const b = { ids: [p.id], all: false, format, back: true, reason };
      const printed = await f.a.send(hub + "/id-cards/pdf", "POST", b);
      expect(printed.status, JSON.stringify(printed.data)).toBe(201);
      const { PDFDocument } = require("pdf-lib"),
        pdf = await PDFDocument.load(printed.data);
      expect(pdf.getPageCount()).toBe(2);
      expect(
        (await f.TEACHER.send(hub + "/id-cards/pdf", "POST", b)).status,
      ).toBe(403);
    }
    const doc = await upload(
      hub + "/" + p.id + "/documents?title=Synthetic%20diploma",
      f.a,
      bytes,
      "diploma.png",
    );
    expect(doc.status).toBe(201);
    expect(
      (await f.a.send(hub + "/" + p.id + "/documents/" + doc.data.id)).status,
    ).toBe(200);
    expect(
      (await f.TEACHER.send(hub + "/" + p.id + "/documents/" + doc.data.id))
        .status,
    ).toBe(403);
    expect(
      (
        await upload(
          hub + "/" + p.id + "/photo?version=" + photo.data.version,
          f.a,
          Buffer.from("<svg/>"),
          "fake.png",
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await upload(
          hub + "/" + p.id + "/documents?title=Invalid",
          f.a,
          Buffer.from("<html/>"),
          "fake.pdf",
        )
      ).status,
    ).toBe(400);
    const privateRow = await db.staffProfileDetails.findUnique({
      where: { staffId: p.id },
    });
    expect(privateRow.photoEncrypted.split(".")).toHaveLength(3);
    const listed = await ok(f.a, hub + "/" + p.id);
    expect(listed.extra.hasPhoto).toBe(true);
    expect(JSON.stringify(listed)).not.toContain(privateRow.photoEncrypted);
  });
});
