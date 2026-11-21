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
  it("restricts a technical administrator to security and routes invitations for Director approval", async () => {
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
    const a = await agent(
      await fixtures.user.findUnique({ where: { id: u.id } }),
    );
    expect((await a.send("/security-studio/users")).status).toBe(200);
    for (const path of [
      "/finance/overview",
      "/journal/catalog",
      "/students/directory",
    ])
      expect((await a.send(path)).status).toBe(403);
    expect((await a.send('/security-studio/invites','POST',{type:'STAFF',profileId:f.source.id,reason})).status).toBe(410);
    expect((await a.send('/staff-logins/preview','POST',{ids:[f.source.id]})).status).toBe(403);
    const pupil=await fixtures.student.create({data:{firstName:'Synthetic',lastName:'Student approval',status:'ACTIVE'}});
    const proposal = await a.send("/security-studio/invites", "POST", {
      type: "STUDENT",
      profileId: pupil.id,
      reason,
    });
    expect(proposal.status, JSON.stringify(proposal.data)).toBe(201);
    expect(proposal.data.url).toBeUndefined();
    expect(await fixtures.securityInvite.count()).toBe(0);
    const accepted = await f.director.send(
      "/security-studio/changes/" + proposal.data.id + "/decision",
      "POST",
      { version: 0, action: "APPROVE", reason },
    );
    expect(accepted.status, JSON.stringify(accepted.data)).toBe(201);
    expect(accepted.data.invite.url).toContain("/invite#");
    expect(await fixtures.securityInvite.count()).toBe(1);
    const profile = await a.send(
      "/security-studio/users/" + f.users.teacher.id,
    );
    expect(profile.data.canManageState).toBe(false);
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
        category: "Synthetic repairs",
        recipient: "Synthetic supplier",
        amount: "1000",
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
