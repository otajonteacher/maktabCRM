import {
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
const runtime = new URL(process.env.DATABASE_URL || "http://invalid"),
  owner = new URL(process.env.MIGRATION_DATABASE_URL || "http://invalid");
for (const [u, role] of [
  [runtime, "maktabcrm_app"],
  [owner, "maktabcrm_migrator"],
] as const)
  if (
    process.env.MAKTABCRM_TEST_DB !== "1" ||
    !["localhost", "127.0.0.1"].includes(u.hostname) ||
    !/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname) ||
    u.username !== role
  )
    throw Error("Separate local test database required");
if (runtime.host !== owner.host || runtime.pathname !== owner.pathname)
  throw Error("Test targets differ");
const require = createRequire(import.meta.url);
require("reflect-metadata");
const { PrismaClient } = require("@prisma/client"),
  { PrismaPg } = require("@prisma/adapter-pg"),
  { createApp } = require("../apps/api/dist/app"),
  { encrypt, digest, token } = require("../apps/api/dist/crypto"),
  { totp } = require("../apps/api/dist/auth");
const fixtures = new PrismaClient({
    adapter: new PrismaPg({ connectionString: owner.href }),
    errorFormat: "minimal",
  }),
  db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: runtime.href }),
    errorFormat: "minimal",
  }),
  migration = new Client({ connectionString: owner.href });
const password = "Synthetic-security-only-2026!",
  secret = "JBSWY3DPEHPK3PXP",
  reason = "Synthetic authorized security change";
let app: any,
  base = "",
  hash = "",
  f: any,
  clock = Date.now();
class Agent {
  cookies = new Map<string, string>();
  csrf = "";
  id = "";
  async send(
    path: string,
    method = "GET",
    body?: unknown,
    extra: Record<string, string> = {},
    proof = true,
  ): Promise<any> {
    const res = await fetch(base + "/api" + path, {
      method,
      headers: {
        cookie: [...this.cookies].map(([k, v]) => k + "=" + v).join("; "),
        origin: process.env.APP_ORIGIN!,
        ...(method === "GET"
          ? {}
          : { "content-type": "application/json", "x-csrf-token": this.csrf }),
        ...extra,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const cookie of res.headers.getSetCookie()) {
      const p = cookie.split(";")[0],
        at = p.indexOf("=");
      this.cookies.set(p.slice(0, at), p.slice(at + 1));
    }
    const data = res.headers.get("content-type")?.includes("json")
      ? await res.json()
      : Buffer.from(await res.arrayBuffer());
    if (proof && data.code === "SECURITY_STEP_UP_REQUIRED") {
      const verify = await this.send(
        "/security-studio/proof",
        "POST",
        {
          challengeId: data.detail.challengeId,
          password,
          code: totp(secret).generate({ timestamp: clock }),
        },
        {},
        false,
      );
      expect(verify.status, JSON.stringify(verify.data)).toBe(201);
      clock += 31000;
      vi.setSystemTime(new Date(clock));
      return this.send(
        path,
        method,
        body,
        { ...extra, "x-security-proof": verify.data.proofId },
        false,
      );
    }
    return { status: res.status, data, headers: res.headers };
  }
}
async function agent(user: any) {
  clock += 1;
  vi.setSystemTime(new Date(clock));
  const raw = token(),
    a = new Agent();
  a.id = user.id;
  await fixtures.session.create({
    data: {
      userId: user.id,
      tokenHash: digest(raw),
      securityVersion: user.securityVersion,
      createdAt: new Date(clock),
      lastSeenAt: new Date(clock),
      expiresAt: new Date(clock + 20 * 3600000),
    },
  });
  const c = await a.send("/auth/csrf");
  a.csrf = c.data.token;
  a.cookies.set("maktab_session", raw);
  return a;
}
beforeAll(async () => {
  await migration.connect();
  await migration.query(
    "DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app;",
  );
  for (const name of readdirSync("apps/api/prisma/migrations", {
    withFileTypes: true,
  })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort())
    await migration.query(
      readFileSync(
        "apps/api/prisma/migrations/" + name + "/migration.sql",
        "utf8",
      ),
    );
  hash = await require("argon2").hash(password, {
    type: require("argon2").argon2id,
    memoryCost: 65536,
    timeCost: 3,
  });
  app = await createApp();
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
});
beforeEach(async () => {
  clock = Date.now();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(clock));
  await migration.query('TRUNCATE "School" CASCADE');
  await fixtures.school.create({ data: { id: "school" } });
  const users: any = {},
    agents: any = {};
  for (const [key, role] of Object.entries({
    director: "DIRECTOR",
    deputy: "ASSISTANT",
    accountant: "ACCOUNTANT",
    teacher: "TEACHER",
  })) {
    const u = await fixtures.user.create({
      data: {
        login: "security_" + key,
        name: "Synthetic " + key,
        role,
        passwordHash: hash,
        totpEncrypted: encrypt(secret),
        totpCounter: null,
      },
    });
    users[key] = u;
    if (key === "deputy" || key === "teacher" || key === "accountant")
      await fixtures.staffProfile.create({
        data: {
          userId: u.id,
          employeeNo: "SEC_" + key,
          lastName: "Synthetic",
          firstName: key,
          kind: key === "teacher" ? "TEACHER" : "STAFF",
          staffType:
            key === "teacher"
              ? "TEACHER"
              : key === "accountant"
                ? "ACCOUNTANT"
                : "OIBDO",
          position: key,
          startDate: new Date("2020-01-01"),
          phone:
            key === "teacher"
              ? "+998901112233"
              : key === "accountant"
                ? "+998901112236"
                : "+998901112234",
        },
      });
    if (key === "deputy")
      await fixtures.journalPermission.create({
        data: { schoolId: "school", userId: u.id, canRead: true },
      });
    agents[key] = await agent(u);
  }
  const source = await fixtures.staffProfile.create({
    data: {
      employeeNo: "SEC_NEW",
      lastName: "Synthetic",
      firstName: "New teacher",
      kind: "TEACHER",
      staffType: "TEACHER",
      position: "Teacher",
      startDate: new Date("2020-01-01"),
      phone: "+998901112235",
    },
  });
  f = { users, ...agents, source };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await app?.close();
  await db.$disconnect();
  await fixtures.$disconnect();
  await migration.end();
});
describe("security studio authorization and workflow", () => {
  it("requires an authenticated authorized actor and returns masked real account data", async () => {
    expect((await new Agent().send("/security-studio/users")).status).toBe(401);
    expect((await f.teacher.send("/security-studio/users")).status).toBe(403);
    const r = await f.director.send("/security-studio/users");
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.total).toBe(4);
    expect(JSON.stringify(r.data)).not.toContain("+998901112233");
    expect(JSON.stringify(r.data)).not.toContain(hash);
    expect(r.data.items.find((x: any) => x.id === f.users.deputy.id).role).toBe(
      "DEPUTY",
    );
  });
  it("honors hidden phone fields for both raw domain data and pre-masked studio rows", async () => {
    for (const field of ["staffPhone", "guardianPhone"]) {
      const roles = await f.director.send("/security-studio/roles"),
        role = roles.data.items.find((r: any) => r.key === "DIRECTOR");
      const changed = await f.director.send(
        "/security-studio/roles/" + role.id + "/field",
        "POST",
        { version: role.version, field, state: "HIDDEN", reason },
      );
      expect(changed.status, JSON.stringify(changed.data)).toBe(201);
    }
    const staff = await f.director.send("/staff/directory");
    expect(staff.status, JSON.stringify(staff.data)).toBe(200);
    expect(staff.data.items.every((p: any) => p.phone === null)).toBe(true);
    const users = await f.director.send("/security-studio/users");
    expect(
      users.data.items
        .filter((p: any) => p.type === "STAFF")
        .every((p: any) => p.phone === null),
    ).toBe(true);
    const g = await fixtures.guardian.create({
      data: {
        firstName: "Synthetic",
        lastName: "Hidden contact",
        phone: "+998901234596",
      },
    });
    const guardian = await f.director.send("/parents/" + g.id);
    expect(guardian.status, JSON.stringify(guardian.data)).toBe(200);
    expect(guardian.data.phone).toBeNull();
    expect(
      (await fixtures.guardian.findUnique({ where: { id: g.id } })).phone,
    ).toBe(g.phone);
  });
  it("lets a read-only attendance grant read POST queries while rejecting attendance writes", async () => {
    const roles = await f.director.send("/security-studio/roles"),
      role = roles.data.items.find((r: any) => r.key === "TEACHER");
    const grant = {
      ...require("../apps/api/dist/security-catalog")
        .baseline("TEACHER")
        .find((g: any) => g.module === "attendance"),
      read: true,
      create: false,
      update: false,
      archive: false,
      export: false,
      approve: false,
    };
    await fixtures.securityGrant.upsert({
      where: { roleId_module: { roleId: role.id, module: "attendance" } },
      create: { ...grant, roleId: role.id, schoolId: "school" },
      update: grant,
    });
    const date = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Tashkent",
    }).format(new Date(clock));
    const query = await f.teacher.send("/attendance/day", "POST", { date });
    expect(query.status, JSON.stringify(query.data)).toBe(201);
    const denied = await f.teacher.send("/attendance/save", "POST", {});
    expect(denied.status).toBe(403);
  });
  it("preserves an authorized current masked phone on edits and rejects another record's mask", async () => {
    const g = await fixtures.guardian.create({
        data: {
          firstName: "Synthetic",
          lastName: "Contact",
          phone: "+998901234567",
        },
      }),
      { maskedPhone } = require("../apps/api/dist/security-catalog");
    const body = {
      firstName: "Synthetic updated",
      lastName: "Contact",
      middleName: "",
      phone: maskedPhone(g.phone),
      secondaryPhone: "",
      email: "",
      telegram: "",
      language: "UZ",
      version: g.version,
    };
    const saved = await f.director.send("/parents/" + g.id, "PATCH", body);
    expect(saved.status, JSON.stringify(saved.data)).toBe(200);
    expect(
      (await fixtures.guardian.findUnique({ where: { id: g.id } })).phone,
    ).toBe(g.phone);
    const forged = await f.director.send("/parents/" + g.id, "PATCH", {
      ...body,
      version: g.version + 1,
      phone: maskedPhone("+998901234568"),
    });
    expect(forged.status).toBe(409);
    expect(
      (
        await f.teacher.send("/parents/" + g.id, "PATCH", {
          ...body,
          version: g.version + 1,
        })
      ).status,
    ).toBe(403);
    expect(
      (await fixtures.guardian.findUnique({ where: { id: g.id } })).firstName,
    ).toBe("Synthetic updated");
    const legacy = await f.director.send("/guardians/" + g.id, "PATCH", {
      ...body,
      language: undefined,
      version: g.version + 1,
      active: true,
    });
    expect(legacy.status, JSON.stringify(legacy.data)).toBe(200);
    expect(
      (await fixtures.guardian.findUnique({ where: { id: g.id } })).phone,
    ).toBe(g.phone);
  });
  it("opens ordinary director finance reads after login MFA and keeps role changes protected", async () => {
    const director = new Agent();
    director.csrf = (await director.send("/auth/csrf")).data.token;
    const login = await director.send("/auth/login", "POST", {
      login: f.users.director.login,
      password,
    });
    expect(login.status, JSON.stringify(login.data)).toBe(201);
    expect(login.data.next).toBe("verify");
    expect((await director.send("/auth/me")).status).toBe(401);
    const verified = await director.send("/auth/mfa", "POST", {
      code: totp(secret).generate({ timestamp: clock }),
    });
    expect(verified.status, JSON.stringify(verified.data)).toBe(201);
    clock += 31 * 60000;
    vi.setSystemTime(new Date(clock));
    expect((await director.send("/auth/me")).status).toBe(200);
    const ordinary = (path: string) => director.send(path, "GET", undefined, {}, false);
    const summary = await ordinary("/dashboard/summary");
    expect(summary.status, JSON.stringify(summary.data)).toBe(200);
    expect(summary.data.finance).toMatchObject({ netCash: "0.00", debt: "0.00" });
    for (const path of ["/dashboard/widgets?section=finance", "/finance/desk/access"]) {
      const result = await ordinary(path);
      expect(result.status, JSON.stringify(result.data)).toBe(200);
    }
    expect(await fixtures.securityProof.count({ where: { userId: f.users.director.id } })).toBe(0);
    const roles = await ordinary("/security-studio/roles");
    const copyId = roles.data.items.find((r: any) => r.key === "TEACHER").id;
    const protectedAction = await director.send("/security-studio/roles", "POST", {
      name: "Synthetic director role",
      copyId,
      readOnly: true,
      mfa: false,
      reason,
    }, {}, false);
    expect(protectedAction.data.code).toBe("SECURITY_STEP_UP_REQUIRED");
    expect(protectedAction.data.detail.mfa).toBe(true);
    const accountantSession = await agent(f.users.accountant);
    const accountant = await accountantSession.send("/finance/desk/access", "GET", undefined, {}, false);
    expect(accountant.status, JSON.stringify(accountant.data)).toBe(200);
    expect((await f.teacher.send("/dashboard/summary")).status).toBe(403);
    expect((await new Agent().send("/dashboard/summary")).status).toBe(401);
  });

  it("loads the director academic summary while finance is idle or emergency-blocked", async () => {
    const session = await fixtures.session.findUniqueOrThrow({
      where: { tokenHash: digest(f.director.cookies.get("maktab_session")) },
    });
    await fixtures.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date(clock - 16 * 60000) },
    });
    const idle = await f.director.send("/dashboard/summary", "GET", undefined, { "x-background-refresh": "1" }, false);
    expect(idle.status, JSON.stringify(idle.data)).toBe(200);
    expect(idle.data.finance).toBeNull();
    expect(idle.data.attendance.chart).toHaveLength(7);
    expect((await f.director.send("/dashboard/widgets?section=finance", "GET", undefined, {}, false)).status).toBe(401);
    await fixtures.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(clock) } });
    await fixtures.securityPolicy.upsert({
      where: { schoolId: "school" },
      create: { schoolId: "school", emergency: true },
      update: { emergency: true },
    });
    const emergency = await f.director.send("/dashboard/summary", "GET", undefined, {}, false);
    expect(emergency.status, JSON.stringify(emergency.data)).toBe(200);
    expect(emergency.data.finance).toBeNull();
    for (const path of ["/dashboard/widgets?section=finance", "/dashboard/Widgets/?section=finance"]) {
      const blocked = await f.director.send(path, "GET", undefined, {}, false);
      expect(blocked.status).toBe(423);
      expect(blocked.data.code).toBe("SECURITY_EMERGENCY");
    }
  });

  it("returns a bound challenge and prevents using another session or changed body as its proof", async () => {
    const roles = await f.director.send("/security-studio/roles"),
      teacher = roles.data.items.find((r: any) => r.key === "TEACHER");
    const body = {
      name: "Synthetic custom",
      copyId: teacher.id,
      readOnly: true,
      mfa: false,
      reason,
    };
    const first = await f.director.send(
      "/security-studio/roles",
      "POST",
      body,
      {},
      false,
    );
    expect(first.status).toBe(403);
    expect(first.data.code).toBe("SECURITY_STEP_UP_REQUIRED");
    const wrong = await f.deputy.send(
      "/security-studio/proof",
      "POST",
      {
        challengeId: first.data.detail.challengeId,
        password,
        code: totp(secret).generate({ timestamp: clock }),
      },
      {},
      false,
    );
    expect(wrong.status).toBe(403);
    const proof = await f.director.send(
      "/security-studio/proof",
      "POST",
      {
        challengeId: first.data.detail.challengeId,
        password,
        code: totp(secret).generate({ timestamp: clock }),
      },
      {},
      false,
    );
    expect(proof.status, JSON.stringify(proof.data)).toBe(201);
    const changed = await f.director.send(
      "/security-studio/roles",
      "POST",
      { ...body, name: "Changed" },
      { "x-security-proof": proof.data.proofId },
      false,
    );
    expect(changed.status).toBe(403);
    const saved = await f.director.send(
      "/security-studio/roles",
      "POST",
      body,
      { "x-security-proof": proof.data.proofId },
      false,
    );
    expect(saved.status, JSON.stringify(saved.data)).toBe(201);
    expect(
      await fixtures.securityGrant.count({ where: { roleId: saved.data.id } }),
    ).toBe(0);
  });
  it("keeps student invitations private, consumes them once and accepts the new password", async () => {
    const pupil=await fixtures.student.create({data:{firstName:"Synthetic",lastName:"Invited pupil",status:"ACTIVE"}});
    const made = await f.director.send("/security-studio/invites", "POST", {
      type: "STUDENT",
      profileId: pupil.id,
      reason,
    });
    expect(made.status, JSON.stringify(made.data)).toBe(201);
    expect(made.data.url).toContain("/invite#");
    expect(JSON.stringify(made.data)).not.toContain("password");
    const raw = made.data.url.split("#")[1],
      recipient = new Agent(),
      csrf = await recipient.send("/auth/csrf");
    recipient.csrf = csrf.data.token;
    const accepted = await recipient.send(
      "/security-studio/invites/accept",
      "POST",
      { token: raw, password },
    );
    expect(accepted.status, JSON.stringify(accepted.data)).toBe(201);
    expect(
      (
        await recipient.send("/security-studio/invites/accept", "POST", {
          token: raw,
          password,
        })
      ).status,
    ).toBe(400);
    const login = await recipient.send("/auth/login", "POST", {
      login: accepted.data.login,
      password,
    });
    expect(login.status, JSON.stringify(login.data)).toBe(201);
    expect(login.data.next).toBe("dashboard");
    const user = await fixtures.user.findUnique({
      where: { login: accepted.data.login },
    });
    expect(user.mustChangePassword).toBe(false);
    expect(await require("argon2").verify(user.passwordHash, password)).toBe(
      true,
    );
  });
  it("does not allow a direct unaudited role mutation or a cross-school RLS context", async () => {
    const roles = await f.director.send("/security-studio/roles"),
      role = roles.data.items.find((r: any) => r.key === "TEACHER"),
      session = await fixtures.session.findUnique({
        where: { tokenHash: digest(f.director.cookies.get("maktab_session")) },
      });
    await expect(
      db.$transaction(async (tx: any) => {
        await tx.$queryRaw`SELECT set_config('app.security_actor',${f.users.director.id},true),set_config('app.security_school','school',true),set_config('app.security_session',${session.id},true)`;
        await tx.securityRole.update({
          where: { id: role.id },
          data: { version: { increment: 1 } },
        });
      }),
    ).rejects.toThrow();
    expect(
      (await fixtures.securityRole.findUnique({ where: { id: role.id } }))
        .version,
    ).toBe(0);
    const result = await db.$transaction(async (tx: any) => {
      await tx.$queryRaw`SELECT set_config('app.security_actor',${f.users.director.id},true),set_config('app.security_school','other',true),set_config('app.security_session',${session.id},true)`;
      return tx.securityRole.findMany();
    });
    expect(result).toEqual([]);
  });
  it("requires TOTP for high roles, accepts phone/password and remembers only low-risk devices", async () => {
    const a = new Agent(),
      csrf = await a.send("/auth/csrf");
    a.csrf = csrf.data.token;
    const login = await a.send("/auth/login", "POST", {
      login: "+998 90 111 22 34",
      password,
      remember: true,
    });
    expect(login.status, JSON.stringify(login.data)).toBe(201);
    expect(login.data.next).toBe("verify");
    expect(await fixtures.securityDevice.count()).toBe(0);
    await fixtures.user.update({
      where: { id: f.users.teacher.id },
      data: { totpEncrypted: null },
    });
    const low = await a.send("/auth/login", "POST", {
      login: "+998901112233",
      password,
      remember: true,
    });
    expect(low.status, JSON.stringify(low.data)).toBe(201);
    expect(low.data.next).toBe("dashboard");
    expect(
      await fixtures.securityDevice.count({
        where: { userId: f.users.teacher.id },
      }),
    ).toBe(1);
    expect(a.cookies.get("maktab_device")).toMatch(/^[a-f0-9]{64}$/);
    for (const path of ["request", "verify"]) {
      expect(
        (
          await a.send("/auth/parent/" + path, "POST", {
            phone: "+998901112233",
            ...(path === "verify" ? { code: "123456" } : {}),
          })
        ).status,
      ).toBe(410);
    }
  });
  it("enforces two sessions, 20-hour absolute and distinct normal/finance idle windows", async () => {
    const a = await agent(f.users.teacher),
      b = await agent(f.users.teacher);
    expect((await f.teacher.send("/auth/me")).status).toBe(401);
    expect((await a.send("/auth/me")).status).toBe(200);
    expect((await b.send("/auth/me")).status).toBe(200);
    const ts = await fixtures.session.findUnique({
      where: { tokenHash: digest(a.cookies.get("maktab_session")) },
    });
    await fixtures.session.update({
      where: { id: ts.id },
      data: { lastSeenAt: new Date(clock - 89 * 60000) },
    });
    expect(
      (
        await a.send("/auth/me", "GET", undefined, {
          "x-background-refresh": "1",
        })
      ).status,
    ).toBe(200);
    await fixtures.session.update({
      where: { id: ts.id },
      data: { lastSeenAt: new Date(clock - 91 * 60000) },
    });
    expect((await a.send("/auth/me")).status).toBe(401);
    await fixtures.session.updateMany({
      where: { userId: f.users.accountant.id },
      data: { lastSeenAt: new Date(clock - 16 * 60000) },
    });
    expect((await f.accountant.send("/auth/me")).status).toBe(401);
    await fixtures.session.updateMany({
      where: { userId: f.users.director.id },
      data: { expiresAt: new Date(clock - 1) },
    });
    expect((await f.director.send("/auth/me")).status).toBe(401);
  });
  it("restricts raw parent phones to Deputy, requires a reason, and omits them from audit", async () => {
    const g = await fixtures.guardian.create({
      data: {
        lastName: "Synthetic",
        firstName: "Guardian",
        phone: "+998901234599",
      },
    });
    expect(
      (
        await f.director.send("/security-studio/reveal/" + g.id, "POST", {
          reason,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.teacher.send("/security-studio/reveal/" + g.id, "POST", {
          reason,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.deputy.send("/security-studio/reveal/" + g.id, "POST", {
          reason: "x",
        })
      ).status,
    ).toBe(400);
    const shown = await f.deputy.send(
      "/security-studio/reveal/" + g.id,
      "POST",
      { reason },
    );
    expect(shown.status, JSON.stringify(shown.data)).toBe(201);
    expect(shown.data.phone).toBe(g.phone);
    expect(
      new Date(shown.data.expiresAt).getTime() - clock,
    ).toBeLessThanOrEqual(600000);
    const logs = await fixtures.auditEvent.findMany({
      where: { actorId: f.users.deputy.id },
    });
    expect(
      JSON.stringify(logs, (_k, v) =>
        typeof v === "bigint" ? v.toString() : v,
      ),
    ).not.toContain(g.phone);
  });
  it("requires explicit custodial cabinet access and keeps an unrelated child outside parent scope", async () => {
    const u = await fixtures.user.create({
        data: {
          login: "synthetic_parent",
          name: "Synthetic parent",
          role: "PARENT",
          passwordHash: hash,
        },
      }),
      g = await fixtures.guardian.create({
        data: {
          userId: u.id,
          lastName: "Synthetic",
          firstName: "Parent",
          phone: "+998901234598",
        },
      }),
      one = await fixtures.student.create({
        data: { firstName: "Allowed", lastName: "Synthetic", status: "ACTIVE" },
      }),
      two = await fixtures.student.create({
        data: {
          firstName: "Restricted",
          lastName: "Synthetic",
          status: "ACTIVE",
        },
      });
    const link = await fixtures.studentGuardian.create({
      data: {
        studentId: one.id,
        guardianId: g.id,
        relationship: "MOTHER",
        primaryContact: true,
        financialAccess: true,
        confirmedById: f.users.director.id,
      },
    });
    await fixtures.studentGuardian.create({
      data: {
        studentId: two.id,
        guardianId: g.id,
        relationship: "MOTHER",
        primaryContact: false,
        financialAccess: true,
        confirmedById: f.users.director.id,
      },
    });
    const p = await agent(u);
    expect((await p.send("/auth/me")).status).toBe(401);
    await fixtures.studentGuardian.update({
      where: { id: link.id },
      data: { validTo: new Date(clock) },
    });
    await fixtures.studentGuardian.create({
      data: {
        studentId: one.id,
        guardianId: g.id,
        relationship: "MOTHER",
        cabinetAccess: true,
        financialAccess: true,
        confirmedById: f.users.director.id,
      },
    });
    expect((await p.send("/auth/me")).status).toBe(200);
    const scope = await db.$transaction(async (tx: any) =>
      require("../apps/api/dist/finance").FinanceService.prototype.parentIds.call(
        {},
        tx,
        { actor: { id: u.id, schoolId: "school" } },
      ),
    );
    expect(scope).toEqual([one.id]);
  });
  it("binds export approval to its frozen audit snapshot and consumes it once", async () => {
    const body = { section: "audit", format: "XLSX", reason };
    const proposal = await f.director.send(
      "/security-studio/export",
      "POST",
      body,
    );
    expect(proposal.status, JSON.stringify(proposal.data)).toBe(202);
    expect(proposal.data.state).toBe("PENDING");
    const self = await f.director.send(
      "/security-studio/changes/" + proposal.data.id + "/decision",
      "POST",
      { version: 0, action: "APPROVE", reason },
    );
    expect(self.status).toBe(403);
    const approved = await f.deputy.send(
      "/security-studio/changes/" + proposal.data.id + "/decision",
      "POST",
      { version: 0, action: "APPROVE", reason },
    );
    expect(approved.status, JSON.stringify(approved.data)).toBe(201);
    const file = await f.director.send("/security-studio/export", "POST", {
      ...body,
      approvalId: proposal.data.id,
    });
    expect(file.status, JSON.stringify(file.data)).toBe(200);
    expect(Buffer.isBuffer(file.data)).toBe(true);
    expect(file.data.subarray(0, 2).toString()).toBe("PK");
    expect(
      (
        await fixtures.securityChange.findUnique({
          where: { id: proposal.data.id },
        })
      ).state,
    ).toBe("COMPLETED");
  });
  it("requires a second approver for a large legacy export and consumes that approval only once", async () => {
    await fixtures.staffProfile.createMany({
      data: Array.from({ length: 501 }, (_, i) => ({
        employeeNo: "SEC_VOLUME_" + i,
        firstName: "Synthetic " + i,
        lastName: "Export fixture",
        kind: "STAFF",
        staffType: "OTHER",
        position: "Synthetic",
        startDate: new Date("2020-01-01"),
      })),
    });
    const path = "/staff/directory/export",
      body = { format: "XLSX", scope: "ALL", includeContact: false },
      headers = { "x-security-reason": encodeURIComponent(reason) },
      first = await f.director.send(path, "POST", body, headers);
    expect(first.status, JSON.stringify(first.data)).toBe(403);
    expect(first.data.code).toBe("SECURITY_APPROVAL_REQUIRED");
    expect(
      await fixtures.auditEvent.count({ where: { action: "STAFF_EXPORTED" } }),
    ).toBe(0);
    const approved = await f.deputy.send(
      "/security-studio/changes/" + first.data.requestId + "/decision",
      "POST",
      { version: 0, action: "APPROVE", reason },
    );
    expect(approved.status, JSON.stringify(approved.data)).toBe(201);
    const file = await f.director.send(path, "POST", body, headers);
    expect(file.status, JSON.stringify(file.data)).toBe(201);
    expect(file.data.subarray(0, 2).toString()).toBe("PK");
    expect(
      (
        await fixtures.securityChange.findUnique({
          where: { id: first.data.requestId },
        })
      ).state,
    ).toBe("COMPLETED");
    const repeat = await f.director.send(path, "POST", body, headers);
    expect(repeat.status).toBe(403);
    expect(repeat.data.code).toBe("SECURITY_APPROVAL_REQUIRED");
    expect(repeat.data.requestId).not.toBe(first.data.requestId);
  });
  it("masks CSV contacts and preserves file traces beyond five director exports", async () => {
    const body = {
        format: "CSV",
        scope: "FILTERED",
        q: "SEC_NEW",
        includeContact: true,
      },
      headers = { "x-security-reason": encodeURIComponent(reason) };
    for (let i = 0; i < 6; i++) {
      const file = await f.director.send(
        "/staff/directory/export",
        "POST",
        body,
        headers,
      );
      expect(file.status, JSON.stringify(file.data)).toBe(201);
      const csv = file.data.toString("utf8");
      expect(csv).not.toContain(f.source.phone);
      expect(csv).toContain("••");
      expect(csv).toContain("WM-");
    }
    const repeated = await f.director.send(
      "/staff/directory/export",
      "POST",
      body,
      headers,
    );
    expect(repeated.status).toBe(201);
    const studio=await f.director.send("/security-studio/export","POST",{section:"users",format:"XLSX",reason});expect(studio.status).toBe(200);
    expect(
      await fixtures.auditEvent.count({
        where: {
          action: "SECURITY_FILE_DELIVERED",
          actorId: f.users.director.id,
        },
      }),
    ).toBe(7);
  });
  it('exempts both deputy types from the daily count without exempting ordinary assistants or teachers',async()=>{
    for(let i=0;i<6;i++){const file=await f.deputy.send('/deputy/teachers/export','POST',{}, {'x-security-reason':encodeURIComponent(reason)});expect(file.status,JSON.stringify(file.data)).toBe(201)}
    expect(await fixtures.auditEvent.count({where:{actorId:f.users.deputy.id,action:'SECURITY_FILE_DELIVERED'}})).toBe(6);
    const {enforceDailyExportQuota}=require('../apps/api/dist/security-export-control');
    await fixtures.staffProfile.update({where:{userId:f.users.deputy.id},data:{staffType:'MMIBDO'}});await expect(fixtures.$transaction((tx:any)=>enforceDailyExportQuota(tx,f.users.deputy))).resolves.toBeUndefined();
    for(const type of ['OTHER','TEACHER']){await fixtures.staffProfile.update({where:{userId:f.users.deputy.id},data:{staffType:type,kind:type==='TEACHER'?'TEACHER':'STAFF'}});await expect(fixtures.$transaction((tx:any)=>enforceDailyExportQuota(tx,f.users.deputy))).rejects.toThrow('Kunlik eksport limiti')}
  });
  it("checks handover again at closure and rejects excess import/permission fields", async () => {
    expect(
      (
        await f.director.send("/security-studio/imports/confirm", "POST", {
          id: randomUUID(),
          version: 0,
          reason,
          role: "DIRECTOR",
        })
      ).status,
    ).toBe(400);
    const noJob = await f.teacher.send("/security-studio/imports/template");
    expect(noJob.status).toBe(403);
    const source = await fixtures.staffProfile.findFirst({
        where: { userId: f.users.teacher.id },
      }),
      year = await fixtures.academicYear.create({
        data: {
          name: "Synthetic handover year",
          startDate: new Date("2026-01-01"),
          endDate: new Date("2027-12-31"),
          status: "ACTIVE",
        },
      }),
      schoolClass = await fixtures.schoolClass.create({
        data: {
          academicYearId: year.id,
          code: "7A",
          grade: 7,
          label: "A",
          capacity: 30,
          shift: "MORNING",
        },
      }),
      subject = await fixtures.subject.create({
        data: { code: "handover", name: "Synthetic handover subject" },
      });
    await fixtures.staffSubject.create({
      data: { staffId: source.id, subjectId: subject.id },
    });
    const plan = await fixtures.classTeachingPlan.create({
      data: {
        classId: schoolClass.id,
        subjectId: subject.id,
        teacherId: source.id,
        mode: "WHOLE_CLASS",
        startDate: new Date("2026-01-01"),
        endDate: new Date("2027-12-31"),
      },
    });
    const preview = await f.director.send(
      "/security-studio/staff/" + source.id + "/handover",
    );
    expect(preview.data.items.find((x: any) => x.key === "plans").count).toBe(
      1,
    );
    expect(preview.data.canClose).toBe(false);
    expect(
      (
        await f.director.send(
          "/security-studio/staff/" + source.id + "/close",
          "POST",
          { reason },
        )
      ).status,
    ).toBe(409);
    await fixtures.classTeachingPlan.update({
      where: { id: plan.id },
      data: {
        endDate: new Date(
          new Intl.DateTimeFormat("sv-SE", {
            timeZone: "Asia/Tashkent",
          }).format(new Date()),
        ),
        version: { increment: 1 },
      },
    });
    const closed = await f.director.send(
      "/security-studio/staff/" + source.id + "/close",
      "POST",
      { reason },
    );
    expect(closed.status, JSON.stringify(closed.data)).toBe(201);
    expect(
      (await fixtures.user.findUnique({ where: { id: f.users.teacher.id } }))
        .active,
    ).toBe(false);
    expect((await f.teacher.send("/auth/me")).status).toBe(401);
  });
  it("expires assignment permissions and blocks stale, self or repeated reviews", async () => {
    const roles = await f.director.send("/security-studio/roles"),
      role = roles.data.items.find((x: any) => x.key === "TEACHER");
    const change = await f.director.send(
      "/security-studio/assignments",
      "POST",
      {
        roleId: role.id,
        userId: f.users.teacher.id,
        classIds: [],
        groupIds: [],
        from: new Date(clock).toISOString(),
        until: new Date(clock + 3600000).toISOString(),
        reason,
      },
    );
    expect(change.status, JSON.stringify(change.data)).toBe(201);
    const approve = await f.deputy.send(
      "/security-studio/changes/" + change.data.id + "/decision",
      "POST",
      { version: 0, action: "APPROVE", reason },
    );
    expect(approve.status, JSON.stringify(approve.data)).toBe(201);
    expect(
      (
        await f.deputy.send(
          "/security-studio/changes/" + change.data.id + "/decision",
          "POST",
          { version: 0, action: "APPROVE", reason },
        )
      ).status,
    ).toBe(409);
    const self = await f.director.send("/security-studio/assignments", "POST", {
      roleId: role.id,
      userId: f.users.director.id,
      classIds: [],
      groupIds: [],
      reason,
    });
    expect(self.status).toBe(403);
  });
  it("lets the technical administrator manage ordinary accounts and blocks protected decisions", async () => {
    const u = await fixtures.user.create({
      data: {
        login: "synthetic_admin",
        name: "Synthetic administrator",
        role: "ASSISTANT",
        passwordHash: hash,
        totpEncrypted: encrypt(secret),
      },
    });
    await fixtures.staffProfile.create({
      data: {
        userId: u.id,
        employeeNo: "SEC_ADMIN",
        firstName: "Technical",
        lastName: "Synthetic",
        kind: "STAFF",
        staffType: "OTHER",
        position: "Technical admin",
        startDate: new Date("2020-01-01"),
      },
    });
    const roles = await f.director.send("/security-studio/roles"),
      role = roles.data.items.find((x: any) => x.key === "ADMIN"),
      change = await f.director.send("/security-studio/assignments", "POST", {
        roleId: role.id,
        userId: u.id,
        classIds: [],
        groupIds: [],
        reason,
      });
    expect(change.status, JSON.stringify(change.data)).toBe(201);
    expect(
      (
        await f.deputy.send(
          "/security-studio/changes/" + change.data.id + "/decision",
          "POST",
          { version: 0, action: "APPROVE", reason },
        )
      ).status,
    ).toBe(201);
    await fixtures.securityGrant.create({data:{schoolId:"school",roleId:role.id,module:"finance",
      read:true,create:true,update:true,approve:true,export:true,scope:"ALL",operationalDelegation:true}});
    // The fixture advances the JavaScript clock to get fresh TOTP counters.
    // SQL evaluates assignment start times using the real database clock.
    await migration.query(`UPDATE "SecurityAssignment" SET "from"=now() - interval '1 minute' WHERE "userId"=$1`, [u.id]);
    const a = new Agent();
    a.csrf = (await a.send("/auth/csrf")).data.token;
    const login = await a.send("/auth/login", "POST", {login:u.login,password});
    expect(login.data.next).toBe("verify");
    expect((await a.send("/auth/me")).status).toBe(401);
    const verified = await a.send("/auth/mfa", "POST", {code:totp(secret).generate({timestamp:clock})});
    expect(verified.status).toBe(201);
    clock += 31000;
    vi.setSystemTime(new Date(clock));
    expect((await a.send("/auth/me")).data.securityRole).toBe("ADMIN");
    expect((await a.send("/security-studio/users")).status).toBe(200);
    for (const path of [
      "/finance/overview",
      "/dashboard/widgets?section=finance",
      "/reports/data?section=finance",
      "/reports/studio/data?section=finance",
      "/kpi/studio/payroll",
      "/security-studio/policy",
    ]) expect((await a.send(path)).status, path).toBe(403);
    for (const path of ["/journal/catalog", "/students/directory", "/dashboard/summary"]) {
      const result = await a.send(path);
      expect(result.status, path + " " + JSON.stringify(result.data)).toBe(200);
      if (path === "/dashboard/summary") {
        expect(result.data.finance).toBeNull();
        expect(result.data.accountStatus.active).toBeGreaterThan(0);
      }
    }
    for (const path of [
      "/journal/policies", "/timetable/publish", "/substitutions/choose",
      "/exams/" + randomUUID() + "/publish", "/kpi/studio/cycles/" + randomUUID() + "/stage",
      "/security-studio/assignments", "/parents/" + randomUUID() + "/cabinet",
    ]) expect((await a.send(path, "POST", {}, {}, false)).status, path).toBe(403);
    expect((await a.send('/security-studio/invites','POST',{type:'STAFF',profileId:f.source.id,reason})).status).toBe(403);
    const pupil=await fixtures.student.create({data:{firstName:'Synthetic',lastName:'Student approval',status:'ACTIVE'}});
    const request = { type:"STUDENT",profileId:pupil.id,reason };
    const unverified = await a.send("/security-studio/invites", "POST", request, {}, false);
    expect(unverified.data.code).toBe("SECURITY_STEP_UP_REQUIRED");
    const result = await a.send("/security-studio/invites", "POST", request);
    expect(result.status, JSON.stringify(result.data)).toBe(201);
    expect(result.data.url).toContain("/invite#");
    expect(await fixtures.securityInvite.count()).toBe(1);
    const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Tashkent"}).format(new Date(clock));
    const relativeDate = (days: number) => new Date(Date.parse(today+"T00:00:00Z") + days*86400000);
    const year = await fixtures.academicYear.create({
      data:{name:"Synthetic school year",startDate:relativeDate(-120),endDate:relativeDate(120),status:"ACTIVE"},
    });
    const classBody = {academicYearId:year.id,code:"7-A",label:"A",grade:7,shift:"MORNING",capacity:25};
    const classroom = await a.send("/academic/classes","POST",classBody);
    expect(classroom.status,JSON.stringify(classroom.data)).toBe(201);
    const board = await a.send("/timetable/board","POST",{yearId:year.id});
    expect(board.status,JSON.stringify(board.data)).toBe(201);
    const saved = await a.send("/timetable/save","POST",
      {yearId:year.id,version:board.data.version,baseHash:board.data.baseHash,entries:board.data.entries});
    expect(saved.status,JSON.stringify(saved.data)).toBe(201);
    expect(saved.data.status).toBe("DRAFT");
    expect(await fixtures.timetablePublication.count()).toBe(0);
    const home = await a.send("/dashboard/summary");
    expect(home.status,JSON.stringify(home.data)).toBe(200);
    expect(home.data.journalQuality).toEqual({ungradedTeachers:0,late:0,ungraded:0});
    expect((await a.send("/exam-studio/create","POST",{publishNow:true})).status).toBe(403);
    const subject = await fixtures.subject.create({data:{code:"TEST",name:"Synthetic examination subject"}});
    const question = await a.send("/exams/questions","POST",{
       subjectId:subject.id,grade:7,topic:"Synthetic topic",difficulty:"MEDIUM",kind:"MULTI",
       text:"Synthetic draft examination question",options:["One","Two","Three"],answers:[0,2],
       maxPoints:2,status:"DRAFT",reason,
    });
    expect(question.status,JSON.stringify(question.data)).toBe(201);
    const parent = await a.send("/parents","POST",{
       firstName:"Synthetic",lastName:"Guardian",phone:"+998901445566",
       children:[{studentId:pupil.id,relationship:"MOTHER",contractOwner:false}],openCabinet:false,
    });
    expect(parent.status,JSON.stringify(parent.data)).toBe(201);
    expect(await fixtures.studentGuardian.findFirst({where:{guardianId:parent.data.id}}))
      .toMatchObject({cabinetAccess:false,financialAccess:false,contractOwner:false,notifications:false});
    const parentDetails = await a.send("/parents/" + parent.data.id);
    expect(parentDetails.status).toBe(200);
    expect(parentDetails.data.finance).toEqual({debt:null,nextPayment:null,discounts:[]});
    const noGuardianInvite = await a.send("/security-studio/invites","POST",{type:"GUARDIAN",profileId:parent.data.id,reason});
    expect(noGuardianInvite.status).toBe(400);
    const preview = await a.send("/staff-logins/preview","POST",{ids:[f.source.id]});
    expect(preview.status,JSON.stringify(preview.data)).toBe(201);
    const newStaff = await a.send("/staff-logins/create","POST",{
      ids:[f.source.id],snapshot:preview.data.snapshot,requestKey:randomUUID(),reason,
    });
    expect(newStaff.status,JSON.stringify(newStaff.data)).toBe(201);
    const ownPackage = await a.send("/staff-logins/packages/" + newStaff.data.id);
    expect(ownPackage.status).toBe(200);
    expect(ownPackage.data.cards[0].login).toContain("synthetic");
    expect(ownPackage.data.cards[0].password).toBeTruthy();
    const cardPdf = await a.send("/staff-logins/packages/" + newStaff.data.id + "/pdf");
    expect(cardPdf.status).toBe(200);
    expect(cardPdf.data.subarray(0, 4).toString()).toBe("%PDF");
    expect((await f.director.send("/staff-logins/packages/" + newStaff.data.id)).status).toBe(404);
    const anotherSession = await agent(await fixtures.user.findUnique({where:{id:u.id}}));
    expect((await anotherSession.send("/staff-logins/packages/" + newStaff.data.id)).status).toBe(404);
    const staffUser = await fixtures.user.findUniqueOrThrow({where:{login:ownPackage.data.cards[0].login}});
    const reset = await a.send("/staff-logins/users/" + staffUser.id + "/reset", "POST",
      {version:staffUser.securityVersion,reason});
    expect(reset.status).toBe(201);
    expect(typeof reset.data.password).toBe("string");
    expect(reset.data.password).not.toBe(ownPackage.data.cards[0].password);
    expect((await a.send("/staff-logins/users/" + f.users.accountant.id + "/reset","POST",
      {version:f.users.accountant.securityVersion,reason})).status).toBe(403);
    const term = await fixtures.term.create({data:{schoolId:"school",academicYearId:year.id,
      order:1,name:"Synthetic term",startDate:relativeDate(-60),endDate:relativeDate(30),status:"OPEN"}});
    const templates = await a.send("/kpi/studio/templates/starters","POST",
      {effectiveTermId:term.id,family:"TEACHER",reason});
    expect(templates.status,JSON.stringify(templates.data)).toBe(201);
    expect(templates.data.items[0].status).toBe("DRAFT");
    expect((await a.send("/kpi/studio/templates/" + templates.data.items[0].id + "/approve","POST",
      {version:0,reason})).status).toBe(403);
    const profile = await a.send("/security-studio/users/" + f.users.teacher.id);
    expect(profile.data.canManageState).toBe(true);
    const protectedProfile = await a.send("/security-studio/users/" + f.users.deputy.id);
    expect(protectedProfile.data.canManageState).toBe(false);
    const protectedBlock = await a.send("/security-studio/users/" + f.users.deputy.id + "/state", "POST",
      { version: protectedProfile.data.user.version, active:false, reason });
    expect(protectedBlock.status).toBe(403);
    const blocked = await a.send("/security-studio/users/" + f.users.teacher.id + "/state", "POST",
      { version: profile.data.user.version, active:false, reason });
    expect(blocked.status, JSON.stringify(blocked.data)).toBe(201);
    expect((await fixtures.user.findUnique({where:{id:f.users.teacher.id}}))?.active).toBe(false);
  });
  it("runs a real daily chain verification and stores an immutable signed checkpoint", async () => {
    const worker = app.get(
      require("../apps/api/dist/security-worker").SecurityWorker,
    );
    await worker.tick();
    const checkpoint = await fixtures.securityCheckpoint.findFirst({
      where: { schoolId: "school" },
    });
    expect(checkpoint).toBeTruthy();
    expect(checkpoint.signature).toMatch(/^[a-f0-9]{64}$/);
    const log = await f.director.send("/security-studio/audit");
    expect(log.status, JSON.stringify(log.data)).toBe(200);
    expect(log.data.checkpoint.signature).toBe(true);
    await expect(db.securityCheckpoint.deleteMany()).rejects.toThrow();
  });
  it("applies emergency mode and leave restrictions to existing API paths", async () => {
    const p = await f.director.send("/security-studio/policy"),
      saved = await f.director.send("/security-studio/emergency", "POST", {
        version: p.data.version,
        enabled: true,
        reason,
      });
    expect(saved.status, JSON.stringify(saved.data)).toBe(201);
    expect((await f.director.send("/finance/overview")).status).toBe(423);
    expect((await f.teacher.send("/auth/me")).status).toBe(401);
  });

  it("previews strict XLSX, rejects a role column, rechecks source and creates each account only once", async () => {
    const {
        workbookParts,
        worksheet,
      } = require("../apps/api/dist/xlsx-workbook"),
      { zipParts } = require("../apps/api/dist/teacher-xlsx");
    async function bytes(extra = false) {
      return zipParts(
        workbookParts([
          {
            name: "Yoriqnoma",
            xml: worksheet([["maktabcrm:security-accounts:v1"]], [100]),
          },
          {
            name: "Malumotlar",
            xml: worksheet(
              [
                [
                  "Xodim kodi",
                  "F.I.O.",
                  "Telefon",
                  "Lavozim",
                  ...(extra ? ["Rol"] : []),
                ],
                [
                  "SEC_NEW",
                  "Synthetic New teacher",
                  "+998901112235",
                  "Teacher",
                  ...(extra ? ["DIRECTOR"] : []),
                ],
              ],
              [30, 30, 30, 30],
            ),
          },
          {
            name: "Namuna",
            xml: worksheet(
              [["Xodim kodi", "F.I.O.", "Telefon", "Lavozim"]],
              [30, 30, 30, 30],
            ),
          },
        ]),
      );
    }
    async function upload(buffer: Buffer, a = f.director) {
      const body = new FormData();
      body.append("file", new Blob([buffer]), "accounts.xlsx");
      body.append("reason", reason);
      const response = await fetch(
        base + "/api/security-studio/imports/preview",
        {
          method: "POST",
          headers: {
            cookie: [...a.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
            origin: process.env.APP_ORIGIN!,
            "x-csrf-token": a.csrf,
          },
          body,
        },
      );
      return { status: response.status, data: await response.json() };
    }
    expect((await upload(await bytes(true))).status).toBe(400);
    expect((await upload(await bytes(), f.teacher)).status).toBe(403);
    const preview = await upload(await bytes());
    expect(preview.status, JSON.stringify(preview.data)).toBe(201);
    expect(preview.data.newCount).toBe(1);
    expect(JSON.stringify(preview.data)).not.toContain("+998901112235");
    const done = await f.director.send(
      "/security-studio/imports/confirm",
      "POST",
      { id: preview.data.id, version: 0, reason },
    );
    expect(done.status, JSON.stringify(done.data)).toBe(201);
    expect(done.data.done).toBe(true);
    expect(done.data.accepted).toBe(1);
    const replay = await f.director.send(
      "/security-studio/imports/confirm",
      "POST",
      { id: preview.data.id, version: 0, reason },
    );
    expect(replay.status, JSON.stringify(replay.data)).toBe(201);
    expect(
      await fixtures.securityInvite.count({
        where: { ownerId: f.users.director.id },
      }),
    ).toBe(0);
    const downloaded = await f.director.send(
      "/security-studio/imports/" + preview.data.id + "/file",
      "POST",
      { reason },
    );
    expect(downloaded.status, JSON.stringify(downloaded.data)).toBe(200);
    expect(downloaded.data.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("director approval center", () => {
  const queue = "/director-approvals";
  async function pendingSecurity() {
    return fixtures.securityChange.create({
      data: {
        schoolId: "school",
        ownerId: f.users.teacher.id,
        ownerVersion: f.users.teacher.securityVersion,
        kind: "LEGACY_EXPORT",
        targetId: "school",
        payload: {
          rows: 10,
          label: "Synthetic export",
          encrypted: "SYNTHETIC_PRIVATE_MARKER",
          password: "never-distribute-this",
        },
        reason,
        expiresAt: new Date(Date.now() + 3600000),
      },
    });
  }
  it("requires director authentication, rejects unknown IDs, CSRF and injected scope", async () => {
    const n = new Agent();
    n.csrf = (await n.send("/auth/csrf")).data.token;
    for (const who of [n, f.deputy, f.teacher, f.accountant]) {
      expect((await who.send(queue)).status).toBe(who === n ? 401 : 403);
      expect((await who.send(queue + "/kpi/" + randomUUID())).status).toBe(
        who === n ? 401 : 403,
      );
      expect(
        (await who.send(queue + "/" + randomUUID() + "/decide", "POST", {}))
          .status,
      ).toBe(who === n ? 401 : 403);
    }
    expect(
      (await f.director.send(queue + "?ownerId=" + f.users.teacher.id)).status,
    ).toBe(400);
    expect(
      (await f.director.send(queue + "/FINANCE/" + randomUUID())).status,
    ).toBe(404);
    expect((await f.director.send(queue + "/kpi/" + randomUUID())).status).toBe(
      404,
    );
    // A database enforces one School. Client scope overrides are still rejected.
    expect((await f.director.send(queue+"?schoolId=synthetic-other-school")).status).toBe(400);
    const row = await pendingSecurity();
    expect(
      (
        await f.director.send(
          queue + "/" + row.id + "/decide",
          "POST",
          {
            kind: "SECURITY",
            version: 0,
            action: "APPROVE",
            key: randomUUID(),
            reason,
          },
          { "x-csrf-token": "" },
        )
      ).status,
    ).toBe(403);
  });
  it("lists real pending requests with exact counters and filters without serializing payload secrets", async () => {
    const row = await pendingSecurity(),
      read = await f.director.send(queue);
    expect(read.status, JSON.stringify(read.data)).toBe(200);
    expect(read.data.items).toHaveLength(1);
    expect(read.data.counts).toMatchObject({ all: 1, other: 1 });
    expect(read.data.items[0]).toMatchObject({
      id: row.id,
      kind: "SECURITY",
      requester: f.users.teacher.name,
      canDecide: true,
    });
    for (const path of [queue, queue + "/SECURITY/" + row.id]) {
      const d = await f.director.send(path);
      expect(d.status).toBe(200);
      expect(JSON.stringify(d.data)).not.toContain("SYNTHETIC_PRIVATE_MARKER");
      expect(JSON.stringify(d.data)).not.toContain("never-distribute-this");
    }
    expect(
      (await f.director.send(queue + "?category=finance")).data.items,
    ).toEqual([]);
    expect(
      (await f.director.send(queue + "?requesterId=" + f.users.teacher.id)).data
        .total,
    ).toBe(1);
  });
  it("applies real two-person decisions, prevents a director approving twice and records immutable history", async () => {
    const row = await pendingSecurity(),
      body = {
        kind: "SECURITY",
        version: row.version,
        action: "APPROVE",
        key: randomUUID(),
        reason,
      };
    const decision = await f.director.send(
      queue + "/" + row.id + "/decide",
      "POST",
      body,
    );
    expect(decision.status, JSON.stringify(decision.data)).toBe(201);
    expect(decision.data.state).toBe("PENDING");
    const saved = await fixtures.securityChange.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(saved.firstApproverId).toBe(f.users.director.id);
    const read = await f.director.send(queue);
    expect(read.data.items[0].canDecide).toBe(false);
    expect(
      (
        await f.director.send(queue + "/" + row.id + "/decide", "POST", {
          ...body,
          version: saved.version,
        })
      ).status,
    ).toBe(403);
    expect(
      (await f.director.send(queue + "?history=true")).data.history.some(
        (x: any) => x.action === "SECURITY_CHANGE_FIRST_APPROVED",
      ),
    ).toBe(true);
  });
  it("requires a fresh request-bound authenticator confirmation for director decisions", async () => {
    const row = await pendingSecurity(),
      response = await fetch(base + "/api" + queue + "/" + row.id + "/decide", {
        method: "POST",
        headers: {
          origin: process.env.APP_ORIGIN!,
          cookie: [...f.director.cookies]
            .map(([k, v]) => k + "=" + v)
            .join("; "),
          "content-type": "application/json",
          "x-csrf-token": f.director.csrf,
        },
        body: JSON.stringify({
          kind: "SECURITY",
          version: 0,
          action: "REJECT",
          key: randomUUID(),
          reason,
        }),
      });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("SECURITY_STEP_UP_REQUIRED");
    expect(
      (
        await fixtures.securityChange.findUniqueOrThrow({
          where: { id: row.id },
        })
      ).state,
    ).toBe("PENDING");
    for (const action of ["CLOSED", "PUBLISH", "REOPEN"]) {
      const old = await fetch(
        base + "/api/kpi/studio/cycles/" + randomUUID() + "/stage",
        {
          method: "POST",
          headers: {
            origin: process.env.APP_ORIGIN!,
            cookie: [...f.director.cookies]
              .map(([k, v]) => k + "=" + v)
              .join("; "),
            "content-type": "application/json",
            "x-csrf-token": f.director.csrf,
          },
          body: JSON.stringify({ version: 0, action, reason }),
        },
      );
      expect(old.status).toBe(403);
      expect((await old.json()).code).toBe("SECURITY_STEP_UP_REQUIRED");
    }
  });
  it("approves and returns real expenses without spending money or leaking payroll rows", async () => {
    const attachment = await fixtures.financeAttachment.create({
      data: { schoolId: "school", authorId: f.users.accountant.id, encrypted: "synthetic fixture", name: "receipt.pdf", mime: "application/pdf", bytes: 32 },
    });
    const wallet = await fixtures.financeWallet.create({
        data: {
          schoolId: "school",
          name: "Synthetic bank",
          kind: "BANK",
          openingDate: new Date("2026-01-01"),
        },
      }),
      expense = await fixtures.financeExpense.create({
        data: {
          schoolId: "school",
          number: "SYN_CENTER_1",
          attachmentId: attachment.id,
          category: "Synthetic repairs",
          recipient: "Synthetic supplier",
          amount: "12000000",
          walletId: wallet.id,
          date: new Date("2026-01-01"),
          reason,
          authorId: f.users.accountant.id,
          status: "PENDING",
        },
      });
    await fixtures.securityPolicy.upsert({
      where: { schoolId: "school" },
      create: { schoolId: "school", emergency: true },
      update: { emergency: true },
    });
    const blocked = await f.director.send(queue);
    expect(blocked.status).toBe(200);
    expect(blocked.data.counts.finance).toBe(0);
    expect(JSON.stringify(blocked.data)).not.toContain("Synthetic repairs");
    expect(
      (await f.director.send(queue + "/EXPENSE/" + expense.id)).status,
    ).toBe(423);
    await fixtures.securityPolicy.update({
      where: { schoolId: "school" },
      data: { emergency: false },
    });
    const read = await f.director.send(queue + "?category=finance");
    expect(read.data.items.some((x: any) => x.id === expense.id)).toBe(true);
    const detail = await f.director.send(queue + "/EXPENSE/" + expense.id);
    expect(
      detail.data.facts.some((x: any) => x.value === "12000000.00 so‘m"),
    ).toBe(true);
    const body = {
        kind: "EXPENSE",
        version: 0,
        action: "APPROVE",
        key: randomUUID(),
        reason,
      },
      approved = await f.director.send(
        queue + "/" + expense.id + "/decide",
        "POST",
        body,
      );
    expect(approved.status, JSON.stringify(approved.data)).toBe(201);
    expect(approved.data).toEqual({ ok: true });
    expect(
      (
        await fixtures.financeExpense.findUniqueOrThrow({
          where: { id: expense.id },
        })
      ).status,
    ).toBe("APPROVED");
    expect(await fixtures.financeCashEntry.count()).toBe(0);
    expect([404, 409]).toContain(
      (
        await f.director.send(
          queue + "/" + expense.id + "/decide",
          "POST",
          body,
        )
      ).status,
    );
    const second = await fixtures.financeExpense.create({
      data: {
        schoolId: "school",
        number: "SYN_CENTER_2",
        attachmentId: attachment.id,
        category: "Synthetic repairs",
        recipient: "Synthetic supplier",
        amount: "6000000",
        walletId: wallet.id,
        date: new Date("2026-01-01"),
        reason,
        authorId: f.users.accountant.id,
        status: "PENDING",
      },
    });
    expect(
      (
        await f.director.send(queue + "/" + second.id + "/decide", "POST", {
          ...body,
          action: "REJECT",
          key: randomUUID(),
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await fixtures.financeExpense.findUniqueOrThrow({
          where: { id: second.id },
        })
      ).status,
    ).toBe("RETURNED");
    const history = await f.director.send(queue + "?history=true");
    expect(
      history.data.history.some(
        (x: any) => x.entityId === expense.id && x.state === "APPROVED",
      ),
    ).toBe(true);
    expect(
      history.data.history.some(
        (x: any) => x.entityId === second.id && x.state === "RETURNED",
      ),
    ).toBe(true);
    expect(JSON.stringify(history.data)).not.toContain("payload");
  });
  it("omits finance requests and their counters when the director finance read grant is hidden", async () => {
    const wallet = await fixtures.financeWallet.create({
        data: {
          schoolId: "school",
          name: "Synthetic bank",
          kind: "BANK",
          openingDate: new Date("2026-01-01"),
        },
      }),
      expense = await fixtures.financeExpense.create({
        data: {
          schoolId: "school",
          number: "SYN_HIDDEN",
          category: "PRIVATE_FINANCE_MARKER",
          recipient: "Synthetic supplier",
          amount: "12000000",
          walletId: wallet.id,
          date: new Date("2026-01-01"),
          reason,
          authorId: f.users.accountant.id,
          status: "PENDING",
        },
      });
    const roles = await f.director.send("/security-studio/roles"),
      role = roles.data.items.find((r: any) => r.key === "DIRECTOR"),
      grant = {
        ...require("../apps/api/dist/security-catalog")
          .baseline("DIRECTOR")
          .find((g: any) => g.module === "finance"),
        read: false,
        create: false,
        update: false,
        archive: false,
        approve: false,
        export: false,
        scope: "NONE",
      };
    await fixtures.securityGrant.upsert({
      where: { roleId_module: { roleId: role.id, module: "finance" } },
      create: { ...grant, roleId: role.id, schoolId: "school" },
      update: grant,
    });
    const read = await f.director.send(queue);
    expect(read.status).toBe(200);
    expect(read.data.counts.finance).toBe(0);
    expect(JSON.stringify(read.data)).not.toContain("PRIVATE_FINANCE_MARKER");
    expect(
      (await f.director.send(queue + "/EXPENSE/" + expense.id)).status,
    ).toBe(403);
  });
});

describe("director-issued employee additions", () => {
  const path = "/security-studio/delegations";
  const grant = (module: string, more: Record<string, unknown> = {}) => ({
    module,
    read: true,
    create: false,
    update: false,
    archive: false,
    approve: false,
    export: false,
    scope: "ALL",
    ...more,
  });
  async function preview(
    userIds: string[],
    g: any,
    extra: Record<string, unknown> = {},
  ) {
    const profiles = await fixtures.staffProfile.findMany({
      where: { userId: { in: userIds } },
      select: { id: true },
    });
    const r = await f.director.send(path + "/preview", "POST", {
      requestKey: randomUUID(),
      mode: "ADD",
      all: false,
      staffIds: profiles.map((p: any) => p.id),
      grants: Array.isArray(g) ? g : [g],
      ...extra,
    });
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    return r.data;
  }
  async function confirm(p: any) {
    const r = await f.director.send(path + "/" + p.id + "/confirm", "POST", {
      version: p.version,
      reason,
    });
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(r.data.status).toBe("APPLIED");
    return r.data;
  }
  async function legacyPending(preview: { id: string; version: number }) {
    const expiresAt = new Date(clock + 86400000);
    await fixtures.securityGrantBatch.update({
      where: { id: preview.id },
      data: { status: "PENDING", version: preview.version + 1, reason, expiresAt },
    });
    return fixtures.securityChange.create({
      data: {
        schoolId: "school",
        ownerId: f.users.director.id,
        ownerVersion: f.users.director.securityVersion,
        kind: "USER_GRANTS",
        targetId: preview.id,
        payload: { batchId: preview.id },
        reason,
        expiresAt,
      },
    });
  }
  async function matrix(selection: Record<string, unknown>) {
    const result = await f.director.send(path + "/matrix", "POST", selection);
    expect(result.status, JSON.stringify(result.data)).toBe(201);
    return result.data;
  }
  async function matrixPreview(
    selection: Record<string, unknown>,
    snapshot: string,
    changes: unknown[],
  ) {
    return f.director.send(path + "/matrix/preview", "POST", {
      ...selection,
      requestKey: randomUUID(),
      snapshot,
      changes,
    });
  }
  const rowOf = (m: any, module: string) =>
    m.rows.find((row: any) => row.module === module);
  it("denies an inherited module only for the selected employee and restores the original scope", async () => {
    const staff = await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.teacher.id },
    });
    const selection = { staffIds: [staff.id] };
    const selected = await matrix(selection);
    expect(rowOf(selected, "exams")).toMatchObject({
      actions: { read: true },
      scope: "ASSIGNED",
    });
    expect((await f.teacher.send("/exams/catalog")).status).toBe(200);
    const denied = await matrixPreview(selection, selected.snapshot, [
      { module: "exams", read: false },
    ]);
    expect(denied.status, JSON.stringify(denied.data)).toBe(201);
    expect((await confirm(denied.data)).status).toBe("APPLIED");
    expect((await f.teacher.send("/exams/catalog")).status).toBe(401);
    f.teacher = await agent(f.users.teacher);
    expect((await f.teacher.send("/exams/catalog")).status).toBe(403);
    expect((await f.teacher.send("/Exams/catalog/")).status).toBe(403);
    expect(
      (
        await f.teacher.send(
          "/exams/00000000-0000-4000-8000-000000000001/export",
          "POST",
          {},
        )
      ).status,
    ).toBe(403);
    expect((await f.deputy.send("/exams/catalog")).status).toBe(200);
    const mixed = await matrix({ staffIds: [staff.id, f.source.id] });
    expect(rowOf(mixed, "exams").actions.read).toBeNull();
    const restored = await matrixPreview(
      selection,
      (await matrix(selection)).snapshot,
      [{ module: "exams", read: true }],
    );
    expect(restored.status).toBe(201);
    await confirm(restored.data);
    f.teacher = await agent(f.users.teacher);
    expect(rowOf(await matrix(selection), "exams")).toMatchObject({
      actions: { read: true },
      scope: "ASSIGNED",
      canReset: false,
    });
    expect((await f.teacher.send("/exams/catalog")).status).toBe(200);
  });

  it("patches only edited bulk cells, including employees without accounts, and rejects stale or unauthorized selection", async () => {
    const staff = await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.teacher.id },
    });
    await confirm(
      await preview([f.users.teacher.id], grant("exams", { create: true })),
    );
    const roles = await f.director.send("/security-studio/roles");
    const teacherRole = roles.data.items.find(
      (row: any) => row.key === "TEACHER",
    );
    const selection = { all: true, roleId: teacherRole.id };
    const selected = await matrix(selection);
    expect(selected.count).toBe(2);
    expect(rowOf(selected, "exams").actions.create).toBeNull();
    expect(
      (await f.deputy.send(path + "/matrix", "POST", selection)).status,
    ).toBe(403);
    expect(
      (
        await f.director.send(path + "/matrix", "POST", selection, {
          "x-csrf-token": "",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.director.send(path + "/matrix", "POST", {
          staffIds: [randomUUID()],
        })
      ).status,
    ).toBe(409);
    await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
    try {
      await fixtures.school.create({ data: { id: "matrix-other-school" } });
      const foreign = await fixtures.staffProfile.create({
        data: {
          schoolId: "matrix-other-school",
          employeeNo: "SYN_FOREIGN",
          firstName: "Synthetic",
          lastName: "Foreign staff",
          kind: "TEACHER",
          staffType: "TEACHER",
          position: "Teacher",
          startDate: new Date("2020-01-01"),
        },
      });
      expect(
        (
          await f.director.send(path + "/matrix", "POST", {
            staffIds: [foreign.id],
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await matrixPreview({ staffIds: [foreign.id] }, selected.snapshot, [
            { module: "exams", update: true },
          ])
        ).status,
      ).toBe(409);
    } finally {
      await migration.query('DELETE FROM "StaffProfile" WHERE "schoolId"=$1', ["matrix-other-school"]);
      await migration.query('DELETE FROM "School" WHERE id=$1', ["matrix-other-school"]);
      await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK (id='school')`);
    }

    expect(
      (
        await matrixPreview(selection, selected.snapshot, [
          { module: "accounts", read: true },
        ])
      ).status,
    ).toBe(400);
    expect(
      (
        await matrixPreview(selection, selected.snapshot, [
          { module: "exams", read: null },
        ])
      ).status,
    ).toBe(400);
    const next = await matrixPreview(selection, selected.snapshot, [
      { module: "exams", update: false },
    ]);
    expect(next.status, JSON.stringify(next.data)).toBe(201);
    await confirm(next.data);
    const entries = await fixtures.securityEmployeeGrant.findMany({
      where: { module: "exams" },
    });
    expect(entries.find((v: any) => v.staffId === staff.id)).toMatchObject({
      create: true,
      deniedActions: ["update"],
    });
    expect(entries.find((v: any) => v.staffId === f.source.id)).toMatchObject({
      create: false,
      deniedActions: ["update"],
    });
    expect(
      (
        await matrixPreview(selection, selected.snapshot, [
          { module: "exams", update: true },
        ])
      ).status,
    ).toBe(409);
  });

  it("makes an explicit denial override a previously delegated database capability", async () => {
    const staff = await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.teacher.id },
    });
    await confirm(
      await preview([f.users.teacher.id], grant("finance", { create: true })),
    );
    const sql = () =>
      migration.query(
        "SELECT employee_capability($1::uuid, 'school','finance','create') AS allowed",
        [f.users.teacher.id],
      );
    expect((await sql()).rows[0].allowed).toBe(true);
    const selection = { staffIds: [staff.id] };
    const reduction = await matrixPreview(
      selection,
      (await matrix(selection)).snapshot,
      [{ module: "finance", create: false }],
    );
    expect(reduction.status).toBe(201);
    expect((await confirm(reduction.data)).status).toBe("APPLIED");
    expect((await sql()).rows[0].allowed).toBe(false);
    f.teacher = await agent(f.users.teacher);
    expect(
      (await f.teacher.send("/finance/desk/access")).data.access,
    ).toMatchObject({ mode: "MANAGER", create: false });
    expect(
      (await f.teacher.send("/finance/desk/expenses", "POST", {})).status,
    ).toBe(403);
  });

  it("keeps guardian identity and phone matching out of a delegated student directory after personal denial", async () => {
    const staff = await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.teacher.id },
    });
    const date = require("../apps/api/dist/student-rules").schoolToday();
    const start = new Date(date + "T00:00:00Z");
    const end = new Date(start.getTime() + 86400000 * 90);
    const year = await fixtures.academicYear.create({
      data: {
        schoolId: "school",
        name: "Synthetic contact year",
        status: "ACTIVE",
        startDate: start,
        endDate: end,
      },
    });
    const schoolClass = await fixtures.schoolClass.create({
      data: {
        schoolId: "school",
        academicYearId: year.id,
        grade: 6,
        label: "A",
        code: "SYN6A",
        shift: "MORNING",
        capacity: 20,
      },
    });
    const student = await fixtures.student.create({
      data: {
        schoolId: "school",
        firstName: "Synthetic pupil",
        lastName: "Test",
        status: "ACTIVE",
        birthDate: new Date("2014-01-01"),
      },
    });
    await fixtures.classEnrollment.create({
      data: {
        schoolId: "school",
        studentId: student.id,
        classId: schoolClass.id,
        startDate: start,
        endDate: end,
      },
    });
    const phone = "+998905552233";
    const guardian = await fixtures.guardian.create({
      data: {
        schoolId: "school",
        firstName: "Synthetic hidden parent",
        lastName: "Test",
        phone,
      },
    });
    await fixtures.studentGuardian.create({
      data: {
        schoolId: "school",
        studentId: student.id,
        guardianId: guardian.id,
        relationship: "FATHER",
        primaryContact: true,
        confirmedById: f.users.director.id,
      },
    });
    await confirm(await preview([f.users.teacher.id], grant("students")));
    f.teacher = await agent(f.users.teacher);
    const search = (q: string) =>
      f.teacher.send("/students/directory/search", "POST", { scope: "ALL", q });
    expect((await search(phone)).data.total).toBe(1);
    const selection = { staffIds: [staff.id] },
      reduced = await matrixPreview(
        selection,
        (await matrix(selection)).snapshot,
        [{ module: "parents", read: false }],
      );
    expect(reduced.status).toBe(201);
    await confirm(reduced.data);
    f.teacher = await agent(f.users.teacher);
    expect(
      (
        await f.teacher.send(
          "/students/directory/contacts?phone=" + encodeURIComponent(phone),
        )
      ).status,
    ).toBe(403);
    expect((await search(phone)).data.total).toBe(0);
    const roster = await search("Synthetic pupil");
    expect(roster.status).toBe(200);
    expect(roster.data.items.map((row: any) => row.guardians)).toEqual([[]]);
    expect(JSON.stringify(roster.data)).not.toContain(guardian.id);
  });

  it("blocks finance and report entry points and restores finance after director confirmation", async () => {
    const staff = await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.accountant.id },
    });
    const selection = { staffIds: [staff.id] };
    const deny = await matrixPreview(
      selection,
      (await matrix(selection)).snapshot,
      [{ module: "finance", read: false }],
    );
    expect(deny.status, JSON.stringify(deny.data)).toBe(201);
    await confirm(deny.data);
    f.accountant = await agent(f.users.accountant);
    for (const url of [
      "/finance/desk/access",
      "/finance/catalog",
      "/reports/studio/data?section=finance&tab=income",
    ])
      expect((await f.accountant.send(url)).status, url).toBe(403);
    const { bulletinAccess } = require("../apps/api/dist/bulletin-access");
    const background = await db.$transaction((tx:any)=>bulletinAccess(tx, {actor:f.users.accountant}, "create"));
    expect(background.finance).toBe(false);
    const undo = await matrixPreview(
      selection,
      (await matrix(selection)).snapshot,
      [{ module: "finance", reset: true }],
    );
    expect(undo.status, JSON.stringify(undo.data)).toBe(201);
    expect((await f.accountant.send("/finance/desk/access")).status).toBe(403);
    await confirm(undo.data);
    f.accountant = await agent(f.users.accountant);
    expect((await f.accountant.send("/finance/desk/access")).status).toBe(200);
  });

  it("preserves defaults and denies non-directors, forged targets, actions and CSRF", async () => {
    const own = await f.teacher.send("/security-studio/access");
    expect(
      own.data.access.grants.find((g: any) => g.module === "finance").read,
    ).toBe(false);
    expect(
      own.data.access.grants.find((g: any) => g.module === "grades").scope,
    ).toBe("ASSIGNED");
    for (const a of [f.teacher, f.deputy, f.accountant]) {
      expect((await a.send(path + "/recipients")).status).toBe(403);
      expect((await a.send(path + "/preview", "POST", {})).status).toBe(403);
    }
    const body = {
      requestKey: randomUUID(),
      mode: "ADD",
      all: false,
      staffIds: [
        (
          await fixtures.staffProfile.findUniqueOrThrow({
            where: { userId: f.users.teacher.id },
          })
        ).id,
      ],
      grants: [grant("exams")],
    };
    expect(
      (
        await f.director.send(path + "/preview", "POST", {
          ...body,
          ownerId: f.users.teacher.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await f.director.send(path + "/preview", "POST", {
          ...body,
          staffIds: [randomUUID()],
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await f.director.send(path + "/preview", "POST", {
          ...body,
          staffIds: [f.users.director.id],
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await f.director.send(path + "/preview", "POST", {
          ...body,
          grants: [grant("accounts", { approve: true })],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await f.director.send(path + "/preview", "POST", body, {
          "x-csrf-token": "",
        })
      ).status,
    ).toBe(403);
    expect(await fixtures.securityEmployeeGrant.count()).toBe(0);
  });
  it("adds an exam page to one accountant, rechecks sessions, and revokes only personal additions", async () => {
    expect((await f.accountant.send("/exams/catalog")).status).toBe(403);
    const p = await preview([f.users.accountant.id], grant("exams"));
    expect(p.count).toBe(1);
    expect((await confirm(p)).status).toBe("APPLIED");
    expect((await f.accountant.send("/exams/catalog")).status).toBe(401);
    f.accountant = await agent(f.users.accountant);
    const catalog = await f.accountant.send("/exams/catalog");
    expect(catalog.status, JSON.stringify(catalog.data)).toBe(200);
    expect(catalog.data.manage).toBe(true);
    const own = await f.accountant.send("/security-studio/access");
    expect(
      own.data.access.grants.find((g: any) => g.module === "exams"),
    ).toMatchObject({
      read: true,
      create: false,
      delegated: true,
      scope: "ALL",
    });
    expect((await f.accountant.send("/exams", "POST", {})).status).toBe(403);
    const revoked = await preview([f.users.accountant.id], grant("exams"), {
      mode: "REVOKE",
    });
    await confirm(revoked);
    f.accountant = await agent(f.users.accountant);
    expect((await f.accountant.send("/exams/catalog")).status).toBe(403);
    expect(
      (
        await f.accountant.send("/security-studio/access")
      ).data.access.grants.find((g: any) => g.module === "finance").read,
    ).toBe(true);
  });
  it("makes selected teachers finance readers immediately and denies writes and payroll", async () => {
    expect(
      (await f.teacher.send("/finance/desk/access")).data.access.mode,
    ).toBe("REQUESTOR");
    const p = await preview([f.users.teacher.id], grant("finance"));
    expect(await fixtures.securityEmployeeGrant.count()).toBe(0);
    await confirm(p);
    f.teacher = await agent(f.users.teacher);
    const info = await f.teacher.send("/finance/desk/access");
    expect(info.status, JSON.stringify(info.data)).toBe(200);
    expect(info.data.access).toMatchObject({
      mode: "MANAGER",
      write: false,
      payroll: false,
      approve: false,
    });
    const wallet = await fixtures.financeWallet.create({
      data: {
        schoolId: "school",
        name: "Synthetic delegated bank",
        kind: "BANK",
        openingDate: new Date("2026-01-01"),
      },
    });
    expect(
      (
        await f.teacher.send("/finance/desk/expenses", "POST", {
          key: randomUUID(),
          version: 0,
          category: "Synthetic repairs",
          recipient: "Synthetic supplier",
          amount: "10",
          walletId: wallet.id,
          date: require("../apps/api/dist/student-rules").schoolToday(),
          status: "DRAFT",
          reason,
        })
      ).status,
    ).toBe(403);
    const month = require("../apps/api/dist/student-rules")
      .schoolToday()
      .slice(0, 7);
    await fixtures.financePayroll.create({
      data: {
        schoolId: "school",
        month: new Date(month + "-01"),
        rows: [{ name: "PRIVATE_PAYROLL_MARKER", base: "12345.67" }],
        adviceIds: [],
        total: "12345.67",
        status: "PENDING",
        reason,
        authorId: f.users.accountant.id,
      },
    });
    const approvals = await f.teacher.send(
      "/finance/desk/list/approvals?month=" + month,
    );
    expect(approvals.status).toBe(200);
    expect(JSON.stringify(approvals.data)).not.toContain(
      "PRIVATE_PAYROLL_MARKER",
    );
    expect(approvals.data.items.some((x: any) => x.origin === "PAYROLL")).toBe(
      false,
    );
    expect(
      (
        await f.teacher.send(
          "/finance/desk/list/payroll?month=" +
            require("../apps/api/dist/student-rules").schoolToday().slice(0, 7),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await f.accountant.send("/security-studio/access")
      ).data.access.grants.find((g: any) => g.module === "finance").delegated,
    ).not.toBe(true);
  });
  it("applies only selected finance pages after director confirmation and suppresses mixed private data", async () => {
    const month = require("../apps/api/dist/student-rules").schoolToday().slice(0, 7);
    const date = new Date(month + "-01");
    const selection = { staffIds: [(await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.deputy.id },
    })).id] };
    const wallet = await fixtures.financeWallet.create({
      data: { schoolId: "school", name: "Synthetic wallet", kind: "BANK", openingDate: date },
    });
    const expense = await fixtures.financeExpense.create({
      data: { schoolId: "school", number: "SYN_SCOPED", category: "OTHER",
        recipient: "PRIVATE_EXPENSE_RECIPIENT", amount: "1000", walletId: wallet.id,
        date, reason, status: "PENDING", authorId: f.users.accountant.id },
    });
    const payroll = await fixtures.financePayroll.create({
      data: { schoolId: "school", month: date,
        rows: [{ name: "PRIVATE_PAYROLL_NAME", base: "12345.67" }], adviceIds: [],
        total: "12345.67", status: "PENDING", reason, authorId: f.users.accountant.id },
    });
    const service = await fixtures.financeService.create({
      data: { schoolId: "school", code: "SYN_SCOPED", name: "Synthetic service" },
    });
    const tariff = await fixtures.financeTariff.create({
      data: { schoolId: "school", serviceId: service.id, amount: "91422",
        startMonth: date, reason, createdById: f.users.director.id },
    });
    await fixtures.financeApproval.create({
      data: { schoolId: "school", kind: "TARIFF", targetId: tariff.id,
        payload: { amount: "91422" }, reason: "PRIVATE_APPROVAL_DETAIL", createdById: f.users.director.id },
    });
    const before = await matrix(selection);
    for (const invalid of [null, ["payroll.create"], ["invented.read"]]) {
      const result = await matrixPreview(selection, before.snapshot, [
        { module: "finance", read: true, financePermissions: invalid },
      ]);
      expect(result.status, JSON.stringify(result.data)).toBe(400);
    }
    const selected = ["overview.read", "accounts.read", "approvals.read"];
    const preview = await matrixPreview(selection, before.snapshot, [
      { module: "finance", read: true, financePermissions: selected },
    ]);
    expect(preview.status, JSON.stringify(preview.data)).toBe(201);
    await confirm(preview.data);
    expect((await f.deputy.send("/finance/desk/access")).status).toBe(401);
    f.deputy = await agent(f.users.deputy);
    expect(rowOf(await matrix(selection), "finance").financePermissions).toEqual(selected.slice().sort());
    for (const url of ["/finance/desk/overview?month=" + month, "/finance/desk/list/contracts?month=" + month]) {
      const result = await f.deputy.send(url);
      expect(result.status, JSON.stringify(result.data)).toBe(200);
    }
    for (const url of ["/finance/desk/list/payroll", "/finance/DESK/List/payroll/",
      "/finance/desk/list/payments", "/finance/desk/list/debt", "/finance/desk/list/discounts",
      "/finance/desk/overview?walletId=" + wallet.id,
      "/finance/desk/expenses/" + expense.id, "/finance/desk/export/overview",
      "/finance/imports/catalog", "/finance/imports/template?kind=RATES",
      "/reports/studio/data?section=finance&tab=income", "/dashboard/widgets?section=finance"]) {
      expect((await f.deputy.send(url + (url.includes("?") ? "&" : "?") + "month=" + month)).status, url).toBe(403);
    }
    const meta = await f.deputy.send("/finance/desk/access");
    expect(meta.status).toBe(200);
    expect(meta.data.wallets).toEqual([]);
    const catalog = await f.deputy.send("/finance/catalog");
    expect(catalog.status).toBe(200);
    expect(catalog.data.tariffs).toEqual([]);
    const approvals = await f.deputy.send("/finance/desk/list/approvals?month=" + month);
    expect(approvals.status, JSON.stringify(approvals.data)).toBe(200);
    expect(approvals.data.items).toEqual([]);
    expect(approvals.data.summary.count).toBe(0);
    const legacy = await f.deputy.send("/finance/approvals");
    expect(legacy.data.items).toEqual([]);
    const privateWrite = await f.deputy.send("/finance/desk/payroll/" + payroll.id + "/decision", "POST", {
      key: randomUUID(), action: "APPROVE", version: 0, reason,
    });
    expect(privateWrite.status).toBe(403);
    expect((await fixtures.financePayroll.findUniqueOrThrow({ where: { id: payroll.id } })).status).toBe("PENDING");
    const director = await f.director.send("/finance/desk/list/approvals?month=" + month);
    expect(JSON.stringify(director.data)).toContain("PRIVATE_PAYROLL_NAME");
    expect(JSON.stringify(director.data)).toContain("PRIVATE_EXPENSE_RECIPIENT");

    const grantPayroll = await matrixPreview(selection, (await matrix(selection)).snapshot, [
      { module: "finance", financePermissions: ["payroll.read"] },
    ]);
    expect(grantPayroll.status, JSON.stringify(grantPayroll.data)).toBe(201);
    await confirm(grantPayroll.data);
    f.deputy = await agent(f.users.deputy);
    const permitted = await f.deputy.send("/finance/desk/list/payroll?month=" + month);
    expect(permitted.status, JSON.stringify(permitted.data)).toBe(200);
    expect(JSON.stringify(permitted.data)).toContain("PRIVATE_PAYROLL_NAME");
    expect((await f.deputy.send("/finance/desk/overview?month=" + month)).status).toBe(403);
    expect((await f.accountant.send("/finance/desk/list/payroll?month=" + month)).status).toBe(200);

    const writeExpenses = await matrixPreview(selection, (await matrix(selection)).snapshot, [
      { module: "finance", create: true, financePermissions: ["expenses.read", "expenses.create"] },
    ]);
    expect(writeExpenses.status, JSON.stringify(writeExpenses.data)).toBe(201);
    await confirm(writeExpenses.data);
    f.deputy = await agent(f.users.deputy);
    const draft = {
      key: randomUUID(), version: 0, category: "OTHER", recipient: "Synthetic supplier",
      amount: "10", walletId: wallet.id, date: month + "-01", status: "DRAFT", reason,
    };
    const created = await f.deputy.send("/finance/desk/expenses", "POST", draft);
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    const denied = await f.deputy.send("/finance/desk/expenses", "POST", {
      ...draft, key: randomUUID(), id: created.data.id, amount: "20",
    });
    expect(denied.status).toBe(403);
    expect((await fixtures.financeExpense.findUniqueOrThrow({ where: { id: created.data.id } })).amount.toString()).toBe("10");
  });

  it("enforces individual operational pages after director approval on normal and direct routes", async () => {
    const staff = await fixtures.staffProfile.findUniqueOrThrow({ where: { userId: f.users.deputy.id } });
    const selection = { staffIds: [staff.id] };
    const snapshot = (await matrix(selection)).snapshot;
    for (const [module, pagePermissions] of [
      ["exams", ["reports.students.read"]],
      ["exams", ["exams.questions.update"]],
      ["accounts", []],
    ]) {
      const invalid = await matrixPreview(selection, snapshot, [{ module, pagePermissions }]);
      expect(invalid.status).toBe(400);
    }
    const pending = await matrixPreview(selection, snapshot, [
      { module: "exams", pagePermissions: ["exams.list.read"] },
      { module: "students", read: true, scope: "ALL", pagePermissions: ["students.list.read"] },
      { module: "reports", read: true, scope: "ALL", pagePermissions: ["reports.students.read"] },
    ]);
    expect(pending.status, JSON.stringify(pending.data)).toBe(201);
    await confirm(pending.data);
    const deputy = await agent(f.users.deputy);
    expect(rowOf(await matrix(selection), "exams").pagePermissions).toEqual(["exams.list.read"]);
    for (const url of ["/exam-studio/list?tab=ALL", "/students/directory?view=CURRENT", "/reports/studio/catalog?section=students"]) {
      const result = await deputy.send(url);
      expect(result.status, JSON.stringify(result.data)).toBe(200);
    }
    const graduated = await fixtures.student.create({data: {firstName: "Synthetic", lastName: "Archived pupil", status: "GRADUATED"}});
    for (const url of ["/exam-studio/list?tab=RESULTS", "/exam-studio/BANK/", "/students/directory?view=LEGACY", "/reports/studio/catalog?section=grades"]) {
      expect((await deputy.send(url)).status, url).toBe(403);
    }
    expect((await deputy.send("/students/" + graduated.id)).status).toBe(404);
    expect((await f.director.send("/exam-studio/list?tab=RESULTS")).status).toBe(200);
  });

  it("applies role page defaults and lets a personal reset recover them", async () => {
    const roles = (await f.director.send("/security-studio/roles")).data.items;
    const role = roles.find((row: any) => row.key === "DEPUTY");
    const current = role.grants.find((row: any) => row.module === "reports");
    const { module, read, create, update, archive, approve, export: canExport, scope } = current;
    const saved = await f.director.send("/security-studio/roles/" + role.id + "/grants", "POST", {
      version: role.version,
      reason,
      grants: [{ module, read, create, update, archive, approve, export: canExport, scope, pagePermissions: ["reports.students.read"] }],
    });
    expect(saved.status, JSON.stringify(saved.data)).toBe(201);
    const staff = await fixtures.staffProfile.findUniqueOrThrow({ where: { userId: f.users.deputy.id } });
    const selection = { staffIds: [staff.id] };
    const assigned = await matrix(selection);
    expect(rowOf(assigned, "reports").pagePermissions).toEqual(["reports.students.read"]);
    const personal = await matrixPreview(selection, assigned.snapshot,
      [{ module: "reports", pagePermissions: ["reports.attendance.read"] }]);
    expect(personal.status, JSON.stringify(personal.data)).toBe(201);
    await confirm(personal.data);
    const delegated = await agent(f.users.deputy);
    expect((await delegated.send("/reports/studio/catalog?section=students")).status).toBe(403);
    expect((await delegated.send("/reports/studio/catalog?section=attendance")).status).toBe(200);
    const restore = await matrixPreview(selection, (await matrix(selection)).snapshot,
      [{ module: "reports", reset: true }]);
    await confirm(restore.data);
    const restored = await agent(f.users.deputy);
    expect((await restored.send("/reports/studio/catalog?section=attendance")).status).toBe(403);
    expect((await restored.send("/reports/studio/catalog?section=students")).status).toBe(200);
  });

  it("keeps the director account, role, and security settings protected", async () => {
    const roles = (await f.director.send("/security-studio/roles")).data.items;
    const directorRole = roles.find((role: any) => role.key === "DIRECTOR");
    const field = await f.deputy.send("/security-studio/roles/" + directorRole.id + "/field", "POST", {
      version: directorRole.version, field: "salary", state: "HIDDEN", reason,
    });
    expect(field.status).toBe(403);
    const copy = await f.director.send("/security-studio/roles", "POST", {
      name: "Synthetic director copy", copyId: directorRole.id, mfa: true, readOnly: false, reason,
    });
    expect(copy.status).toBe(400);
    await expect(fixtures.user.update({ where: { id: f.users.director.id }, data: { active: false } })).rejects.toThrow();
    await expect(fixtures.user.delete({ where: { id: f.users.director.id } })).rejects.toThrow();
    await expect(fixtures.user.update({ where: { id: f.users.teacher.id }, data: { role: "DIRECTOR" } })).rejects.toThrow();
    expect((await f.director.send("/auth/me")).status).toBe(200);
  });

  it("reuses a deputy's login MFA only for permitted finance reads during that session", async () => {
    const staff = await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.deputy.id },
    });
    const selection = { staffIds: [staff.id] };
    const pending = await matrixPreview(selection, (await matrix(selection)).snapshot, [
      {
        module: "finance", read: true, export: true, scope: "FINANCE",
        financePermissions: ["overview.read", "overview.export"],
      },
    ]);
    expect(pending.status, JSON.stringify(pending.data)).toBe(201);
    await confirm(pending.data);

    clock += 31000;
    vi.setSystemTime(new Date(clock));
    const deputy = new Agent();
    deputy.csrf = (await deputy.send("/auth/csrf")).data.token;
    const login = await deputy.send("/auth/login", "POST", {
      login: f.users.deputy.login, password,
    });
    expect(login.data.next).toBe("verify");
    expect((await deputy.send("/finance/desk/access")).status).toBe(401);
    const verified = await deputy.send("/auth/mfa", "POST", {
      code: totp(secret).generate({ timestamp: clock }),
    });
    expect(verified.status, JSON.stringify(verified.data)).toBe(201);

    const ordinaryRead = (session: Agent, path: string) =>
      session.send(path, "GET", undefined, {}, false);
    const month = require("../apps/api/dist/student-rules").schoolToday().slice(0, 7);
    const overview = "/finance/desk/overview?month=" + month;
    for (const minutes of [0, 10, 10, 11]) {
      clock += minutes * 60000;
      vi.setSystemTime(new Date(clock));
      const result = await ordinaryRead(deputy, overview);
      expect(result.status, JSON.stringify(result.data)).toBe(200);
    }
    expect((await ordinaryRead(deputy, "/finance/desk/list/payroll?month=" + month)).status).toBe(403);
    const anotherSession = await agent(f.users.deputy);
    expect((await ordinaryRead(anotherSession, overview)).data.code).toBe("SECURITY_STEP_UP_REQUIRED");
    const file = await deputy.send(
      "/finance/desk/export/overview?month=" + month, "GET", undefined,
      { "x-security-reason": encodeURIComponent(reason) }, false,
    );
    expect(file.data.code).toBe("SECURITY_STEP_UP_REQUIRED");
    await fixtures.securityPolicy.upsert({
      where: { schoolId: "school" },
      create: { schoolId: "school", emergency: true },
      update: { emergency: true },
    });
    expect((await ordinaryRead(deputy, overview)).status).toBe(423);
  });

  it("supports finance creation and update through the real SQL guards after explicit approval", async () => {
    const p = await preview(
      [f.users.teacher.id],
      grant("finance", { create: true, update: true }),
    );
    await confirm(p);
    f.teacher = await agent(f.users.teacher);
    const wallet = await fixtures.financeWallet.create({
        data: {
          schoolId: "school",
          name: "Synthetic delegated bank",
          kind: "BANK",
          openingDate: new Date("2026-01-01"),
        },
      }),
      r = await f.teacher.send("/finance/desk/expenses", "POST", {
        key: randomUUID(),
        version: 0,
        category: "Synthetic repairs",
        recipient: "Synthetic supplier",
        amount: "10",
        walletId: wallet.id,
        date: require("../apps/api/dist/student-rules").schoolToday(),
        status: "DRAFT",
        reason,
      });
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(
      await fixtures.financeExpense.count({
        where: { authorId: f.users.teacher.id },
      }),
    ).toBe(1);
    expect(await fixtures.financeCashEntry.count()).toBe(0);
  });
  it("freezes selected/all recipients, preserves other people and future defaults, and makes confirmation idempotent", async () => {
    const roles = await f.director.send("/security-studio/roles"),
      teacher = roles.data.items.find((r: any) => r.key === "TEACHER"),
      p = await preview([], grant("reports"), {
        all: true,
        roleId: teacher.id,
      });
    expect(p.count).toBe(2);
    await confirm(p);
    const replay = await confirm(p);
    expect(replay.status).toBe("APPLIED");
    expect(await fixtures.securityEmployeeGrant.count()).toBe(2);
    expect(
      await fixtures.auditEvent.count({
        where: { entityId: p.id, action: "SECURITY_USER_GRANTS_APPLIED" },
      }),
    ).toBe(1);
    const teacherAccess = await f.director.send("/security-studio/roles");
    expect(
      teacherAccess.data.items
        .find((r: any) => r.key === "TEACHER")
        .grants.find((g: any) => g.module === "reports").scope,
    ).toBe("ASSIGNED");
    const selected = await preview(
      [f.users.teacher.id, f.users.accountant.id],
      grant("exams"),
    );
    expect(selected.count).toBe(2);
    await confirm(selected);
    expect(
      await fixtures.securityEmployeeGrant.count({
        where: { module: "exams", revokedAt: null },
      }),
    ).toBe(2);
  });
  it("rejects stale previews and rolls permission writes back if the required audit fails", async () => {
    const stale = await preview([f.users.teacher.id], grant("exams"));
    await fixtures.staffProfile.update({
      where: { userId: f.users.teacher.id },
      data: {
        employmentStatus: "LEFT",
        active: false,
        endDate: new Date(clock),
      },
    });
    expect(
      (
        await f.director.send(path + "/" + stale.id + "/confirm", "POST", {
          version: stale.version,
          reason,
        })
      ).status,
    ).toBe(409);
    expect(await fixtures.securityEmployeeGrant.count()).toBe(0);
    await fixtures.staffProfile.update({
      where: { userId: f.users.teacher.id },
      data: { employmentStatus: "ACTIVE", active: true, endDate: null },
    });
    const p = await preview([f.users.teacher.id], grant("exams"));
    await migration.query(
      `CREATE FUNCTION synthetic_employee_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='SECURITY_USER_GRANTS_APPLIED' THEN RAISE EXCEPTION 'Synthetic audit failure';END IF;RETURN NEW;END $$;CREATE TRIGGER synthetic_employee_audit_failure BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION synthetic_employee_audit_failure()`,
    );
    try {
      expect(
        (
          await f.director.send(path + "/" + p.id + "/confirm", "POST", {
            version: p.version,
            reason,
          })
        ).status,
      ).toBe(500);
      expect(await fixtures.securityEmployeeGrant.count()).toBe(0);
      expect(
        (
          await fixtures.securityGrantBatch.findUniqueOrThrow({
            where: { id: p.id },
          })
        ).status,
      ).toBe("PREVIEW");
    } finally {
      await migration.query(
        'DROP TRIGGER synthetic_employee_audit_failure ON "AuditEvent";DROP FUNCTION synthetic_employee_audit_failure()',
      );
    }
  });
  it("lets a director expand the teacher role and applies its configured default to future teachers", async () => {
    const roles = await f.director.send("/security-studio/roles"),
      role = roles.data.items.find((x: any) => x.key === "TEACHER"),
      rows = role.grants.map((g: any) => ({
        module: g.module,
        read: g.module === "finance" ? true : g.read,
        create: g.create,
        update: g.update,
        archive: g.archive,
        approve: g.approve,
        export: g.export,
        scope: g.module === "finance" ? "ALL" : g.scope,
        ...(g.module === "finance" ? { financePermissions: ["accounts.read"] } : {}),
      }));
    const changed = await f.director.send(
      "/security-studio/roles/" + role.id + "/grants",
      "POST",
      { version: role.version, grants: rows, reason },
    );
    expect(changed.status, JSON.stringify(changed.data)).toBe(201);
    expect(changed.data.state).toBe("PENDING");
    const reviewed = await f.deputy.send(
      "/security-studio/changes/" + changed.data.id + "/decision",
      "POST",
      { version: 0, action: "APPROVE", reason },
    );
    expect(reviewed.status, JSON.stringify(reviewed.data)).toBe(201);
    const newUser = await fixtures.user.create({
      data: {
        schoolId: "school",
        login: "synthetic_future_teacher",
        name: "Synthetic future teacher",
        role: "TEACHER",
        passwordHash: hash,
        totpEncrypted: encrypt(secret),
      },
    });
    await fixtures.staffProfile.create({
      data: {
        schoolId: "school",
        userId: newUser.id,
        employeeNo: "SEC_FUTURE",
        position: "Synthetic teacher",
        firstName: "Synthetic future",
        lastName: "Teacher",
        kind: "TEACHER",
        staffType: "TEACHER",
        startDate: new Date("2020-01-01"),
      },
    });
    const fresh = await agent(newUser),
      access = await fresh.send("/security-studio/access");
    expect(
      access.data.access.grants.find((g: any) => g.module === "finance"),
    ).toMatchObject({ read: true, scope: "ALL", delegated: true, financePermissions: ["accounts.read"] });
    expect((await fresh.send("/finance/desk/access")).data.access.mode).toBe(
      "MANAGER",
    );
    const month = require("../apps/api/dist/student-rules").schoolToday().slice(0, 7);
    expect((await fresh.send("/finance/desk/list/contracts?month=" + month)).status).toBe(200);
    expect((await fresh.send("/finance/desk/list/payroll")).status).toBe(403);
    expect(await fixtures.securityEmployeeGrant.count()).toBe(0);
  });
  it("opens operational school views through explicit additions while preserving the employee role", async () => {
    const year = await fixtures.academicYear.create({
      data: {
        schoolId: "school",
        name: "Synthetic 2026–2027",
        status: "ACTIVE",
        startDate: new Date("2026-09-01"),
        endDate: new Date("2027-08-31"),
      },
    });
    const term = await fixtures.term.create({
      data: {
        schoolId: "school",
        academicYearId: year.id,
        name: "Synthetic quarter",
        order: 1,
        status: "OPEN",
        startDate: new Date("2026-09-01"),
        endDate: new Date("2027-01-01"),
      },
    });
    const grants = [
      "students",
      "parents",
      "staff",
      "grades",
      "attendance",
      "reports",
      "points",
      "bulletin",
    ].map((m) => grant(m));
    await confirm(await preview([f.users.teacher.id], grants));
    f.teacher = await agent(f.users.teacher);
    for (const [url, method, body] of [
      ["/students/directory/search", "POST", { page: 1, scope: "ALL" }],
      ["/parents/meta", "GET"],
      ["/staff/hub", "GET"],
      ["/journal-workspace/classes?termId=" + term.id, "GET"],
      ["/attendance/meta", "POST", {}],
      ["/reports/studio/catalog?section=grades", "GET"],
      ["/bulletin/catalog", "GET"],
    ] as any[]) {
      const read = await f.teacher.send(url, method, body);
      expect(read.status, url + " " + JSON.stringify(read.data)).toBe(
        url === "/attendance/meta" ? 201 : 200,
      );
    }
    const own = (
      await f.teacher.send("/security-studio/access")
    ).data.access.grants.find((g: any) => g.module === "grades");
    expect(own.update).toBe(true);
    expect(own.delegatedActions).toEqual(["read"]);
    expect(
      (
        await fixtures.user.findUniqueOrThrow({
          where: { id: f.users.teacher.id },
        })
      ).role,
    ).toBe("TEACHER");
  });
  it("permits delegated exam creation and denies an ungranted approval and role escalation through HR", async () => {
    const p = await preview(
      [f.users.accountant.id],
      [
        grant("exams", { create: true }),
        grant("staff", { create: true, update: true }),
      ],
    );
    await confirm(p);
    f.accountant = await agent(f.users.accountant);
    const subject = await fixtures.subject.create({
        data: {
          schoolId: "school",
          code: "SYN_DELEGATE",
          name: "Synthetic delegated subject",
        },
      }),
      body = {
        subjectId: subject.id,
        grade: 8,
        topic: "Synthetic topic",
        difficulty: "MEDIUM",
        kind: "CHOICE",
        text: "Synthetic delegated question?",
        options: ["Alpha", "Beta"],
        answer: 0,
        maxPoints: 2,
        status: "DRAFT",
        reason,
      };
    const question = await f.accountant.send("/exams/questions", "POST", body);
    expect(question.status, JSON.stringify(question.data)).toBe(201);
    expect(
      (
        await f.accountant.send("/exams/questions", "POST", {
          ...body,
          status: "APPROVED",
        })
      ).status,
    ).toBe(403);
    const staff = await f.accountant.send("/staff/managed", "POST", {
      firstName: "Synthetic new",
      lastName: "Teacher",
      middleName: "",
      middleNameMissing: true,
      phone: "+998901112239",
      staffType: "TEACHER",
      startDate: "2026-11-01",
      subjectIds: [],
      employmentStatus: "ACTIVE",
    });
    expect(staff.status, JSON.stringify(staff.data)).toBe(201);
    const self = await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.accountant.id },
    });
    expect(
      (await f.accountant.send("/staff/hub/" + self.id + "/access")).status,
    ).toBe(403);
    expect((await f.accountant.send("/staff/office/accounts")).status).toBe(
      403,
    );
    const doc = await fixtures.staffPrivateDocument.create({
      data: {
        schoolId: "school",
        staffId: self.id,
        title: "Synthetic private document",
        mime: "application/pdf",
        encrypted: encrypt(
          Buffer.from("PRIVATE_DOCUMENT_MARKER").toString("base64"),
        ),
      },
    });
    expect(
      (
        await f.accountant.send(
          "/staff/hub/" + self.id + "/documents/" + doc.id,
        )
      ).status,
    ).toBe(403);
    const escalated = await f.accountant.send(
      "/staff/" + self.id + "/managed",
      "PATCH",
      {
        firstName: self.firstName,
        lastName: self.lastName,
        middleName: "",
        middleNameMissing: true,
        phone: self.phone,
        staffType: "OIBDO",
        startDate: "2020-01-01",
        subjectIds: [],
        employmentStatus: "ACTIVE",
        version: self.version,
      },
    );
    expect(escalated.status, JSON.stringify(escalated.data)).toBe(403);
    expect(
      (
        await fixtures.staffProfile.findUniqueOrThrow({
          where: { id: self.id },
        })
      ).staffType,
    ).toBe("ACCOUNTANT");
  });

  it("saves additions before account creation and activates them on the linked staff identity", async () => {
    const recipients = await f.director.send(path + "/recipients");
    expect(
      recipients.data.items.find((x: any) => x.id === f.source.id).hasAccount,
    ).toBe(false);
    const p = await f.director.send(path + "/preview", "POST", {
      requestKey: randomUUID(),
      mode: "ADD",
      all: false,
      staffIds: [f.source.id],
      grants: [grant("finance")],
    });
    expect(p.status).toBe(201);
    await confirm(p.data);
    const user = await fixtures.user.create({
      data: {
        schoolId: "school",
        login: "synthetic_linked_later",
        name: "Synthetic later teacher",
        role: "TEACHER",
        passwordHash: hash,
        totpEncrypted: encrypt(secret),
      },
    });
    await fixtures.staffProfile.update({
      where: { id: f.source.id },
      data: { userId: user.id },
    });
    const linked = await agent(user),
      own = await linked.send("/security-studio/access");
    expect(
      own.data.access.grants.find((g: any) => g.module === "finance"),
    ).toMatchObject({ read: true, delegated: true });
    expect(own.data.access.mfa).toBe(true);
    expect((await linked.send("/finance/desk/access")).data.access.mode).toBe(
      "MANAGER",
    );
  });
  it("applies selected deputy finance, export and staff rights after one director proof", async () => {
    const staff = await fixtures.staffProfile.findUniqueOrThrow({
      where: { userId: f.users.deputy.id },
    });
    const selection = { staffIds: [staff.id] };
    const p = await matrixPreview(selection, (await matrix(selection)).snapshot, [
      { module: "finance", read: true, export: true, scope: "FINANCE" },
      { module: "staff", read: true, scope: "ALL" },
    ]);
    expect(p.status, JSON.stringify(p.data)).toBe(201);
    const url = path + "/" + p.data.id + "/confirm";
    const body = { version: p.data.version, reason };
    const anonymous = new Agent();
    anonymous.csrf = (await anonymous.send("/auth/csrf")).data.token;
    expect((await anonymous.send(url, "POST", body)).status).toBe(401);
    expect((await f.deputy.send(url, "POST", body)).status).toBe(403);
    expect((await f.director.send(url, "POST", body, { "x-csrf-token": "invalid" })).status).toBe(403);
    for (const route of [url, url.replace(/confirm$/, "CONFIRM")]) {
      const unproved = await f.director.send(route, "POST", body, {}, false);
      expect(unproved.data.code, JSON.stringify(unproved.data)).toBe("SECURITY_STEP_UP_REQUIRED");
    }
    expect(await fixtures.securityEmployeeGrant.count()).toBe(0);
    await confirm(p.data);
    expect(await fixtures.securityChange.count({ where: { kind: "USER_GRANTS" } })).toBe(0);
    expect(await fixtures.securityEmployeeGrant.count()).toBe(2);
    expect((await f.deputy.send("/security-studio/access")).status).toBe(401);
    const granted = await matrix(selection);
    expect(rowOf(granted, "finance")).toMatchObject({
      actions: { read: true, export: true },
      scope: "FINANCE",
    });
    expect(rowOf(granted, "staff").actions.read).toBe(true);
    const active = await agent(f.users.deputy);
    const rights = (await active.send("/security-studio/access")).data.access.grants;
    expect(rights.find((g: any) => g.module === "finance")).toMatchObject({ read: true, export: true, delegated: true });
    expect(rights.find((g: any) => g.module === "staff")).toMatchObject({ read: true, delegated: true });
    expect((await f.teacher.send("/security-studio/access")).status).toBe(200);
    expect(await fixtures.auditEvent.count({
      where: { entityId: p.data.id, actorId: f.users.director.id, action: "SECURITY_USER_GRANTS_APPLIED", reason },
    })).toBe(1);
  });

  it("lets the original director finish a legacy pending employee request with fresh proof", async () => {
    const p = await preview([f.users.teacher.id], grant("finance"));
    const pending = await legacyPending(p);
    const detail = "/security-studio/changes/" + pending.id;
    const url = detail + "/decision";
    const body = { version: pending.version, action: "APPROVE", reason };
    const queue = await f.deputy.send(path + "/review");
    expect(queue.status).toBe(200);
    expect(queue.data.items.some((x: any) => x.id === pending.id)).toBe(false);
    expect((await f.deputy.send(detail)).status).toBe(404);
    expect((await f.deputy.send(url, "POST", body)).status).toBe(403);
    expect((await f.teacher.send(url, "POST", body)).status).toBe(403);
    const deputySession = await fixtures.session.findUniqueOrThrow({
      where: { tokenHash: digest(f.deputy.cookies.get("maktab_session")) },
    });
    const allowed = await db.$transaction(async (tx: any) => {
      await tx.$queryRaw`SELECT set_config('app.security_school','school',true),set_config('app.security_actor',${f.users.deputy.id},true),set_config('app.security_session',${deputySession.id},true)`;
      return tx.$queryRaw`SELECT employee_grant_writer('school',${p.id}::uuid) AS allowed`;
    });
    expect(allowed[0].allowed).toBe(false);
    const director = await agent(f.users.director);
    expect((await director.send(detail)).status).toBe(200);
    expect((await director.send(url, "POST", body, {}, false)).data.code).toBe("SECURITY_STEP_UP_REQUIRED");
    expect(await fixtures.securityEmployeeGrant.count()).toBe(0);
    const decided = await director.send(url, "POST", body);
    expect(decided.status, JSON.stringify(decided.data)).toBe(201);
    expect(decided.data.state).toBe("APPROVED");
    expect(await fixtures.securityEmployeeGrant.count()).toBe(1);
    expect((await director.send(url, "POST", body)).status).toBe(409);
  });
  it("redacts private contacts in real delegated staff CSV exports", async () => {
    await confirm(
      await preview([f.users.teacher.id], grant("staff", { export: true })),
    );
    f.teacher = await agent(f.users.teacher);
    const file = await f.teacher.send(
      "/staff/directory/export",
      "POST",
      { format: "CSV", scope: "ALL", includeContact: true },
      { "x-security-reason": reason },
    );
    expect(file.status, JSON.stringify(file.data)).toBe(201);
    expect(Buffer.isBuffer(file.data)).toBe(true);
    const csv = file.data.toString("utf8");
    expect(csv).toContain("Synthetic");
    expect(csv).not.toContain("998901112233");
    expect(csv).not.toContain("998901112236");
  });

  it("honors current hidden salary fields after a finance addition to an accountant", async () => {
    const roles = await f.director.send("/security-studio/roles"),
      role = roles.data.items.find((x: any) => x.key === "ACCOUNTANT");
    await fixtures.securityGrant.upsert({
      where: { roleId_module: { roleId: role.id, module: "finance" } },
      create: {
        schoolId: "school",
        roleId: role.id,
        module: "finance",
        read: true,
        create: true,
        update: true,
        export: true,
        scope: "ALL",
        fields: { salary: "HIDDEN" },
      },
      update: { fields: { salary: "HIDDEN" } },
    });
    await confirm(await preview([f.users.accountant.id], grant("finance")));
    f.accountant = await agent(f.users.accountant);
    const meta = await f.accountant.send("/finance/desk/access");
    expect(meta.data.access.payroll).toBe(false);
    expect(
      (
        await f.accountant.send(
          "/finance/desk/list/payroll?month=" +
            require("../apps/api/dist/student-rules").schoolToday().slice(0, 7),
        )
      ).status,
    ).toBe(403);
  });
  it("keeps rejected legacy employee additions unapplied and refuses a stale confirmation replay", async () => {
    const p = await preview([f.users.teacher.id], grant("finance"));
    const pending = await legacyPending(p);
    const decision = await f.director.send("/security-studio/changes/" + pending.id + "/decision", "POST", {
      version: pending.version,
      action: "REJECT",
      reason,
    });
    expect(decision.status, JSON.stringify(decision.data)).toBe(201);
    expect(decision.data.state).toBe("REJECTED");
    expect(await fixtures.securityEmployeeGrant.count()).toBe(0);
    expect((await f.director.send(path + "/" + p.id + "/confirm", "POST", { version: p.version, reason })).status).toBe(409);
  });

});
