import { isSensitiveStaffAppointment } from "./staff-appointment";
import { technicalAdminRequest } from "./technical-admin-policy";
import { operationalAction, operationalModule, operationalRequestAllowed } from "./operational-page-permissions";
import { financeScopeBlocks, scopedFinanceAction } from "./finance-page-permissions";
import { employeeRequestDenied } from "./employee-permission-policy";
import { Database } from "./database";
import {
  SecurityError,
  securityAccess,
  securityPolicy,
  sessionIdleMs,
} from "./security-policy";
import { canonical, digest } from "./crypto";
import { securityContext } from "./security-context";
import { requestModule, requestAction } from "./security-catalog";
import { audit } from "./audit";
import type { AuthRequest } from "./security";

const exportSlots = new Map<string, symbol>();
export const securityExportBusy = (actorId: string) => exportSlots.has(actorId);
export function claimSecurityExport(actorId: string, r: AuthRequest) {
  if (!securityExportPath(r.path.replace(/^\/api/, ""), r.query)) return;
  if (exportSlots.has(actorId))
    throw new SecurityError("Bir vaqtda bitta eksport tayyorlanadi.", 429);
  const token = Symbol();
  exportSlots.set(actorId, token);
  const clear = () => {
    if (exportSlots.get(actorId) === token) exportSlots.delete(actorId);
  };
  r.res?.once("finish", clear);
  r.res?.once("close", clear);
}
export function securityFinancialRequest(
  r: {
    path: string;
    method: string;
    query?: Record<string, unknown>;
    body?: Record<string, unknown>;
  },
  role: string,
) {
  const path = r.path.replace(/^\/api(?=\/|$)/i, "").replace(/\/+$/, "").toLowerCase();
  return (
    /^\/finance(?:\/|$)/.test(path) ||
    /^\/director-approvals\/(?:finance|expense|payroll|kpi_advice)\//.test(path) ||
    (path.startsWith("/director-approvals/") &&
      r.method === "POST" &&
      ["FINANCE", "EXPENSE", "PAYROLL", "KPI_ADVICE"].includes(String(r.body?.kind))) ||
    /^\/parent-portal\/(?:finance|receipt|contract)(?:\/|$)/.test(path) ||
    (/^\/reports(?:\/|$)/.test(path) &&
      (r.query?.section === "finance" || r.body?.section === "finance")) ||
    (path === "/dashboard/widgets" && r.query?.section === "finance") ||
    (/^\/parents(?:\/|$)/.test(path) &&
      ["DIRECTOR", "ACCOUNTANT"].includes(role) &&
      (r.method === "GET" || path === "/parents/search"))
  );
}
export function securityExportReason(r: AuthRequest) {
  const direct = r.body?.reason ?? r.query?.reason;
  if (direct !== undefined) return direct;
  try {
    return decodeURIComponent(r.get("x-security-reason") ?? "");
  } catch {
    return "";
  }
}
export function securityRequestHash(r: AuthRequest) {
  return digest(
    "security-request:" +
      canonical({
        method: r.method,
        path: r.path,
        query: r.query,
        body: r.body ?? null,
        reason: securityExportReason(r),
      }),
  );
}
export function securityExportPath(
  path: string,
  query?: Record<string, unknown>,
) {
  // This endpoint returns the scoped monthly view; only /export creates a file.
  if (path === "/substitutions/report") return false;
  if (path === "/exam-studio/bank/export" && query?.template === "true")
    return false;
  if (/^\/reports\/studio\/exports(?:\/[a-f0-9-]+)?$/.test(path)) return false;
  return (
    /(?:export|download|report\/file|\/pdf|\/excel|\/print|\/cards|\/id-cards|\/report$|\/imports\/[a-f0-9-]+\/file$)/i.test(
      path,
    ) && !/(?:preview|template|catalog|permission|\/reports\/data)/i.test(path)
  );
}
export function securityRiskPath(
  path: string,
  method: string,
  body?: Record<string, unknown>,
) {
  path = path.toLowerCase();
  if(/^\/staff-logins\/(?:create|users\/[a-f0-9-]{36}\/reset)$/.test(path) && method === "POST")return true;
  if (
    method === "POST" &&
    /^\/kpi\/studio\/cycles\/[a-f0-9-]{36}\/stage$/.test(path) &&
    ["CLOSED", "PUBLISH", "REOPEN"].includes(String(body?.action))
  ) return true;
  return (
    method !== "GET" &&
    (/\/(?:permissions|state|role|mfa|password|revoke|block|unblock|bulk|close|confirm|emergency|policy|assign|decide|reveal|export|review)(?:\/|$)/.test(
      path,
    ) ||
      /^\/security-studio\/(?:roles|invites|changes|assignments)/.test(path))
  );
}
// User-approved one-click distribution. Authentication, director/record scope,
// CSRF, export permissions, quotas and audit still run; only reproof/reason UI is omitted.
export function credentialCardAction(r: Pick<AuthRequest, 'path' | 'method' | 'actor' | 'body'>) {
  if (r.actor.role !== 'DIRECTOR') return false;
  const path = r.path.replace(/^\/api/, '');
  return (r.method === 'POST' && (
    path === '/student-logins/create' || path === '/staff-logins/create' || path === '/staff-logins/cards/pdf' ||
    (path === '/parent-access/issue' && (r.body?.mode ?? 'ISSUE') === 'ISSUE') ||
    path === '/parent-access/packages/export'
  )) || (r.method === 'GET' && /^\/(?:staff|student)-logins\/packages\/[a-f0-9-]{36}\/pdf$/.test(path));
}
export async function enforceSecurity(
  db: Database,
  r: AuthRequest,
  force = false,
) {
  const path = r.path.replace(/^\/api(?=\/|$)/i, "").replace(/\/+$/, "").toLowerCase(),
    ownSessionAction = (r.method === "GET" && path === "/auth/me") ||
      (r.method === "POST" && ["/auth/password", "/auth/logout"].includes(path)),
    bundle = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.security_actor',${r.actor.id},true),set_config('app.security_school',${r.actor.schoolId},true),set_config('app.security_session',${r.sessionId},true)`;
      const a = await securityAccess(tx, r.actor);
      const adminSession = !a.admin || ownSessionAction || (await tx.$queryRaw<{school:string|null}[]>`
        SELECT technical_admin_session(${r.actor.id}::uuid,${r.sessionId}::uuid) AS school
      `)[0]?.school === r.actor.schoolId;
      return {
        a,
        adminSession,
        policy: await securityPolicy(tx, r.actor.schoolId),
        employment: (
          await tx.staffProfile.findFirst({
            where: { userId: r.actor.id, schoolId: r.actor.schoolId },
            select: { employmentStatus: true,staffType:true },
          })
        )?.employmentStatus,
        academicDeputy: !!(await tx.staffProfile.count({where:{schoolId:r.actor.schoolId,userId:r.actor.id,staffType:'OIBDO'}})),
        enrolled: !!(
          await tx.user.findUnique({
            where: { id: r.actor.id },
            select: { totpEncrypted: true },
          })
        )?.totpEncrypted,
      };
    }),
    a = bundle.a,
    policy = bundle.policy,
    exporting = securityExportPath(path, r.query),
    ownedStaffCard = a.admin && r.method === "GET" && /^\/staff-logins\/packages\/[a-f0-9-]{36}\/pdf$/i.test(path),
    cardAction = ownedStaffCard || credentialCardAction(r),
    module = requestModule(path),
    ownExpense =
      !a.grants.find((g) => g.module === "finance")?.read &&
      ["TEACHER", "ASSISTANT", "ACCOUNTANT"].includes(r.actor.role) &&
      ((r.method === "GET" &&
        /^\/finance\/desk\/(?:access|list\/expenses|expenses\/[a-f0-9-]+|attachments\/[a-f0-9-]+)$/.test(
          path,
        )) ||
        (r.method === "POST" &&
          (/^\/finance\/desk\/(?:expenses|attachments)$/.test(path) ||
            (/^\/finance\/desk\/expenses\/[a-f0-9-]+\/decision$/.test(path) &&
              r.body?.action === "SUBMIT"))) ||
        /^\/finance\/imports\/(?:catalog|[a-f0-9-]{36}(?:\/(?:errors|confirm))?)$/.test(
          path,
        ) ||
        (/^\/finance\/imports\/(?:template|preview)$/.test(path) &&
          r.query?.kind === "EXPENSES")),
    personalExport =
      ["PARENT", "STUDENT"].includes(a.key) &&
      ((/^\/exams\/[a-f0-9-]+\/export$/.test(path) &&
        ["RESULTS_XLSX", "RESULTS_PDF"].includes(r.body?.kind)) ||
        path === "/discipline/export/records" || (a.key === "PARENT" && /^\/parent-portal\/(?:grades|attendance|schedule|exams|finance)\/export$/.test(path))),
    personalWrite =
      (a.key === "STUDENT" &&
        (/^\/(?:exams|exam-studio)\/attempts\/[a-f0-9-]+\/(?:answers|submit|focus)$/.test(
          path,
        ) ||
          /^\/exams\/[a-f0-9-]+\/start$/.test(path))) ||
      (a.key === "PARENT" &&
        (/^\/student-excuses\/[a-f0-9-]+\/document$/.test(path) ||
          path === "/student-excuses/create" ||
          /^\/discipline\/records\/[a-f0-9-]+\/appeal\/document$/.test(path) ||
          path === '/parent-portal/messages/read-all' )) ||
      (["PARENT", "STUDENT"].includes(a.key) &&
        (/^\/discipline\/records\/[a-f0-9-]+\/appeal$/.test(path) ||
          path === "/discipline/preference")),
    financialContext = !ownExpense && securityFinancialRequest(r, r.actor.role);
  r.permissions = a.grants;
  r.technicalAdmin = a.admin;
  if (a.admin && (!bundle.adminSession || !bundle.enrolled || (exporting && !ownedStaffCard) || financialContext || module === "finance" ||
    !technicalAdminRequest(path, r.method, r.body, r.query))) {
    await db.$transaction(tx => audit(tx, {
      actorId: r.actor.id, actorName: r.actor.name, actorRole: r.actor.role,
      action: "ACCESS_DENIED", entityId: "technical-admin", after: { module },
    }));
    throw new SecurityError("Bu amal texnik administrator vakolatiga kirmaydi.", 403);
  }
  const operationalPath = path.toLowerCase().replace(/\/+$/, "");
  const pageModule = operationalModule(operationalPath) ?? requestModule(operationalPath);
  const pageAction = exporting ? "export" : operationalAction(r);
  if (!operationalRequestAllowed(r, pageModule, operationalPath, pageAction))
    throw new SecurityError("Bu sahifa yoki amal uchun ruxsat yo‘q.", 403);
  if (financeScopeBlocks(r, (financialContext && module !== "parents") || module === "finance"))
    throw new SecurityError("Bu moliya bo‘limi yoki amali uchun ruxsat yo‘q.", 403);
  if (!scopedFinanceAction(r) && employeeRequestDenied(a.grants, path, r.method, r.body, r.query, exporting)) {
    await db.$transaction(tx => audit(tx, {
      actorId:r.actor.id, actorName:r.actor.name, actorRole:r.actor.role,
      action:"ACCESS_DENIED", entityId:"employee-permission",
      after:{module,action:requestAction(path,r.method,r.body,exporting)},
    }));
    throw new SecurityError("Bu amal uchun shaxsiy ruxsat o‘chirilgan.", 403);
  }
  const context = securityContext.getStore();
  if (context)
    Object.assign(context, {
      schoolId: r.actor.schoolId,
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      securityVersion: r.actor.securityVersion,
      sessionId: r.sessionId,
    });
  if (
    /^\/(?:staff-access(?:\/|$)|users\/[a-f0-9-]+\/password$|staff\/hub\/(?:accounts(?:\/|$)|packages(?:\/|$)|[a-f0-9-]+\/role$)|staff\/office\/accounts\/bulk$)/.test(
      path,
    )
  )
    throw new SecurityError(
      "Yangi bir martalik taklifdan foydalaning: Xodimlar · Hisoblar.",
      410,
    );
  if (path === "/users" && r.method === "POST")
    throw new SecurityError("Hisob uchun bir martalik taklif yarating.", 410);
  if (
    bundle.employment === "ON_LEAVE" &&
    !path.startsWith("/auth/") &&
    (policy.leaveMode === "BLOCK" ||
      ![
        "/security-studio/access",
        "/security-studio/activity",
        "/security-studio/proof",
        "/security-studio/users/" + r.actor.id,
      ].includes(path))
  )
    throw new SecurityError(
      policy.leaveMode === "BLOCK"
        ? "Ta’til davrida hisob cheklangan."
        : "Ta’til davrida faqat o‘z profilingiz ochiq.",
      403,
    );
  if (
    policy.emergency &&
    (exporting || financialContext || module === "finance")
  )
    throw new SecurityError(
      "Xavfsizlik rejimida eksport va moliya yopilgan.",
      423,
      "SECURITY_EMERGENCY",
    );
  if (
    a.key === "AUDITOR" && !a.grants.some(g=>g.module===module&&g.delegated&&g.read) &&
    !/^\/(?:security-studio|auth|branding|community\/(?:inbox|branding|access)|bulletin\/access)/.test(
      path,
    )
  )
    throw new SecurityError(
      "Bu rolga faqat hisob va xavfsizlik bo‘limi ochiq.",
      403,
    );
  if(!a.director && a.grants.some(g=>g.module==='staff'&&g.delegatedActions?.includes('read')) && /^\/staff\/(?:office\/accounts(?:\/|$)|hub\/(?:accounts-report|selected-export|password-resets|packages|[a-f0-9-]+\/(?:access|reset|role|state|sessions)(?:\/|$)))/.test(path))throw new SecurityError('Hisob va sessiya boshqaruvi alohida vakolat talab qiladi.',403);
  // The academic deputy oversees education; delegated legacy finance rights do
  // not make this role a cashier or personnel/account administrator.
  if (a.deputy && bundle.academicDeputy && !a.grants.some(g=>g.delegated&&g.read&&['finance','staff'].includes(g.module)&&g.module===(financialContext?'finance':module)) && (
    financialContext ||
    /^\/(?:finance|finance-desk|finance-import)(?:\/|$)/.test(path) ||
    (module === 'finance') ||
    /^\/staff\/(?:hub|office)(?:\/|$)/.test(path) && !/^\/staff\/office\/own(?:\/|$)/.test(path)
  )) throw new SecurityError('Bu bo‘lim o‘quv ishlari bo‘yicha o‘rinbosar vakolatiga kirmaydi.',403);
  if (financialContext && (a.key === "STUDENT" || !a.grants.find((g) => g.module === "finance")?.read))
    throw new SecurityError("Moliya ma’lumotlari uchun ruxsat yo‘q.", 403);
  if (
    module &&
    !ownExpense &&
    !path.startsWith("/security-studio") &&
    !/^\/(?:community\/(?:inbox|branding|access)|bulletin\/(?:inbox|preferences|access))/.test(
      path,
    )
  ) {
    const permission = a.grants.find((g) => g.module === module),
      action = scopedFinanceAction(r) ?? requestAction(path, r.method, r.body, exporting);
    // Existing domain ownership checks still run. This layer can only reduce
    // access; a role matrix never grants access the domain service rejects.
    if (permission && !permission.read)
      throw new SecurityError("Bu modul uchun ruxsat yo‘q.", 403);
    if (exporting && !permission?.export && !personalExport && !ownedStaffCard)
      throw new SecurityError("Eksport alohida ruxsat talab qiladi.", 403);
    if (
      r.method !== "GET" &&
      !exporting &&
      permission &&
      !permission[action] &&
      !(module==='exams'&&r.actor.role==='TEACHER'&&action==='approve'&&((/^\/(?:exams|exam-studio)\/questions(?:\/[a-f0-9-]+)?$/.test(path)||/^\/exam-studio\/bank\/[a-f0-9-]+\/status$/.test(path))&&r.body?.status==='APPROVED'||/^\/(?:exams|exam-studio)\/[a-f0-9-]+\/reopen$/.test(path))) &&
      !personalWrite &&
      module !== "accounts" &&
      !(a.admin && ["/parents/lookup-phone", "/parents/pupils"].includes(path)) &&
      !/^\/(?:staff\/(?:me|office\/own)|auth)/.test(path)
    )
      throw new SecurityError("Bu amal uchun ruxsat yo‘q.", 403);
  }
  if (exporting && !path.startsWith("/security-studio")) {
    const reason = cardAction ? 'Login/parol kartalarini shaxsan tarqatish' : securityExportReason(r);
    if (
      typeof reason !== "string" ||
      reason.trim().length < 5 ||
      reason.length > 300
    )
      throw new SecurityError(
        "Eksport sababini kiriting.",
        403,
        "SECURITY_EXPORT_REASON_REQUIRED",
      );
    if (context)
      Object.assign(context, {
        exporting: true,
        exportReason: reason.trim(),
        requestHash: securityRequestHash(r),
      });
  }
  if (
    path.startsWith("/security-studio/proof") ||
    path === "/auth/password" ||
    path.startsWith("/security-studio/invites/accept")
  )
    return;
  const financeRead =
      !a.director && r.actor.role !== "ACCOUNTANT" && !exporting &&
      financialContext &&
      (r.method === "GET" ||
        /(?:preview|data|query|catalog|search|workspace|bootstrap|filters|summary|statistics)(?:\/|$)/.test(
          path,
        )),
    importGroup = path === "/security-studio/imports/confirm";
  const sensitive =
    !cardAction && (financeRead ||
    (a.director && isSensitiveStaffAppointment(r.body?.staffType) && (
      (path === "/staff/managed" && r.method === "POST") ||
      (r.method === "PATCH" && /^\/staff\/[a-f0-9-]{36}\/managed$/.test(path) && typeof r.body?.appointmentReason === "string")
    )) ||
    force ||
    exporting ||
    (securityRiskPath(path, r.method, r.body) &&
      !/^\/(?:student-points|discipline|journal|attendance|exams|bulletin|finance\/payments)/.test(
        path,
      )));
  if (!sensitive) return;
  const hash = financeRead
    ? digest("finance-read:" + r.sessionId + ":" + r.actor.securityVersion)
      : importGroup
        ? digest(
            "security-import:" +
              canonical({
                session: r.sessionId,
                version: r.actor.securityVersion,
                id: r.body?.id,
                reason: r.body?.reason,
              }),
          )
        : securityRequestHash(r),
    reusable = financeRead || importGroup,
    purpose = financeRead
      ? "FINANCE_READ"
      : importGroup
        ? "IMPORT_GROUP"
        : exporting
          ? "EXPORT"
          : "SENSITIVE_ACTION",
    proofId = r.get("x-security-proof");
  if (reusable) {
    const valid = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.security_actor',${r.actor.id},true),set_config('app.security_school',${r.actor.schoolId},true),set_config('app.security_session',${r.sessionId},true)`;
      return tx.securityProof.findFirst({
        where: {
          userId: r.actor.id,
          sessionId: r.sessionId,
          securityVersion: r.actor.securityVersion,
          requestHash: hash,
          purpose,
          authorizedAt: { not: null },
          expiresAt: { gt: new Date() },
        },
      });
    });
    if (valid) return;
  }
  if (proofId && /^[a-f0-9-]{36}$/i.test(proofId)) {
    const ok = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.security_actor',${r.actor.id},true),set_config('app.security_school',${r.actor.schoolId},true),set_config('app.security_session',${r.sessionId},true)`;
      const used = await tx.securityProof.updateMany({
        where: {
          id: proofId,
          userId: r.actor.id,
          schoolId: r.actor.schoolId,
          sessionId: r.sessionId,
          securityVersion: r.actor.securityVersion,
          requestHash: hash,
          authorizedAt: { not: null },
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date() },
      });
      if (used.count)
        await audit(tx, {
          actorId: r.actor.id,
          actorName: r.actor.name,
          actorRole: r.actor.role,
          action: "SECURITY_PROOF_CONSUMED",
          entityId: proofId,
          after: { purpose },
        });
      return used.count === 1;
    });
    if (ok) return;
  }
  const challenge = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT set_config('app.security_actor',${r.actor.id},true),set_config('app.security_school',${r.actor.schoolId},true),set_config('app.security_session',${r.sessionId},true)`;
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${r.actor.id}::uuid FOR UPDATE`;
    const existing = await tx.securityProof.findFirst({
      where: {
        userId: r.actor.id,
        sessionId: r.sessionId,
        requestHash: hash,
        consumedAt: null,
        authorizedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { expiresAt: "desc" },
    });
    if (existing) return existing;
    if (
      (await tx.securityProof.count({
        where: { userId: r.actor.id, expiresAt: { gt: new Date() } },
      })) >= 20
    )
      throw new SecurityError("Tasdiq so‘rovlari ko‘p. Biroz kuting.", 429);
    const row = await tx.securityProof.create({
      data: {
        schoolId: r.actor.schoolId,
        userId: r.actor.id,
        sessionId: r.sessionId,
        securityVersion: r.actor.securityVersion,
        purpose,
        requestHash: hash,
        label: financeRead
          ? "Moliya ma’lumotlarini ko‘rish (30 daqiqa)"
          : importGroup
            ? "Tekshirilgan importni tasdiqlash"
            : exporting
              ? "Eksportni tasdiqlash"
              : "Xavfli amalni tasdiqlash",
        expiresAt: new Date(Date.now() + 5 * 60000),
      },
    });
    await audit(tx, {
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      action: "SECURITY_PROOF_REQUESTED",
      entityId: row.id,
      after: { purpose: row.purpose },
    });
    return row;
  });
  throw new SecurityError(
    "Amalni parol va autentifikator bilan qayta tasdiqlang.",
    403,
    "SECURITY_STEP_UP_REQUIRED",
    {
      challengeId: challenge.id,
      label: challenge.label,
      mfa:
        bundle.enrolled ||
        a.mfa ||
        (!!policy.teacherMfa && ["TEACHER", "HOMEROOM"].includes(a.key)),
      expiresAt: challenge.expiresAt,
    },
  );
}
export { securityPolicy, sessionIdleMs };
