import {domainFixtureFetch} from './fixtures/studio-domain';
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
// Legacy credentials are test arrangements for existing-record compatibility.
// Public issuance/package endpoints remain closed and are tested separately.
async function legacyContext(){const actor=f.users.DIRECTOR,session=await fixtures.session.findUnique({where:{tokenHash:digest(f.a.cookies.get('maktab_session'))}});return {actor,sessionId:session.id}}
async function issue(ids:string[],extra:any={}){const {StaffIssue}=require('../apps/api/dist/staff-hub-dto');return app.get(require('../apps/api/dist/staff-hub').StaffHubService).issue(await legacyContext(),Object.assign(new StaffIssue(),{scope:'SELECTED',ids,loginMode:'CODE',requestKey:randomUUID(),reason,...extra}))}
async function packageOf(ids:string[],extra:any={}){const p=await issue(ids,extra);return app.get(require('../apps/api/dist/staff-hub').StaffHubService).getPackage(await legacyContext(),p.id)}

describe("staff hub scoped accounts, profiles and private exports", () => {
  it('requires a director and CSRF for profile flows and closes retired issuance',async()=>{const p=await profile(),a=new Agent();await a.prepare();expect((await a.send(hub+'/'+p.id)).status).toBe(401);for(const who of[f.ASSISTANT,f.TEACHER,f.ACCOUNTANT,f.STUDENT])expect((await who.send(hub+'/'+p.id)).status).toBe(403);expect((await f.a.send(hub+'/accounts','POST',{}, {'x-csrf-token':'bad'})).status).toBe(403);expect((await f.a.send(hub+'/accounts','POST',{})).status).toBe(410);expect((await f.a.send(hub+'/'+p.id,'POST',{version:0,cabinetRole:'ACCOUNTANT'})).status).toBe(400)});
  it('retires bulk temporary-password issuance without creating an account',async()=>{const p=await profile();expect((await f.a.send(hub+'/accounts','POST',{scope:'SELECTED',ids:[p.id],loginMode:'NAME',requestKey:randomUUID(),reason})).status).toBe(410);expect((await fixtures.staffProfile.findUnique({where:{id:p.id}})).userId).toBeNull()});
  it('blocks the legacy role route from elevating a staff account into finance',async()=>{const p=f.teacher,u=await fixtures.user.findUnique({where:{id:f.users.TEACHER.id}});expect((await f.a.send(hub+'/'+p.id+'/role','POST',{version:0,cabinetRole:'ACCOUNTANT',reason,currentPassword:password,code:totp(secret).generate()})).status).toBe(410);expect((await fixtures.user.findUnique({where:{id:u.id}})).role).toBe(u.role);expect(await fixtures.financePermission.count({where:{userId:u.id}})).toBe(0)});
  it('does not reveal a legacy credential package even to its former owner',async()=>{const p=await profile(),pkg=await packageOf([p.id]);for(const path of ['/packages','/packages/'+pkg.id]){const r=await f.a.send(hub+path);expect(r.status).toBe(410);expect(JSON.stringify(r.data)).not.toContain(pkg.cards[0].password)}});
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
  it('closes plaintext credential file downloads in every format',async()=>{const p=await profile(),pkg=await packageOf([p.id]);for(const format of ['excel','pdf']){const r=await f.a.send(hub+'/packages/'+pkg.id+'/'+format);expect(r.status).toBe(410);expect(r.headers.get('content-type')).toContain('json')}expect(await fixtures.auditEvent.count({where:{action:'STAFF_PACKAGE_DOWNLOADED'}})).toBe(0)});
  it("restores a one-time temporary password, revokes old sessions and forces a personal password", async () => {
    const body = {
      version: 0,
      reason,
      currentPassword: password,
      code: totp(secret).generate(),
      requestKey: randomUUID(),
    };
    const issued = await ok(f.a, hub + "/" + f.teacher.id + "/reset", body);
    expect(issued.password).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(issued.login).toBe(f.users.TEACHER.login);
    expect(issued).not.toHaveProperty("url");
    const u = await fixtures.user.findUnique({
      where: { id: f.users.TEACHER.id },
    });
    expect(await argon2.verify(u.passwordHash, issued.password)).toBe(true);
    expect(await argon2.verify(u.passwordHash, password)).toBe(false);
    expect(u.mustChangePassword).toBe(true);
    expect(u.securityVersion).toBe(1);
    expect(await fixtures.session.count({ where: { userId: u.id } })).toBe(0);
    expect((await f.TEACHER.send("/auth/me")).status).toBe(401);
    expect(
      (await f.a.send(hub + "/" + f.teacher.id + "/reset", "POST", body))
        .status,
    ).toBe(409);
    const stored = await fixtures.staffCredentialPackage.findUnique({
      where: { id: issued.id },
    });
    expect(stored.kind).toBe("CREDENTIALS");
    expect(stored.encrypted).not.toContain(issued.password);
    expect(
      new Date(issued.expiresAt).getTime() - Date.now(),
    ).toBeLessThanOrEqual(600000);
    expect(
      JSON.stringify(await fixtures.auditEvent.findMany(), (_k, v) =>
        typeof v === "bigint" ? v.toString() : v,
      ),
    ).not.toContain(issued.password);
    const fresh = new Agent();
    await fresh.prepare();
    expect(
      (await fresh.send("/auth/login", "POST", { login: u.login, password }))
        .status,
    ).toBe(401);
    const login = await ok(fresh, "/auth/login", {
      login: u.login,
      password: issued.password,
    });
    expect(login.next).toBe("password-change");
    expect((await fresh.send(hub)).status).toBe(403);
    const personal = "Synthetic-personal-password-2026!";
    await ok(fresh, "/auth/password", {
      currentPassword: issued.password,
      password: personal,
    });
    expect(
      (await fixtures.user.findUnique({ where: { id: u.id } }))
        .mustChangePassword,
    ).toBe(false);
    expect(
      (
        await fresh.send("/auth/login", "POST", {
          login: u.login,
          password: issued.password,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await fresh.send("/auth/login", "POST", {
          login: u.login,
          password: personal,
        })
      ).status,
    ).toBe(201);
    expect(
      (await f.a.send(hub + "/password-resets/" + issued.id + "/pdf")).status,
    ).toBe(410);
  });
  it("requires Director, CSRF, a current password, TOTP and exact request fields for staff reset", async () => {
    const path = hub + "/" + f.teacher.id + "/reset";
    const body = {
      version: 0,
      reason,
      currentPassword: password,
      code: totp(secret).generate(),
      requestKey: randomUUID(),
    };
    const anonymous = new Agent();
    await anonymous.prepare();
    expect((await anonymous.send(path, "POST", body)).status).toBe(401);
    for (const who of [
      f.ASSISTANT,
      f.ACCOUNTANT,
      f.TEACHER,
      f.PARENT,
      f.STUDENT,
    ])
      expect((await who.send(path, "POST", body)).status).toBe(403);
    expect(
      (await f.a.send(path, "POST", body, { "x-csrf-token": "bad" })).status,
    ).toBe(403);
    expect(
      (await f.a.send(path, "POST", { ...body, role: "DIRECTOR" })).status,
    ).toBe(400);
    expect(
      (
        await f.a.send(path, "POST", {
          ...body,
          currentPassword: "wrong-password",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.a.send(path, "POST", {
          ...body,
          code: body.code === "000000" ? "111111" : "000000",
        })
      ).status,
    ).toBe(403);
    expect(
      (await fixtures.user.findUnique({ where: { id: f.users.TEACHER.id } }))
        .passwordHash,
    ).toBe(hash);
    expect(await fixtures.staffCredentialPackage.count()).toBe(0);
  });
  it("preserves the employee authenticator and rejects replayed director codes", async () => {
    await fixtures.user.update({
      where: { id: f.users.TEACHER.id },
      data: { totpEncrypted: encrypt(secret) },
    });
    const before = await fixtures.user.findUnique({
      where: { id: f.users.TEACHER.id },
    });
    const body = {
      version: 0,
      reason,
      currentPassword: password,
      code: totp(secret).generate(),
      requestKey: randomUUID(),
    };
    await ok(f.a, hub + "/" + f.teacher.id + "/reset", body);
    expect(
      (await fixtures.user.findUnique({ where: { id: before.id } }))
        .totpEncrypted,
    ).toBe(before.totpEncrypted);
    const another = await fixtures.staffProfile.findFirst({
      where: { userId: f.users.ASSISTANT.id },
    });
    expect(
      (
        await f.a.send(hub + "/" + another.id + "/reset", "POST", {
          ...body,
          requestKey: randomUUID(),
        })
      ).status,
    ).toBe(403);
    const fresh = new Agent();
    await fresh.prepare();
    const row = await fixtures.staffCredentialPackage.findFirst();
    const { decrypt } = require("../apps/api/dist/crypto");
    const temporary = JSON.parse(decrypt(row.encrypted)).cards[0].password;
    expect(
      (
        await ok(fresh, "/auth/login", {
          login: before.login,
          password: temporary,
        })
      ).next,
    ).toBe("verify");
    await ok(fresh, "/auth/mfa", { code: totp(secret).generate() });
    const me = await ok(fresh, "/auth/me");
    expect(me.passwordMfaRequired).toBe(true);
    expect(me).not.toHaveProperty("totpEncrypted");
    expect(
      (
        await fresh.send("/auth/password", "POST", {
          password: "Synthetic-next-personal-password!",
        })
      ).status,
    ).toBe(403);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.now() + 31000));
    await ok(fresh, "/auth/password", {
      password: "Synthetic-next-personal-password!",
      code: totp(secret).generate(),
    });
    expect(
      (await fixtures.user.findUnique({ where: { id: before.id } }))
        .mustChangePassword,
    ).toBe(false);
  });
  it("limits password delivery to its issuing director, live reset type and ten-minute window", async () => {
    const body = {
      version: 0,
      reason,
      currentPassword: password,
      code: totp(secret).generate(),
      requestKey: randomUUID(),
    };
    const issued = await ok(f.a, hub + "/" + f.teacher.id + "/reset", body);
    const path = hub + "/password-resets/" + issued.id;
    const pdf = await f.a.send(path + "/pdf");
    expect(pdf.status, JSON.stringify(pdf.data)).toBe(200);
    expect(pdf.data.subarray(0, 4).toString()).toBe("%PDF");
    expect((await f.a.send(path)).status).toBe(404);
    expect((await f.a.send(hub + "/packages/" + issued.id)).status).toBe(410);
    expect((await f.TEACHER.send(path + "/pdf")).status).toBe(401);
    await fixtures.staffCredentialPackage.update({
      where: { id: issued.id },
      data: { ownerId: f.users.ASSISTANT.id },
    });
    expect((await f.a.send(path + "/pdf")).status).toBe(404);
    await fixtures.staffCredentialPackage.update({
      where: { id: issued.id },
      data: { ownerId: f.users.DIRECTOR.id },
    });
    const legacy = await packageOf([(await profile()).id]);
    expect(
      (await f.a.send(hub + "/password-resets/" + legacy.id + "/pdf")).status,
    ).toBe(404);
    await fixtures.staffCredentialPackage.update({
      where: { id: issued.id },
      data: {
        createdAt: new Date(Date.now() - 600000),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    expect((await f.a.send(path + "/pdf")).status).toBe(410);
  });
  it("sends the reset password only once to the stored employee phone and never audits the secret", async () => {
    const provider = app.get(
      require("../apps/api/dist/sms-provider").SmsProvider,
    );
    vi.spyOn(provider, "ready").mockReturnValue(true);
    const send = vi
      .spyOn(provider, "send")
      .mockResolvedValue({ state: "ACCEPTED" });
    await fixtures.staffProfile.update({
      where: { id: f.teacher.id },
      data: { phone: "+998901234567" },
    });
    const month = require("../apps/api/dist/school-clock")
      .schoolClock()
      .date.slice(0, 7);
    await fixtures.smsBudget.create({
      data: { schoolId: "school", month, limit: 1000 },
    });
    const issued = await ok(f.a, hub + "/" + f.teacher.id + "/reset", {
      version: 0,
      reason,
      currentPassword: password,
      code: totp(secret).generate(),
      requestKey: randomUUID(),
    });
    expect(issued.smsReady).toBe(true);
    const path = hub + "/password-resets/" + issued.id + "/sms";
    const first = await ok(f.a, path, {}),
      again = await ok(f.a, path, {});
    expect(first.states[f.teacher.id]).toBe("ACCEPTED");
    expect(again).toEqual(first);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe("998901234567");
    expect(send.mock.calls[0][1]).toContain(issued.password);
    const budget = await fixtures.smsBudget.findUnique({
      where: { schoolId_month: { schoolId: "school", month } },
    });
    expect(budget.reserved).toBeGreaterThan(0);
    expect(
      JSON.stringify(await fixtures.auditEvent.findMany(), (_k, v) =>
        typeof v === "bigint" ? v.toString() : v,
      ),
    ).not.toContain(issued.password);
  });
  it("commits only one reset when the same confirmation is submitted concurrently", async () => {
    const body = {
      version: 0,
      reason,
      currentPassword: password,
      code: totp(secret).generate(),
      requestKey: randomUUID(),
    };
    const results = await Promise.all([
      f.a.send(hub + "/" + f.teacher.id + "/reset", "POST", body),
      f.a.send(hub + "/" + f.teacher.id + "/reset", "POST", body),
    ]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => [409, 429].includes(r.status))).toHaveLength(
      1,
    );
    expect(await fixtures.staffCredentialPackage.count()).toBe(1);
    expect(
      (await fixtures.user.findUnique({ where: { id: f.users.TEACHER.id } }))
        .securityVersion,
    ).toBe(1);
  });
  it("rejects blocked, departed, missing and stale reset targets without changing credentials", async () => {
    const body = {
      version: 0,
      reason,
      currentPassword: password,
      code: totp(secret).generate(),
      requestKey: randomUUID(),
    };
    expect(
      (
        await f.a.send(hub + "/" + f.teacher.id + "/reset", "POST", {
          ...body,
          version: 9,
        })
      ).status,
    ).toBe(409);
    await fixtures.staffProfile.update({
      where: { id: f.teacher.id },
      data: {
        employmentStatus: "LEFT",
        active: false,
        endDate: new Date("2026-11-01"),
      },
    });
    expect(
      (await f.a.send(hub + "/" + f.teacher.id + "/reset", "POST", body))
        .status,
    ).toBe(409);
    await fixtures.staffProfile.update({
      where: { id: f.teacher.id },
      data: { employmentStatus: "ACTIVE", active: true, endDate: null },
    });
    await fixtures.user.update({
      where: { id: f.users.TEACHER.id },
      data: { active: false },
    });
    expect(
      (await f.a.send(hub + "/" + f.teacher.id + "/reset", "POST", body))
        .status,
    ).toBe(409);
    expect(
      (await f.a.send(hub + "/" + randomUUID() + "/reset", "POST", body))
        .status,
    ).toBe(404);
    expect(await fixtures.staffCredentialPackage.count()).toBe(0);
    expect(
      (await fixtures.user.findUnique({ where: { id: f.users.TEACHER.id } }))
        .passwordHash,
    ).toBe(hash);
  });

  it('does not send credential packages through SMS or reserve a budget',async()=>{const p=await profile(),pkg=await packageOf([p.id]),provider=app.get(require('../apps/api/dist/sms-provider').SmsProvider),send=vi.spyOn(provider,'send');const r=await f.a.send(hub+'/packages/'+pkg.id+'/sms','POST',{reason,requestKey:randomUUID()});expect(r.status).toBe(410);expect(send).not.toHaveBeenCalled();expect(await fixtures.smsBudget.count()).toBe(0)});
  it('rejects legacy role changes for delegated HR as well as Director',async()=>{for(const a of[f.a,f.ASSISTANT])expect((await a.send(hub+'/'+f.teacher.id+'/role','POST',{version:0,cabinetRole:'DEPUTY',reason,currentPassword:password,code:totp(secret).generate()})).status).toBe(410);expect((await fixtures.user.findUnique({where:{id:f.users.TEACHER.id}})).role).toBe('TEACHER')});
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
      pkg = await app.get(require('../apps/api/dist/staff-hub').StaffHubService).getPackage(await legacyContext(),created.id);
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
      const r = await domainFixtureFetch(fixtures,base + "/api" + path, {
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
