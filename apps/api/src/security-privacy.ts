import { permissionDenied } from "./employee-permission-policy";
import { securityExportPath } from "./security-enforcement";
import { requestAction, requestModule } from "./security-catalog";
import { Prisma } from "@prisma/client";
import {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
  UnauthorizedException,
} from "@nestjs/common";
import { mergeMap } from "rxjs";
import { Database } from "./database";
import { securityAccess } from "./security-policy";
import { maskedPhone } from "./security-catalog";
import { audit } from "./audit";
import type { AuthRequest } from "./security";
export function privateProjection(
  value: any,
  fields: Record<string, string>,
  key = "",
  depth = 0,
): any {
  if (depth > 30) return null;
  if (value === null || value === undefined) return value;
  if (fields.__technicalAdmin === "true" &&
    /^(smsUnitPrice|smsCost|estimatedCost|salaryRate|monthlySalary|bonusAmount|contractOwner|financialAccess)$/i.test(key))
    return typeof value === "boolean" ? false : null;
  if (fields.__hideGuardianRelations === "true") {
    if (/^(parents|guardians|contacts)$/.test(key) && Array.isArray(value)) return [];
    if (/^(guardian|parent|guardianPhone|parentPhone|guardianId|parentId)$/.test(key)) return null;
  }
  if (
    /^(password|temporaryPassword|initialPassword)$|Encrypted$|passwordHash|totpEncrypted|totpCounter|tokenHash|codeHash|encryptedPreview|payloadEncrypted|phoneHash|requestHash|providerToken/i.test(
      key,
    )
  )
    return undefined;
  if (
    /^(phone|secondaryPhone|emergencyPhone|parentPhone|guardianPhone|staffPhone|telephone|login)$/.test(
      key,
    ) &&
    typeof value === "string"
  ) {
    const guardian =
      key === "guardianPhone" ||
      key === "parentPhone" ||
      fields.__phoneKind === "guardian";
    const staff = key === "staffPhone" || fields.__phoneKind === "staff";
    if (
      key !== "login" &&
      ((guardian && fields.guardianPhone === "HIDDEN") ||
        (staff && fields.staffPhone === "HIDDEN"))
    )
      return null;
    if (/^\+?\d[\d\s()-]{7,}$/.test(value)) return maskedPhone(value);
  }
  if(fields.__hideContactChannels==="true"&&/^(email|telegram|emergencyName)$/.test(key))return null;
  if (
    /^(salary|salaryAmount|wage|payroll|salaryRate)$/.test(key) &&
    fields.salary !== "VISIBLE" && typeof value !== "boolean"
  )
    return null;
  if (/^(debt|debtAmount|arrears)$/.test(key) && fields.debt !== "VISIBLE")
    return null;
  if (
    /^(healthNote|medicalNote|medicalDiagnosis|diagnosis)$/.test(key) &&
    fields.health !== "VISIBLE"
  )
    return null;
  if (
    /^(passport|documentNumber|documentNo)$/.test(key) &&
    fields.document !== "VISIBLE"
  )
    return fields.document === "MASKED" ? "••••" : null;
  if (key === "address" && fields.address !== "VISIBLE")
    return fields.address === "MASKED" ? "Niqoblangan" : null;
  if (key === "birthDate" && fields.birthDate !== "VISIBLE")
    return fields.birthDate === "MASKED" && typeof value === "string"
      ? value.slice(0, 4) + "-••-••"
      : null;
  if(fields.__maskAcademic==="true" && /^(score|rawScore|percent|percentage|average|averageScore|averagePercent|correctPercent|finalValue|annualValue|grading|finals|annuals)$/.test(key))return null;
  if (Prisma.Decimal.isDecimal(value)) return value.toJSON();
  if (
    value instanceof Date ||
    Buffer.isBuffer(value) ||
    value instanceof Uint8Array
  )
    return value;
  if (Array.isArray(value))
    return value.map((v) => privateProjection(v, fields, key, depth + 1));
  if (typeof value === "object") {
    const phoneKind = ["PARENT", "GUARDIAN"].includes(
      value.type ?? value.profileType,
    )
      ? "guardian"
      : value.type === "STAFF" || value.profileType === "STAFF"
        ? "staff"
        : fields.__phoneKind;
    fields = { ...fields, __phoneKind: phoneKind };
    return Object.fromEntries(
      Object.entries(value)
        .map(([k, v]) => [
          k,
          privateProjection(
            v,
            /^(guardian|guardians|parent|parents)$/.test(k)
              ? { ...fields, __phoneKind: "guardian" }
              : /^(staff|teacher|teachers)$/.test(k)
                ? { ...fields, __phoneKind: "staff" }
                : fields,
            k,
            depth + 1,
          ),
        ])
        .filter(([, v]) => v !== undefined),
    );
  }
  return value;
}
export class SecurityPrivacy implements NestInterceptor {
  constructor(readonly db: Database) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const r = ctx.switchToHttp().getRequest<AuthRequest>();
    return next.handle().pipe(
      mergeMap(async (data) => {
        if (
          data === undefined ||
          !r.actor ||
          /^\/api\/(?:auth|security-studio\/proof|security-studio\/invites\/accept)/.test(
            r.path,
          ) ||
          Buffer.isBuffer(data)
        )
          return data;
        if (/^\/api\/security-studio\/reveal\//.test(r.path)) return data;
        return this.db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT set_config('app.security_actor',${r.actor.id},true),set_config('app.security_school',${r.actor.schoolId},true),set_config('app.security_session',${r.sessionId},true)`;
          if (
            !(await tx.session.count({
              where: {
                id: r.sessionId,
                userId: r.actor.id,
                securityVersion: r.actor.securityVersion,
                expiresAt: { gt: new Date() },
                user: {
                  active: true,
                  securityVersion: r.actor.securityVersion,
                },
              },
            }))
          )
            throw new UnauthorizedException();
          const access = await securityAccess(tx, r.actor),
            fields: Record<string, string> = { ...access.grants[0]?.fields, ...(access.admin ? { __technicalAdmin:"true", grade:"VISIBLE" } : {}) };
          if (
            r.method === "GET" &&
            /^\/api\/(?:students|pupils|parents|guardians|staff)\/(?:directory\/)?[a-f0-9-]{36}(?:\?|$)/i.test(
              r.path,
            )
          )
            await audit(tx, {
              actorId: r.actor.id,
              actorName: r.actor.name,
              actorRole: r.actor.role,
              action: "SECURITY_PRIVATE_VIEW",
              entityId: r.path.split("/").at(-1)!,
              after: { module: r.path.split("/")[2] },
            });
          // Record only verified student subjects, never the returned private values.
          // This includes roster/report reads as well as individual pupil cards.
          if (
            ["DIRECTOR", "ASSISTANT", "TEACHER", "ACCOUNTANT"].includes(
              r.actor.role,
            ) &&
            requestAction(
              r.path.replace(/^\/api/, ""),
              r.method,
              r.body,
              securityExportPath(r.path, r.query),
            ) === "read"
          ) {
            const ids = new Set<string>(),
              nos = new Set<string>();
            const visit = (x: any, depth = 0) => {
              if (!x || typeof x !== "object" || depth > 30) return;
              if (Array.isArray(x)) {
                x.forEach((v) => visit(v, depth + 1));
                return;
              }
              if (
                typeof x.studentId === "string" &&
                /^[a-f0-9-]{36}$/i.test(x.studentId)
              )
                ids.add(x.studentId);
              if (
                typeof x.id === "string" &&
                /^[a-f0-9-]{36}$/i.test(x.id) &&
                (x.studentNo || (x.firstName && x.lastName))
              )
                ids.add(x.id);
              if (typeof x.studentNo === "string") nos.add(x.studentNo);
              Object.values(x).forEach((v) => visit(v, depth + 1));
            };
            visit(data);
            if (ids.size || nos.size) {
              const subjects = await tx.student.findMany({
                where: {
                  schoolId: r.actor.schoolId,
                  OR: [
                    { id: { in: [...ids] } },
                    { studentNo: { in: [...nos] } },
                  ],
                },
                select: { id: true },
                take: 10001,
              });
              if (subjects.length)
                await audit(tx, {
                  actorId: r.actor.id,
                  actorName: r.actor.name,
                  actorRole: r.actor.role,
                  action: "STUDENT_DATA_VIEWED",
                  entityId: r.path,
                  after: {
                    studentIds: subjects.map((x) => x.id),
                    viewerRole: access.key,
                    area:
                      requestModule(r.path.replace(/^\/api/, "")) ?? "profile",
                  },
                });
            }
          }
          const path = r.path.replace(/^\/api\b/i, "").toLowerCase().replace(/\/+$/, "");
          const module = requestModule(path);
          if (module && !path.startsWith("/security-studio")) {
            const action = requestAction(
                path,
                r.method,
                r.body,
                securityExportPath(path, r.query),
              ),
              roleKey = access.roleId ?? access.key;
            await tx.$executeRaw`INSERT INTO "SecurityUsage" ("schoolId","roleKey",module,action,"lastUsedAt") VALUES (${r.actor.schoolId},${roleKey},${module},${action},${new Date()}) ON CONFLICT ("schoolId","roleKey",module,action) DO UPDATE SET "lastUsedAt"=EXCLUDED."lastUsedAt",count="SecurityUsage".count+1`;
          }
          if (module === "students" && permissionDenied(access.grants,"parents")) fields.__hideGuardianRelations = "true";
          const moduleGrant=access.grants.find(g=>g.module===module);
          if(moduleGrant?.delegated&&["staff","parents"].includes(moduleGrant.module)&&fields[moduleGrant.module==="staff"?"staffPhone":"guardianPhone"]!=="VISIBLE")fields.__hideContactChannels="true";
          if(moduleGrant?.delegated && fields.grade!=="VISIBLE" && ["grades","exams","reports","students"].includes(moduleGrant.module))fields.__maskAcademic="true";
          if(access.key==='STUDENT'&&path==='/student-portal/profile')fields.birthDate='VISIBLE';
          const projected = privateProjection(
            data,
            module === "parents"
              ? { ...fields, __phoneKind: "guardian" }
              : module === "staff"
                ? { ...fields, __phoneKind: "staff" }
                : fields,
          );
          // Only this freshly issued reset response may reveal its temporary
          // password. Profile reads, lists, audit and every other secret stay filtered.
          if (
            r.method === "POST" &&
            ((access.director && /^\/staff\/hub\/[a-f0-9-]{36}\/reset$/.test(path)) ||
              (access.admin && /^\/staff-logins\/users\/[a-f0-9-]{36}\/reset$/.test(path))) &&
            typeof data?.password === "string"
          )
            return { ...projected, password: data.password };
          if(r.method==='GET'&&Array.isArray(data?.cards)&&(
            ((access.director||access.admin)&&/^\/staff-logins\/packages\/[a-f0-9-]{36}$/.test(path)) ||
            (access.director&&/^\/student-logins\/packages\/[a-f0-9-]{36}$/.test(path))
          ))
            return {...projected,cards:data.cards.map((c:any,i:number)=>({...projected.cards[i],login:c.login,password:c.password}))};
          return projected;
        });
      }),
    );
  }
}
