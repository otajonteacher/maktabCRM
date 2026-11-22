import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const require = createRequire(import.meta.url);
export async function prepareAccountantFixture(fixtures: any, id: string) {
  for (const [value, role] of [
    [process.env.DATABASE_URL, "maktabcrm_app"],
    [process.env.MIGRATION_DATABASE_URL, "maktabcrm_migrator"],
  ]) {
    const url = new URL(value ?? "http://invalid");
    if (
      process.env.MAKTABCRM_TEST_DB !== "1" ||
      !["localhost", "127.0.0.1"].includes(url.hostname) ||
      !/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(url.pathname) ||
      url.username !== role
    )
      throw Error("Separate local test database required");
  }
  const u = await fixtures.user.findUnique({ where: { id } });
  if (u?.role !== "ACCOUNTANT") return;
  if (!(await fixtures.staffProfile.count({ where: { userId: id } })))
    await fixtures.staffProfile.create({
      data: {
        schoolId: u.schoolId,
        userId: id,
        employeeNo: "SYNACC_" + id.replace(/-/g, "").slice(0, 10),
        firstName: "Accountant",
        lastName: "ZZZ Synthetic",
        kind: "STAFF",
        staffType: "ACCOUNTANT",
        position: "Accountant",
        startDate: new Date("2020-01-01"),
      },
    });
  const p = await fixtures.staffProfile.findFirst({
    where: { userId: id, employeeNo: { startsWith: "SYNACC_" } },
  });
  if (
    p &&
    !(await fixtures.financeSalaryRate.count({ where: { staffId: p.id } }))
  )
    await fixtures.financeSalaryRate.create({
      data: {
        id: randomUUID(),
        schoolId: u.schoolId,
        staffId: p.id,
        month: new Date("2020-01-01"),
        base: "0",
        reason: "Synthetic unpaid security fixture",
        createdById: id,
      },
    });
}
/** Existing domain suites arrange an already authenticated, recently confirmed
 * caller. This extends their manual Session fixtures with the studio's bound
 * confirmation and explicit domain grants. It changes no production guards.
 * Actual password/TOTP, replay, default grants and approval transitions are
 * exercised separately in security-studio.test.ts, which never uses this helper.
 */
export async function domainFixtureFetch(
  fixtures: any,
  input: string,
  init: RequestInit = {},
) {
  const runtime = new URL(process.env.DATABASE_URL ?? "http://invalid"),
    owner = new URL(process.env.MIGRATION_DATABASE_URL ?? "http://invalid");
  for (const [u, role] of [
    [runtime, "maktabcrm_app"],
    [owner, "maktabcrm_migrator"],
  ])
    if (
      process.env.MAKTABCRM_TEST_DB !== "1" ||
      !["localhost", "127.0.0.1"].includes(u.hostname) ||
      !/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname) ||
      u.username !== role
    )
      throw Error("Separate local test database required");
  if (runtime.host !== owner.host || runtime.pathname !== owner.pathname)
    throw Error("Test targets differ");
  const { digest, canonical } = require("../../apps/api/dist/crypto"),
    {
      securityExportPath,
      securityRiskPath,
      securityExportBusy,
      securityFinancialRequest,
    } = require("../../apps/api/dist/security-enforcement"),
    {
      nativeCeiling: ceiling,
      requestModule,
    } = require("../../apps/api/dist/security-catalog");
  const url = new URL(input),
    path = url.pathname.replace(/^\/api/, ""),
    method = init.method ?? "GET",
    headers = new Headers(init.headers),
    raw = headers
      .get("cookie")
      ?.match(/(?:^|;\s*)maktab_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!raw || path.startsWith("/auth/") || path.startsWith("/security-studio/"))
    return fetch(input, init);
  const session = await fixtures.session.findUnique({
    where: { tokenHash: digest(raw) },
    include: { user: true },
  });
  if (!session) return fetch(input, init);
  const u = session.user;
  if (
    securityExportPath(path, Object.fromEntries(url.searchParams)) &&
    securityExportBusy(u.id)
  )
    return fetch(input, init);
  await prepareAccountantFixture(fixtures, u.id);
  if (
    ["ASSISTANT", "TEACHER"].includes(u.role) &&
    !(await fixtures.staffProfile.count({ where: { userId: u.id } }))
  )
    await fixtures.staffProfile.create({
      data: {
        schoolId: u.schoolId,
        userId: u.id,
        employeeNo: "SYNSTAFF_" + u.id.replace(/-/g, "").slice(0, 10),
        firstName: "Synthetic linked staff",
        lastName: "ZZZ Fixture",
        kind: u.role === "TEACHER" ? "TEACHER" : "STAFF",
        staffType: u.role === "TEACHER" ? "TEACHER" : "OTHER",
        position: "Synthetic authenticated staff fixture",
        startDate: new Date("2020-01-01"),
      },
    });
  const p = await fixtures.staffProfile.findFirst({
      where: { userId: u.id },
      include: { homeroomClasses: { where: { active: true }, take: 1 } },
    }),
    key = ["DIRECTOR", "ACCOUNTANT", "PARENT", "STUDENT"].includes(u.role)
      ? u.role
      : p?.kind === "TEACHER"
        ? p.homeroomClasses.length
          ? "HOMEROOM"
          : "TEACHER"
        : ["OIBDO", "MMIBDO"].includes(p?.staffType ?? "")
          ? "DEPUTY"
          : p?.staffType === "CASHIER"
            ? "CASHIER"
            : "LIMITED",
    module = requestModule(path);
  const needed = [
    module,
    ...(module === "reports" &&
    (url.searchParams.get("section") === "finance" ||
      (typeof init.body === "string" &&
        JSON.parse(init.body)?.section === "finance"))
      ? ["finance"]
      : []),
  ];
  for (const neededModule of needed)
    if (neededModule && key !== "DIRECTOR") {
      const grant = ceiling(key).find((g: any) => g.module === neededModule);
      if (grant?.read) {
        const role = await fixtures.securityRole
          .upsert({
            where: { schoolId_key: { schoolId: u.schoolId, key } },
            create: {
              schoolId: u.schoolId,
              key,
              name: "Synthetic " + key,
              base: key,
              system: true,
            },
            update: {},
          })
          .catch(async (e: any) => {
            if (e.code !== "P2002") throw e;
            return fixtures.securityRole.findUniqueOrThrow({
              where: { schoolId_key: { schoolId: u.schoolId, key } },
            });
          });
        const { module: m, ...data } = grant;
        await fixtures.securityGrant
          .upsert({
            where: { roleId_module: { roleId: role.id, module: m } },
            create: {
              schoolId: u.schoolId,
              roleId: role.id,
              module: m,
              ...data,
            },
            update: data,
          })
          .catch(async (e: any) => {
            if (e.code !== "P2002") throw e;
            return fixtures.securityGrant.update({
              where: { roleId_module: { roleId: role.id, module: m } },
              data,
            });
          });
      }
    }
  const query: Record<string, unknown> = {};
  for (const [k, v] of url.searchParams) {
    if (query[k] === undefined) query[k] = v;
    else
      query[k] = Array.isArray(query[k])
        ? [...(query[k] as string[]), v]
        : [query[k], v];
  }
  let body: any = null;
  try {
    if (typeof init.body === "string") body = JSON.parse(init.body);
  } catch {}
  const exporting = securityExportPath(
    path,
    Object.fromEntries(url.searchParams),
  );
  let reason = body?.reason ?? query.reason;
  if (exporting && reason === undefined) {
    reason = "Synthetic scoped domain export";
    headers.set("x-security-reason", encodeURIComponent(reason));
  }
  const finance = securityFinancialRequest(
    { path: url.pathname, method, query, body },
    u.role,
  );
  if (finance) {
    const requestHash = digest(
      "finance-read:" + session.id + ":" + u.securityVersion,
    );
    if (
      !(await fixtures.securityProof.findFirst({
        where: {
          userId: u.id,
          sessionId: session.id,
          requestHash,
          purpose: "FINANCE_READ",
          authorizedAt: { not: null },
          expiresAt: { gt: new Date() },
        },
      }))
    )
      await confirmedProof(fixtures, {
        data: {
          schoolId: u.schoolId,
          userId: u.id,
          sessionId: session.id,
          securityVersion: u.securityVersion,
          purpose: "FINANCE_READ",
          requestHash,
          label: "Synthetic recently authenticated session",
          authorizedAt: new Date(),
          expiresAt: new Date(Date.now() + 30 * 60000),
        },
      });
  }
  if (exporting || securityRiskPath(path, method, body)) {
    const requestHash = digest(
        "security-request:" +
          canonical({
            method,
            path: url.pathname,
            query,
            body,
            reason: reason ?? "",
          }),
      ),
      proof = await confirmedProof(fixtures, {
        data: {
          schoolId: u.schoolId,
          userId: u.id,
          sessionId: session.id,
          securityVersion: u.securityVersion,
          purpose: exporting ? "EXPORT" : "SENSITIVE_ACTION",
          requestHash,
          label: "Synthetic confirmed domain action",
          authorizedAt: new Date(),
          expiresAt: new Date(Date.now() + 5 * 60000),
        },
      });
    headers.set("x-security-proof", proof.id);
  }
  return fetch(input, { ...init, headers });
}

async function confirmedProof(fixtures: any, args: any) {
  return fixtures.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${args.data.userId}::uuid FOR KEY SHARE`;
    return tx.securityProof.create(args);
  });
}
