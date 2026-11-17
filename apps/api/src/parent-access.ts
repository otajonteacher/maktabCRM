import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Response } from "express";
import { randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import { AuthRequest, Director } from "./security";
import { UsersService } from "./users";
import { SecurityCore, securityAccess } from "./security-core";
import { ParentDirectoryService } from "./parent-directory";
import { temporaryPassword } from "./staff-credentials";
import { staffPrintPdf } from "./staff-print";
import { securityWatermark } from "./security-context";
import { canonical, digest, encrypt, decrypt } from "./crypto";
import { config } from "./config";
import { SettingsError } from "./settings-rules";
import * as D from "./parent-access-dto";
type Tx = Prisma.TransactionClient;
const named = (p: {
  firstName: string;
  lastName: string;
  middleName?: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
const stale = () =>
  new SettingsError("Ma’lumot yangilangan. Ro‘yxatni qayta tekshiring.", 409);
const select = {
  id: true,
  guardianNo: true,
  firstName: true,
  lastName: true,
  middleName: true,
  version: true,
  active: true,
  cabinetBlocked: true,
  deletedAt: true,
  mergedIntoId: true,
  userId: true,
  user: {
    select: {
      id: true,
      login: true,
      active: true,
      role: true,
      securityVersion: true,
      mustChangePassword: true,
    },
  },
  students: {
    where: {
      validFrom: { lte: new Date() },
      OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
      student: {
        status: { in: ["ACTIVE", "PROBATION"] as ("ACTIVE" | "PROBATION")[] },
      },
    },
    include: {
      student: {
        select: { id: true, firstName: true, lastName: true, studentNo: true },
      },
    },
    orderBy: { studentId: "asc" as const },
    take: 101,
  },
} satisfies Prisma.GuardianSelect;
// Clock-dependent predicates are constructed per request, never at module load.
const projection = () => ({
  ...select,
  students: {
    ...select.students,
    where: {
      ...select.students.where,
      validFrom: { lte: new Date() },
      OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
    },
  },
});
type Guardian = Prisma.GuardianGetPayload<{ select: typeof select }>;
type Card = {
  guardianId: string;
  id: string;
  name: string;
  login: string;
  password: string;
  version: number;
  children: string[];
};
@Injectable()
export class ParentAccessService {
  private readonly files = new Set<string>();
  constructor(
    readonly users: UsersService,
    readonly security: SecurityCore,
    readonly parents: ParentDirectoryService,
  ) {}
  async access(
    tx: Tx,
    r: AuthRequest,
    action: "read" | "create" | "update" | "export",
  ) {
    if (r.actor.role !== "DIRECTOR") throw new ForbiddenException();
    await this.security.context(tx, r);
    const a = await securityAccess(tx, r.actor);
    if (
      !a.grants.find((g) => g.module === "accounts")?.[action] ||
      !a.grants.find((g) => g.module === "parents")?.read
    )
      throw new ForbiddenException();
  }
  async used(tx: Tx, rows: Guardian[]) {
    const ids = rows.flatMap((g) => (g.userId ? [g.userId] : []));
    if (!ids.length) return new Set<string>();
    const events = await tx.auditEvent.findMany({
      where: {
        actorId: { in: ids },
        action: {
          in: ["LOGIN", "USER_PASSWORD_CHANGED", "SECURITY_INVITE_ACCEPTED"],
        },
      },
      select: { actorId: true },
      distinct: ["actorId"],
      take: 10001,
    });
    return new Set(events.flatMap((e) => (e.actorId ? [e.actorId] : [])));
  }
  state(g: Guardian, used: Set<string>, mode = "ISSUE") {
    if (!g.active || g.deletedAt || g.mergedIntoId) return "Ota-ona faol emas";
    if (g.cabinetBlocked || (g.user && !g.user.active))
      return "Kabinet bloklangan";
    if (!g.students.length) return "Faol farzand bog‘lanishi yo‘q";
    if (g.students.length > 100) return "Farzandlar soni chegaradan oshgan";
    if (g.user && g.user.role !== "PARENT") return "Hisob turi mos emas";
    const legacy =
      !!g.user &&
      g.user.login.startsWith("parent_") &&
      !g.user.mustChangePassword &&
      !used.has(g.user.id);
    if (mode === "RESET" && !g.user) return "Avval hisob yarating";
    if (g.user && !g.students.some((l) => l.cabinetAccess))
      return "Farzandga kirish ruxsati bekor qilingan";
    if (
      !g.students.some((l) => l.cabinetAccess) &&
      g.students.some((l) => l.validTo !== null)
    )
      return "Bog‘lanish muddatini alohida tekshiring";
    if (mode === "ISSUE" && g.user && !legacy) return "Hisob mavjud";
    return null;
  }
  preview(r: AuthRequest, b: D.ParentAccessPreview) {
    return this.users.transaction(
      r,
      async (tx) => {
        await this.access(tx, r, "read");
        const rows = await tx.guardian.findMany({
          where: {
            schoolId: r.actor.schoolId,
            deletedAt: null,
            mergedIntoId: null,
            ...(b.ids.length ? { id: { in: b.ids } } : {}),
          },
          select: projection(),
          orderBy: [{ guardianNo: "asc" }, { id: "asc" }],
          take: 10001,
        });
        if (rows.length > 10000)
          throw new SettingsError(
            "Bir amalda 10 000 tagacha ota-ona tanlang.",
            413,
          );
        if (b.ids.length && rows.length !== b.ids.length)
          throw new NotFoundException();
        const used = await this.used(tx, rows);
        return {
          items: rows.map((g) => ({
            id: g.id,
            name: named(g),
            guardianNo: g.guardianNo,
            version: g.version,
            hasAccount: !!g.user,
            login: g.user?.role === "PARENT" ? g.user.login : null,
            accountState:
              g.cabinetBlocked ||
              !g.active ||
              (g.user &&
                (!g.user.active ||
                  g.user.role !== "PARENT" ||
                  !g.students.some((l) => l.cabinetAccess)))
                ? "BLOCKED"
                : !g.user || !this.state(g, used)
                  ? "NONE"
                  : g.user.mustChangePassword
                    ? "PENDING"
                    : "ACTIVE",
            resetAllowed: !this.state(g, used, "RESET"),
            eligible: !this.state(g, used),
            reason: this.state(g, used),
            children: g.students.length,
          })),
          batchSize: 25,
        };
      },
      undefined,
      true,
    );
  }
  async issue(r: AuthRequest, b: D.ParentIssue) {
    this.users.admin(r);
    return this.users.hashWork(r, async () => {
      const fingerprint = digest(
        canonical({
          ...b,
          parents: [...b.parents].sort((a, b) => a.id.localeCompare(b.id)),
        }),
      );
      const read = async (tx: Tx) => {
        await this.access(tx, r, b.mode === "RESET" ? "update" : "create");
        const old = await tx.parentCredentialPackage.findUnique({
          where: {
            schoolId_ownerId_requestKey: {
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              requestKey: b.requestKey,
            },
          },
        });
        if (old) {
          if (
            old.ownerVersion !== r.actor.securityVersion ||
            old.fingerprint !== fingerprint
          )
            throw stale();
          if (old.expiresAt <= new Date() || !old.encrypted)
            throw new SettingsError(
              "Kartalar muddati tugagan. Yangi tiklash kartasi yarating.",
              410,
            );
          return { old, rows: [], used: new Set<string>() };
        }
        const rows = await tx.guardian.findMany({
          where: {
            schoolId: r.actor.schoolId,
            id: { in: b.parents.map((p) => p.id) },
          },
          select: projection(),
          orderBy: { id: "asc" },
        });
        if (rows.length !== b.parents.length) throw new NotFoundException();
        if (
          rows.some(
            (g) => b.parents.find((p) => p.id === g.id)?.version !== g.version,
          )
        )
          throw stale();
        return { old: null, rows, used: await this.used(tx, rows) };
      };
      const before = await this.users.transaction(r, read, undefined, true);
      if (before.old) return before.old.result;
      const prepared = new Map<string, { password: string; hash: string }>();
      for (const g of before.rows) {
        if (this.state(g, before.used, b.mode)) continue;
        const password = temporaryPassword();
        prepared.set(g.id, {
          password,
          hash: await argon2.hash(password, {
            type: argon2.argon2id,
            memoryCost: 65536,
            timeCost: 3,
          }),
        });
      }
      return this.users.transaction(
        r,
        async (tx) => {
          const current = await read(tx);
          if (current.old) return current.old.result;
          if (
            current.rows.some(
              (g) =>
                before.rows.find((p) => p.id === g.id)?.userId !== g.userId,
            )
          )
            throw stale();
          const cards: Card[] = [],
            skipped: { id: string; name: string; reason: string }[] = [];
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(781452302)`;
          for (const g of current.rows) {
            const reason = this.state(g, current.used, b.mode);
            if (reason) {
              skipped.push({ id: g.id, name: named(g), reason });
              continue;
            }
            const secret = prepared.get(g.id);
            if (!secret) throw stale();
            // The director's batch action confirms existing school links once. It
            // grants neither financial access nor new guardian/student relationships.
            if (!g.students.some((l) => l.cabinetAccess)) {
              for (const link of g.students) {
                if (link.validTo) throw stale();
                const { id, student, validTo, ...copy } = link;
                await tx.studentGuardian.update({
                  where: { id },
                  data: { validTo: new Date() },
                });
                await tx.studentGuardian.create({
                  data: {
                    ...copy,
                    validFrom: new Date(),
                    cabinetAccess: true,
                    confirmedById: r.actor.id,
                  },
                });
                await tx.student.update({
                  where: { id: student.id },
                  data: { version: { increment: 1 } },
                });
              }
              await this.parents.record(
                tx,
                r,
                g.id,
                "CHILD_UPDATED",
                {
                  studentIds: g.students.map((l) => l.studentId),
                  cabinetAccess: true,
                  method: "DIRECTOR_BATCH",
                },
                b.reason,
              );
            }
            let id = g.userId,
              login = g.user?.login ?? "";
            if (!g.user) {
              const stem = g.guardianNo.toLowerCase();
              const [chosen] = await tx.$queryRaw<
                { login: string }[]
              >`SELECT ${stem}||CASE WHEN n=0 THEN '' ELSE '_'||n::text END AS login FROM generate_series(0,10000) n WHERE NOT EXISTS(SELECT 1 FROM "User" u WHERE u.login=${stem}||CASE WHEN n=0 THEN '' ELSE '_'||n::text END) ORDER BY n LIMIT 1`;
              if (!chosen) throw stale();
              id = randomUUID();
              login = chosen.login;
              await tx.$queryRaw`SELECT create_managed_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,'PARENT',${g.id}::uuid,${login},'',${secret.hash})`;
              await this.users.record(
                tx,
                r,
                "USER_CREATED",
                id,
                {
                  role: "PARENT",
                  profileId: g.id,
                  login,
                  mustChangePassword: true,
                  method: "PARENT_CARD",
                },
                undefined,
                b.reason,
              );
            } else {
              await tx.$queryRaw`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${g.user.id}::uuid,${g.user.securityVersion},'RESET_PASSWORD',${secret.hash})`;
              await this.users.record(
                tx,
                r,
                "USER_SECURITY_CHANGED",
                g.user.id,
                {
                  operation: "RESET_PASSWORD",
                  mustChangePassword: true,
                  method: "PARENT_CARD",
                },
                undefined,
                b.reason,
              );
              const invites = await tx.securityInvite.findMany({
                where: {
                  schoolId: r.actor.schoolId,
                  userId: g.user.id,
                  state: "PENDING",
                  consumedAt: null,
                },
                select: { id: true },
                take: 501,
              });
              const devices = await tx.securityDevice.findMany({
                where: {
                  schoolId: r.actor.schoolId,
                  userId: g.user.id,
                  revokedAt: null,
                },
                select: { id: true },
                take: 501,
              });
              if (invites.length + devices.length > 500)
                throw new SettingsError(
                  "Kirish takliflari va qurilmalar soni chegaradan oshgan.",
                  413,
                );
              if (invites.length)
                await tx.securityInvite.updateMany({
                  where: { id: { in: invites.map((v) => v.id) } },
                  data: {
                    state: "CANCELLED",
                    consumedAt: new Date(),
                    version: { increment: 1 },
                  },
                });
              if (devices.length)
                await tx.securityDevice.updateMany({
                  where: { id: { in: devices.map((v) => v.id) } },
                  data: { revokedAt: new Date() },
                });
              for (const invite of invites)
                await this.users.record(
                  tx,
                  r,
                  "SECURITY_INVITE_CANCELLED",
                  invite.id,
                  { userId: g.user.id, method: "PARENT_CARD_RESET" },
                  undefined,
                  b.reason,
                );
              for (const device of devices)
                await this.users.record(
                  tx,
                  r,
                  "SECURITY_DEVICE_REVOKED",
                  device.id,
                  { userId: g.user.id, method: "PARENT_CARD_RESET" },
                  undefined,
                  b.reason,
                );
            }
            const u = await tx.user.findUniqueOrThrow({
              where: { id: id! },
              select: { securityVersion: true },
            });
            await tx.guardian.update({
              where: { id: g.id, version: g.version },
              data: { version: { increment: 1 } },
            });
            await this.parents.record(
              tx,
              r,
              g.id,
              b.mode === "RESET" ? "PASSWORD_RESET" : "CABINET",
              { userId: id, method: "PARENT_CARD" },
              b.reason,
            );
            cards.push({
              guardianId: g.id,
              id: id!,
              name: named(g),
              login,
              password: secret.password,
              version: u.securityVersion,
              children: g.students.map(
                (l) => named(l.student) + " · " + l.student.studentNo,
              ),
            });
          }
          const packageId = randomUUID(),
            result = { packageId, count: cards.length, skipped };
          const createdAt = new Date();
          await tx.parentCredentialPackage.create({
            data: {
              id: packageId,
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              ownerVersion: r.actor.securityVersion,
              requestKey: b.requestKey,
              fingerprint,
              encrypted: encrypt(JSON.stringify(cards)),
              count: cards.length,
              result,
              createdAt,
              expiresAt: new Date(createdAt.getTime() + 86400000),
            },
          });
          await this.users.record(
            tx,
            r,
            "PARENT_CREDENTIALS_ISSUED",
            packageId,
            {
              count: cards.length,
              mode: b.mode,
              parentIds: cards.map((c) => c.guardianId),
            },
            undefined,
            b.reason,
          );
          return result;
        },
        before.rows.flatMap((g) => (g.userId ? [g.userId] : [])),
      );
    });
  }
  packages(r: AuthRequest, b = new D.ParentAccessPreview()) {
    return this.users.transaction(
      r,
      async (tx) => {
        await this.access(tx, r, "export");
        const rows = await tx.parentCredentialPackage.findMany({
          where: {
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            ownerVersion: r.actor.securityVersion,
            expiresAt: { gt: new Date() },
            count: { gt: 0 },
            encrypted: { not: null },
          },
          select: {
            id: true,
            count: true,
            encrypted: true,
            createdAt: true,
            expiresAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 400,
        });
        return {
          items: rows.flatMap((row) => {
            const count = b.ids.length
              ? (JSON.parse(decrypt(row.encrypted!)) as Card[]).filter((c) =>
                  b.ids.includes(c.guardianId),
                ).length
              : row.count;
            return count
              ? [
                  {
                    id: row.id,
                    count,
                    createdAt: row.createdAt,
                    expiresAt: row.expiresAt,
                  },
                ]
              : [];
          }),
        };
      },
      undefined,
      true,
    );
  }
  async export(r: AuthRequest, b: D.ParentPackageExport) {
    if (this.files.has(r.actor.id) || this.files.size >= 2)
      throw new SettingsError("Bitta PDF tayyorlanmoqda.", 429);
    this.files.add(r.actor.id);
    try {
      return await this.users.transaction(
        r,
        async (tx) => {
          await this.access(tx, r, "export");
          const packages = await tx.parentCredentialPackage.findMany({
            where: {
              id: { in: b.packageIds },
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              ownerVersion: r.actor.securityVersion,
              expiresAt: { gt: new Date() },
              encrypted: { not: null },
            },
            orderBy: { createdAt: "asc" },
          });
          if (packages.length !== b.packageIds.length)
            throw new NotFoundException();
          const unique = new Map<string, Card>();
          for (const row of packages) {
            const cards = JSON.parse(decrypt(row.encrypted!)) as Card[];
            for (const c of cards) {
              if (b.ids.length && !b.ids.includes(c.guardianId)) continue;
              if (!unique.has(c.id) || unique.get(c.id)!.version < c.version)
                unique.set(c.id, c);
            }
          }
          if (!unique.size) throw new SettingsError("Yaratilgan karta yo‘q.");
          if (unique.size > 10000)
            throw new SettingsError("PDF chegarasi oshdi.", 413);
          const rows = await tx.guardian.findMany({
            where: {
              schoolId: r.actor.schoolId,
              userId: { in: [...unique.keys()] },
            },
            select: projection(),
          });
          const valid = rows.flatMap((g) => {
            const c = g.userId ? unique.get(g.userId) : null;
            return c &&
              g.user?.active &&
              g.user.role === "PARENT" &&
              g.user.mustChangePassword &&
              g.user.securityVersion === c.version &&
              g.active &&
              !g.cabinetBlocked &&
              !g.deletedAt &&
              !g.mergedIntoId &&
              g.students.some((l) => l.cabinetAccess)
              ? [c]
              : [];
          });
          if (!valid.length)
            throw new SettingsError(
              "Kartalar eskirgan yoki ota-onalar parolini almashtirgan.",
              409,
            );
          const school = await tx.school.findUniqueOrThrow({
            where: { id: r.actor.schoolId },
            select: {
              name: true,
              shortName: true,
              menuBackground: true,
              logoSquare: true,
            },
          });
          const codes = new Map(rows.map((g) => [g.id, g.guardianNo]));
          const watermark = securityWatermark();
          const pdf = await staffPrintPdf(
            valid
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((c) => ({
                name: c.name,
                employeeNo: codes.get(c.guardianId)!,
                role: "Ota-ona / vasiy",
                detail: c.children.slice(0, 2).join("; "),
                login: c.login,
                password: c.password,
                initials: c.name
                  .split(" ")
                  .slice(0, 2)
                  .map((n) => n[0])
                  .join(""),
                year: "",
                qr: config.origin + "/login",
              })),
            {
              mode: "LOGIN",
              format: "A4",
              back: false,
              schoolName: school.shortName || school.name,
              address: "",
              phone: "",
              website: config.origin + "/login",
              footer:
                "Ota-ona kirish kartalari" +
                (watermark ? " · " + watermark : ""),
            },
            { logo: school.logoSquare, color: school.menuBackground },
            10000,
          );
          await this.users.record(
            tx,
            r,
            "PARENT_CARDS_EXPORTED",
            r.actor.schoolId,
            {
              count: valid.length,
              skipped: unique.size - valid.length,
              packageIds: b.packageIds,
            },
            undefined,
            b.reason,
          );
          return pdf;
        },
        undefined,
        false,
      );
    } finally {
      this.files.delete(r.actor.id);
    }
  }
}
@Controller("parent-access")
@Director()
export class ParentAccessController {
  constructor(readonly service: ParentAccessService) {}
  @Post("preview") preview(
    @Req() r: AuthRequest,
    @Body() b: D.ParentAccessPreview,
  ) {
    return this.service.preview(r, b);
  }
  @Post("issue") issue(@Req() r: AuthRequest, @Body() b: D.ParentIssue) {
    if (b.mode !== "ISSUE") throw new ForbiddenException();
    return this.service.issue(r, b);
  }
  @Post("password/reset") reset(
    @Req() r: AuthRequest,
    @Body() b: D.ParentIssue,
  ) {
    if (b.mode !== "RESET" || b.parents.length !== 1)
      throw new ForbiddenException();
    return this.service.issue(r, b);
  }
  @Post("packages/list") packageList(
    @Req() r: AuthRequest,
    @Body() b: D.ParentAccessPreview,
  ) {
    return this.service.packages(r, b);
  }
  @Get("packages") packages(@Req() r: AuthRequest) {
    return this.service.packages(r);
  }
  @Post("packages/export") async export(
    @Req() r: AuthRequest,
    @Body() b: D.ParentPackageExport,
    @Res() res: Response,
  ) {
    const bytes = await this.service.export(r, b);
    res
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="ota-ona-kirish-kartalari.pdf"',
        "Cache-Control": "private, no-store",
      })
      .send(bytes);
  }
}
