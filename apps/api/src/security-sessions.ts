import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import * as argon2 from "argon2";
import {
  SecurityCore,
  SecurityError,
  securityAccess,
  securityPolicy,
} from "./security-core";
import { securityRoles, securityCategory } from "./security-catalog";
import { AuthService, totp } from "./auth";
import { decrypt } from "./crypto";
import { audit } from "./audit";
import type { AuthRequest } from "./security";
import * as D from "./security-dto";
@Injectable()
export class SecuritySessions {
  constructor(
    readonly core: SecurityCore,
    readonly auth: AuthService,
  ) {}
  async proof(r: AuthRequest, b: D.SecurityProofBody) {
    const challenge = await this.core.run(
      r,
      async (tx) => {
        const p = await tx.securityProof.findFirst({
          where: {
            id: b.challengeId,
            schoolId: r.actor.schoolId,
            userId: r.actor.id,
            sessionId: r.sessionId,
            securityVersion: r.actor.securityVersion,
            consumedAt: null,
            authorizedAt: null,
            expiresAt: { gt: new Date() },
            attempts: { lt: 3 },
          },
        });
        if (!p)
          throw new SecurityError(
            "Tasdiq muddati tugagan yoki urinishlar tugagan.",
            403,
          );
        await tx.securityProof.update({
          where: { id: p.id },
          data: { attempts: { increment: 1 } },
        });
        await this.core.record(tx, r, "PROOF_ATTEMPT", p.id, {
          attempt: p.attempts + 1,
        });
        return p;
      },
      "personal",
    );
    const u = await this.core.db.user.findFirst({
        where: {
          id: r.actor.id,
          schoolId: r.actor.schoolId,
          active: true,
          securityVersion: r.actor.securityVersion,
        },
        select: { passwordHash: true, totpEncrypted: true, totpCounter: true },
      }),
      a = await securityAccess(this.core.db, r.actor),
      policy = await securityPolicy(this.core.db, r.actor.schoolId);
    const mfa =
      a.mfa ||
      (policy.teacherMfa && ["TEACHER", "HOMEROOM"].includes(a.key)) ||
      !!u?.totpEncrypted;
    const passwordValid =
      !!u &&
      (b.password ? await argon2.verify(u.passwordHash, b.password) : mfa);
    const delta =
      mfa && u?.totpEncrypted && b.code
        ? totp(decrypt(u.totpEncrypted)).validate({
            token: b.code,
            timestamp: Date.now(),
            window: 1,
          })
        : null;
    if (!passwordValid || (mfa && delta === null)) {
      await this.core.run(
        r,
        (tx) =>
          this.core.record(tx, r, "PROOF_DENIED", challenge.id, {
            reason: "INVALID_PROOF",
          }),
        "personal",
      );
      throw new SecurityError("Qayta tasdiq ma’lumotlari noto‘g‘ri.", 403);
    }
    return this.core.run(
      r,
      async (tx) => {
        const current = await tx.user.findFirst({
          where: {
            id: r.actor.id,
            active: true,
            securityVersion: r.actor.securityVersion,
          },
          select: { passwordHash: true, totpEncrypted: true },
        });
        if (
          !current ||
          current.passwordHash !== u!.passwordHash ||
          current.totpEncrypted !== u!.totpEncrypted
        )
          throw new SecurityError("Hisob o‘zgargan. Qayta kiring.", 409);
        if (mfa) {
          const counter = BigInt(Math.floor(Date.now() / 30000) + delta!),
            updated = await tx.user.updateMany({
              where: {
                id: r.actor.id,
                securityVersion: r.actor.securityVersion,
                OR: [{ totpCounter: null }, { totpCounter: { lt: counter } }],
              },
              data: { totpCounter: counter },
            });
          if (updated.count !== 1)
            throw new SecurityError(
              "Kod ishlatilgan. Keyingi kodni kiriting.",
              403,
            );
        }
        const row = await tx.securityProof.updateMany({
          where: {
            id: challenge.id,
            sessionId: r.sessionId,
            authorizedAt: null,
            consumedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: {
            authorizedAt: new Date(),
            ...(challenge.purpose === "FINANCE_READ"
              ? { expiresAt: new Date(Date.now() + 30 * 60000) }
              : {}),
          },
        });
        if (row.count !== 1)
          throw new SecurityError("Tasdiq holati o‘zgargan.", 409);
        await this.core.record(tx, r, "PROOF_AUTHORIZED", challenge.id, {
          purpose: challenge.purpose,
        });
        return { proofId: challenge.id };
      },
      "personal",
    );
  }
  async loginHistory(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(r, async (tx, a) => {
      if (!a.manage && !a.deputy) throw new ForbiddenException();
      const from = new Date(Date.now() - 7 * 86400000),
        users = await tx.user.findMany({
          where: { schoolId: r.actor.schoolId },
          select: { id: true },
        }),
        where = {
          actorId: { in: users.map((u) => u.id) },
          action: {
            in: ["LOGIN", "LOGIN_DENIED", "RECOVERY_LOGIN", "MFA_ENABLED"],
          },
          createdAt: { gte: from },
        };
      const [events, total, all] = await Promise.all([
        tx.auditEvent.findMany({
          where,
          select: { id: true, createdAt: true, actorName: true, action: true },
          orderBy: { sequence: "desc" },
          take: 25,
          skip: (q.page - 1) * 25,
        }),
        tx.auditEvent.count({ where }),
        tx.auditEvent.findMany({
          where: { ...where, action: "LOGIN_DENIED" },
          select: { createdAt: true },
          take: 10001,
        }),
      ]);
      if (all.length > 10000)
        throw new SecurityError("Tarix hajmi katta.", 413);
      const meta = await tx.securityAuditMeta.findMany({
          where: {
            schoolId: r.actor.schoolId,
            auditId: { in: events.map((x) => x.id) },
          },
        }),
        day = (d: Date) =>
          new Intl.DateTimeFormat("sv-SE", {
            timeZone: "Asia/Tashkent",
          }).format(d),
        charts = Array.from({ length: 7 }, (_, i) => {
          const date = day(new Date(Date.now() - (6 - i) * 86400000));
          return {
            day: date,
            count: all.filter((x) => day(x.createdAt) === date).length,
          };
        });
      await this.core.record(tx, r, "LOGIN_HISTORY_VIEWED", r.actor.schoolId, {
        count: events.length,
      });
      return {
        items: events.map((x) => ({
          ...x,
          ip:
            meta.find((m) => m.auditId === x.id)?.ipMasked ?? "Qayd etilmagan",
          device:
            meta.find((m) => m.auditId === x.id)?.device ?? "Qayd etilmagan",
          result: x.action === "LOGIN_DENIED" ? "DENIED" : "SUCCESS",
        })),
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        charts,
        metrics: [
          { label: "Kirishlar (7 kun)", value: total },
          { label: "Muvaffaqiyatsiz", value: all.length, tone: "amber" },
          { label: "Kuzatuv davri", value: "7 kun" },
        ],
      };
    });
  }
  async list(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(r, async (tx, a) => {
      if (!a.manage && !a.deputy) throw new ForbiddenException();
      const policy = await securityPolicy(tx, r.actor.schoolId),
        now = new Date(),
        sessions = await tx.session.findMany({
          where: {
            user: { schoolId: r.actor.schoolId },
            expiresAt: { gt: now },
          },
          select: {
            id: true,
            userId: true,
            device: true,
            ipMasked: true,
            ipHash: true,
            createdAt: true,
            lastSeenAt: true,
            expiresAt: true,
            securityVersion: true,
            user: {
              select: {
                id: true,
                name: true,
                role: true,
                active: true,
                securityVersion: true,
                staff: {
                  select: {
                    kind: true,
                    staffType: true,
                    homeroomClasses: {
                      where: { active: true },
                      select: { id: true },
                      take: 1,
                    },
                  },
                },
              },
            },
          },
          take: 10001,
          orderBy: { lastSeenAt: "desc" },
        });
      if (sessions.length > 10000)
        throw new SecurityError("Sessiyalar ro‘yxati katta.", 413);
      const [assigned, roles] = await Promise.all([
        tx.securityAssignment.findMany({
          where: {
            schoolId: r.actor.schoolId,
            userId: { in: sessions.map((x) => x.userId) },
            revokedAt: null,
            from: { lte: now },
            OR: [{ until: null }, { until: { gt: now } }],
          },
          take: 10001,
        }),
        tx.securityRole.findMany({
          where: { schoolId: r.actor.schoolId },
          take: 101,
        }),
      ]);
      if (assigned.length > 10000 || roles.length > 100)
        throw new SecurityError("Huquqlar soni katta.", 413);
      const roleMap = new Map(roles.map((x) => [x.id, x])),
        assignmentMap = new Map(assigned.map((x) => [x.userId, x]));
      const rows: any[] = [];
      for (const s of sessions) {
        const user = s.user,
          p = user.staff,
          base = ["DIRECTOR", "ACCOUNTANT", "PARENT", "STUDENT"].includes(
            user.role,
          )
            ? user.role
            : p?.kind === "TEACHER"
              ? p.homeroomClasses.length
                ? "HOMEROOM"
                : "TEACHER"
              : ["OIBDO", "MMIBDO"].includes(p?.staffType ?? "")
                ? "DEPUTY"
                : p?.staffType === "CASHIER"
                  ? "CASHIER"
                  : "LIMITED",
          chosen = roleMap.get(assignmentMap.get(user.id)?.roleId ?? ""),
          key =
            chosen && ["ADMIN", "AUDITOR", base].includes(chosen.base)
              ? chosen.base
              : base,
          access = {
            key,
            name:
              chosen?.name ??
              securityRoles[key as keyof typeof securityRoles]?.[0] ??
              key,
          },
          idle = ["ACCOUNTANT", "CASHIER"].includes(key)
            ? policy.financeIdleMinutes
            : policy.idleMinutes;
        if (
          !s.user.active ||
          s.securityVersion !== s.user.securityVersion ||
          s.lastSeenAt <= new Date(now.getTime() - idle * 60000)
        )
          continue;
        rows.push({
          id: s.id,
          userId: s.userId,
          name: s.user.name,
          role: access.name,
          roleKey: access.key,
          device: s.device,
          ip: s.ipMasked ?? "Qayd etilmagan",
          city: "Aniqlanmagan",
          createdAt: s.createdAt,
          lastSeenAt: s.lastSeenAt,
          expiresAt: s.expiresAt,
          current: s.id === r.sessionId,
          version: s.user.securityVersion,
          finance: ["ACCOUNTANT", "CASHIER"].includes(access.key),
        });
      }
      let items = rows;
      if (q.search)
        items = items.filter((x) =>
          x.name.toLowerCase().includes(q.search!.toLowerCase()),
        );
      if (q.role) items = items.filter((x) => x.roleKey === q.role);
      if (q.userId) items = items.filter((x) => x.userId === q.userId);
      const total = items.length;
      return {
        items: items.slice((q.page - 1) * 25, q.page * 25),
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        metrics: [
          { label: "Faol sessiyalar", value: rows.length },
          {
            label: "Bir nechta qurilma",
            value: new Set(
              rows
                .filter(
                  (x) => rows.filter((y) => x.userId === y.userId).length > 1,
                )
                .map((x) => x.userId),
            ).size,
            tone: "amber",
          },
          {
            label: "Moliya rollari",
            value: rows.filter((x) => x.finance).length,
          },
          {
            label: "Eng uzun sessiya",
            value: rows.length
              ? Math.max(
                  ...rows.map((x) =>
                    Math.floor((now.getTime() - x.createdAt.getTime()) / 60000),
                  ),
                ) + " daqiqa"
              : "—",
          },
        ],
        policy,
      };
    });
  }
  async revoke(r: AuthRequest, id: string, b: D.SecurityVersion) {
    const s = await this.core.db.session.findFirst({
      where: { id, user: { schoolId: r.actor.schoolId } },
      select: { userId: true },
    });
    if (!s) throw new NotFoundException();
    return this.core.run(
      r,
      async (tx, a) => {
        if (!a.manage) throw new ForbiddenException();
        const u = await this.core.target(tx, r, s.userId);
        if (u.role === "DIRECTOR" && !a.director)
          throw new ForbiddenException();
        if (u.securityVersion !== b.version)
          throw new SecurityError("Hisob o‘zgargan.", 409);
        const d = await tx.session.deleteMany({
          where: { id, userId: s.userId },
        });
        if (!d.count) throw new SecurityError("Sessiya tugagan.", 409);
        await this.core.record(
          tx,
          r,
          "SESSION_REVOKED",
          id,
          { userId: s.userId },
          b.reason,
        );
        return { ok: true, current: id === r.sessionId };
      },
      "manage",
      [s.userId],
    );
  }
  async revokeAll(r: AuthRequest, b: D.SecurityReason) {
    return this.core.run(
      r,
      async (tx) => {
        const result = await tx.session.deleteMany({
          where: {
            user: { schoolId: r.actor.schoolId },
            id: { not: r.sessionId },
          },
        });
        await this.core.record(
          tx,
          r,
          "SESSIONS_REVOKED",
          r.actor.schoolId,
          { count: result.count, exceptCurrent: true },
          b.reason,
        );
        return { count: result.count };
      },
      "director",
    );
  }
  devices(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(
      r,
      async (tx, a) => {
        const where = {
            schoolId: r.actor.schoolId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            ...(!a.manage
              ? { userId: r.actor.id }
              : q.userId
                ? { userId: q.userId }
                : {}),
          },
          [rows, total] = await Promise.all([
            tx.securityDevice.findMany({
              where,
              select: {
                id: true,
                userId: true,
                label: true,
                createdAt: true,
                lastUsedAt: true,
                expiresAt: true,
              },
              take: 25,
              skip: (q.page - 1) * 25,
              orderBy: { lastUsedAt: "desc" },
            }),
            tx.securityDevice.count({ where }),
          ]);
        const users = await tx.user.findMany({
          where: {
            schoolId: r.actor.schoolId,
            id: { in: rows.map((x) => x.userId) },
          },
          select: { id: true, name: true },
        });
        return {
          items: rows.map((x) => ({
            ...x,
            name: users.find((u) => u.id === x.userId)?.name ?? "Hisob",
          })),
          total,
          page: q.page,
          hasNext: q.page * 25 < total,
          metrics: [
            { label: "Ishonchli qurilmalar", value: total },
            { label: "Amal qilish muddati", value: "30 kun" },
            {
              label: "Moliya va yuqori rollar",
              value: "Eslab qolinmaydi",
              tone: "green",
            },
          ],
        };
      },
      "personal",
    );
  }
  deviceRevoke(r: AuthRequest, id: string, b: D.SecurityReason) {
    return this.core.run(
      r,
      async (tx, a) => {
        const d = await tx.securityDevice.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            ...(!a.manage ? { userId: r.actor.id } : {}),
          },
        });
        if (!d) throw new NotFoundException();
        await tx.securityDevice.update({
          where: { id },
          data: { revokedAt: new Date() },
        });
        await this.core.record(
          tx,
          r,
          "DEVICE_REVOKED",
          id,
          { userId: d.userId },
          b.reason,
        );
        return { ok: true };
      },
      "personal",
    );
  }
  policy(r: AuthRequest) {
    return this.core.run(
      r,
      async (tx) => ({
        ...(await securityPolicy(tx, r.actor.schoolId)),
        mfaRoles: ["DIRECTOR", "DEPUTY", "ACCOUNTANT", "CASHIER", "ADMIN"],
        retentionYears: 10,
        login: "PHONE_OR_LOGIN_PASSWORD",
        phoneReveal: "DEPUTY_ONLY",
        secondApprover: "DEPUTY",
        smsLogin: false,
      }),
      "director",
    );
  }
  savePolicy(r: AuthRequest, b: D.SecurityPolicyBody) {
    return this.core.run(
      r,
      async (tx) => {
        const old = await securityPolicy(tx, r.actor.schoolId);
        if (old.version !== b.version)
          throw new SecurityError("Siyosat yangilangan.", 409);
        if (!b.watermark)
          throw new SecurityError("Moliya suv belgisi majburiy.");
        const { reason, version, ...data } = b;
        const row = await tx.securityPolicy.upsert({
          where: { schoolId: r.actor.schoolId },
          create: { schoolId: r.actor.schoolId, ...data, version: 1 },
          update: { ...data, version: { increment: 1 } },
        });
        await tx.session.deleteMany({
          where: {
            user: { schoolId: r.actor.schoolId },
            id: { not: r.sessionId },
          },
        });
        const currentSession = await tx.session.findUnique({
          where: { id: r.sessionId },
          select: { createdAt: true, expiresAt: true },
        });
        if (currentSession) {
          const cap = new Date(
            currentSession.createdAt.getTime() + b.absoluteHours * 3600000,
          );
          if (cap < currentSession.expiresAt)
            await tx.session.update({
              where: { id: r.sessionId },
              data: { expiresAt: cap },
            });
        }
        await this.core.record(
          tx,
          r,
          "POLICY_CHANGED",
          r.actor.schoolId,
          { ...data, version: row.version, sessionsRevoked: true },
          reason,
          old,
        );
        return row;
      },
      "director",
    );
  }
  emergency(r: AuthRequest, b: D.SecurityEmergency) {
    return this.core.run(
      r,
      async (tx) => {
        const old = await securityPolicy(tx, r.actor.schoolId);
        if (old.version !== b.version)
          throw new SecurityError("Siyosat yangilangan.", 409);
        const data = {
          emergency: b.enabled,
          emergencyBy: b.enabled ? r.actor.id : null,
          emergencyAt: b.enabled ? new Date() : null,
          emergencyReason: b.enabled ? b.reason : null,
        };
        const row = await tx.securityPolicy.upsert({
          where: { schoolId: r.actor.schoolId },
          create: { schoolId: r.actor.schoolId, ...data, version: 1 },
          update: { ...data, version: { increment: 1 } },
        });
        const revoked = b.enabled
          ? await tx.session.deleteMany({
              where: {
                user: { schoolId: r.actor.schoolId },
                id: { not: r.sessionId },
              },
            })
          : { count: 0 };
        if (b.enabled) {
          const alert = await tx.securityAlert.create({
            data: {
              schoolId: r.actor.schoolId,
              userId: r.actor.id,
              key: "EMERGENCY:" + r.actor.schoolId + ":" + row.version,
              kind: "EMERGENCY",
              severity: "HIGH",
              summary: "Direktor xavfsizlik rejimini yoqdi",
              evidence: {
                sessionsRevoked: revoked.count,
                policyVersion: row.version,
              },
            },
          });
          await this.core.record(
            tx,
            r,
            "ALERT_DETECTED",
            alert.id,
            { kind: "EMERGENCY" },
            b.reason,
          );
        }
        await this.core.record(
          tx,
          r,
          "EMERGENCY_CHANGED",
          r.actor.schoolId,
          { enabled: b.enabled, revoked: revoked.count },
          b.reason,
        );
        return {
          enabled: b.enabled,
          version: row.version,
          revoked: revoked.count,
        };
      },
      "director",
    );
  }
  async detect(r: AuthRequest) {
    return this.core.run(
      r,
      async (tx) => {
        const since = new Date(Date.now() - 86400000),
          failed = await tx.auditEvent.groupBy({
            by: ["actorId"],
            where: {
              action: "LOGIN_DENIED",
              createdAt: { gte: since },
              actorId: { not: null },
            },
            _count: true,
          }),
          users = await tx.user.findMany({
            where: {
              schoolId: r.actor.schoolId,
              id: { in: failed.flatMap((f) => (f.actorId ? [f.actorId] : [])) },
            },
            select: { id: true },
          });
        for (const f of failed.filter(
          (f) => f._count >= 5 && users.some((u) => u.id === f.actorId),
        )) {
          const key =
            "LOGIN_FAILURES:" +
            f.actorId +
            ":" +
            new Date().toISOString().slice(0, 10);
          if (await tx.securityAlert.findUnique({ where: { key } })) continue;
          const alert = await tx.securityAlert.create({
            data: {
              schoolId: r.actor.schoolId,
              userId: f.actorId,
              key,
              kind: "LOGIN_FAILURES",
              severity: "HIGH",
              summary: "Bir kunda kamida 5 ta muvaffaqiyatsiz kirish",
              evidence: { count: f._count },
            },
          });
          await this.core.record(tx, r, "ALERT_DETECTED", alert.id, {
            kind: alert.kind,
          });
        }
        const schoolUsers = await tx.user.findMany({
            where: { schoolId: r.actor.schoolId },
            select: { id: true },
          }),
          views = await tx.auditEvent.groupBy({
            by: ["actorId"],
            where: {
              action: "SECURITY_PRIVATE_VIEW",
              createdAt: { gte: new Date(Date.now() - 3600000) },
              actorId: { in: schoolUsers.map((u) => u.id) },
            },
            _count: true,
          });
        for (const item of views.filter((x) => x._count >= 100)) {
          const key =
            "PRIVATE_VOLUME:" +
            item.actorId +
            ":" +
            new Date().toISOString().slice(0, 13);
          if (await tx.securityAlert.findUnique({ where: { key } })) continue;
          const alert = await tx.securityAlert.create({
            data: {
              schoolId: r.actor.schoolId,
              userId: item.actorId,
              key,
              kind: "PRIVATE_VOLUME",
              severity: "HIGH",
              summary: "Bir soatda kamida 100 ta maxfiy karta ochildi",
              evidence: { count: item._count },
            },
          });
          await this.core.record(tx, r, "ALERT_DETECTED", alert.id, {
            kind: alert.kind,
          });
        }
        const sessions = await tx.session.findMany({
          where: {
            user: { schoolId: r.actor.schoolId, active: true },
            expiresAt: { gt: new Date() },
            lastSeenAt: { gte: new Date(Date.now() - 15 * 60000) },
            ipHash: { not: null },
          },
          select: {
            userId: true,
            securityVersion: true,
            ipHash: true,
            user: { select: { securityVersion: true } },
          },
          take: 10001,
        });
        if (sessions.length > 10000)
          throw new SecurityError("Sessiyalar ro‘yxati katta.", 413);
        const networks = new Map<string, Set<string>>();
        for (const session of sessions)
          if (session.securityVersion === session.user.securityVersion) {
            const set = networks.get(session.userId) ?? new Set<string>();
            set.add(session.ipHash!);
            networks.set(session.userId, set);
          }
        for (const [userId, ips] of networks)
          if (ips.size > 1) {
            const key =
              "MULTIPLE_NETWORKS:" +
              userId +
              ":" +
              new Date().toISOString().slice(0, 10);
            if (await tx.securityAlert.findUnique({ where: { key } })) continue;
            const alert = await tx.securityAlert.create({
              data: {
                schoolId: r.actor.schoolId,
                userId,
                key,
                kind: "MULTIPLE_NETWORKS",
                severity: "MEDIUM",
                summary: "Bir vaqtda turli tarmoqlardan ishlash",
                evidence: { networks: ips.size },
              },
            });
            await this.core.record(tx, r, "ALERT_DETECTED", alert.id, {
              kind: alert.kind,
            });
          }
        return { ok: true };
      },
      "review",
    );
  }
  async alerts(r: AuthRequest, q: D.SecurityQuery) {
    await this.detect(r);
    return this.core.run(
      r,
      async (tx) => {
        const all = await tx.securityAlert.findMany({
          where: { schoolId: r.actor.schoolId },
          take: 1001,
          orderBy: { createdAt: "desc" },
        });
        if (all.length > 1000)
          throw new SecurityError("Ogohlantirishlar soni katta.", 413);
        const users = await tx.user.findMany({
          where: {
            schoolId: r.actor.schoolId,
            id: { in: all.flatMap((x) => (x.userId ? [x.userId] : [])) },
          },
          select: { id: true, name: true },
        });
        const rows = all.filter(
          (x) => !q.tab || q.tab === "all" || x.state === q.tab,
        );
        return {
          items: rows
            .slice((q.page - 1) * 25, q.page * 25)
            .map(({ evidence, key, ...x }) => ({
              ...x,
              name: users.find((u) => u.id === x.userId)?.name ?? "Tizim",
              evidence,
            })),
          total: rows.length,
          page: q.page,
          hasNext: q.page * 25 < rows.length,
          metrics: [
            {
              label: "Yangi",
              value: all.filter((x) => x.state === "NEW").length,
              tone: "red",
            },
            {
              label: "Tekshirilmoqda",
              value: all.filter((x) => x.state === "INVESTIGATING").length,
              tone: "amber",
            },
            {
              label: "Hal qilindi",
              value: all.filter((x) => x.state === "RESOLVED").length,
              tone: "green",
            },
            {
              label: "Yolg‘on deb belgilangan",
              value: all.filter((x) => x.state === "FALSE_POSITIVE").length,
            },
          ],
        };
      },
      "review",
    );
  }
  alertState(r: AuthRequest, id: string, b: D.SecurityAlertBody) {
    return this.core.run(
      r,
      async (tx) => {
        const row = await tx.securityAlert.findFirst({
          where: { id, schoolId: r.actor.schoolId, version: b.version },
        });
        if (!row) throw new SecurityError("Ogohlantirish o‘zgargan.", 409);
        await tx.securityAlert.update({
          where: { id },
          data: {
            state: b.state,
            reviewerId: r.actor.id,
            reason: b.reason,
            version: { increment: 1 },
          },
        });
        await this.core.record(
          tx,
          r,
          "ALERT_REVIEWED",
          id,
          { state: b.state },
          b.reason,
        );
        return { ok: true };
      },
      "review",
    );
  }
}
