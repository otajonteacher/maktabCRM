import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Transform } from "class-transformer";
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from "class-validator";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import type { Response } from "express";
import { AuthRequest, Director } from "./security";
import { SecurityCore, SecurityError } from "./security-core";
import {
  StaffLoginCreate,
  StaffLoginQuery,
  StaffLoginSelection,
} from "./staff-logins";
import { StaffHubService } from "./staff-hub";
import { temporaryPassword } from "./staff-credentials";
import { UsersService } from "./users";
import { canonical, digest, encrypt, decrypt } from "./crypto";
import { config } from "./config";
import { staffPrintPdf } from "./staff-print";
import { dateOnly, schoolToday } from "./student-rules";
import { securityWatermark } from "./security-context";

type Tx = Prisma.TransactionClient;
type Card = {
  id: string;
  profileId: string;
  employeeNo: string;
  position: string;
  name: string;
  login: string;
  password: string;
  version: number;
};
type Stored = { cards: Card[]; fingerprint: string; skipped: number };
type Package = { id: string; encrypted: string; expiresAt: Date };
const select = {
  id: true,
  studentNo: true,
  firstName: true,
  lastName: true,
  middleName: true,
  status: true,
  version: true,
  userId: true,
  user: {
    select: {
      id: true,
      active: true,
      role: true,
      mustChangePassword: true,
      securityVersion: true,
      login: true,
    },
  },
} as const;
type Pupil = Prisma.StudentGetPayload<{ select: typeof select }>;
const eligibleStatus = ["ACTIVE", "PROBATION"];
const name = (p: Pupil) =>
  [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
const uuidList = (ids: string[]) =>
  Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));

const accountStates = ["NONE", "ACTIVE", "BLOCKED"] as const;
class StudentLoginQuery extends StaffLoginQuery {
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional() @IsIn(accountStates) state?: (typeof accountStates)[number];
  @IsOptional() @IsUUID() pupil?: string;
}
class StudentLoginSelection extends StaffLoginSelection {
  @IsOptional() @IsBoolean() createOnly?: boolean;
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional() @Matches(/^[a-f0-9]{64}$/) roster?: string;
}
class StudentLoginCreate extends StaffLoginCreate {
  @IsOptional() @IsBoolean() createOnly?: boolean;
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional() @Matches(/^[a-f0-9]{64}$/) roster?: string;
}
class StudentPasswordReset {
  @IsUUID() requestKey!: string;
  @IsInt() @Min(0) version!: number;
  @Transform(({ value }) => typeof value === "string" ? value.trim() : value)
  @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}

@Injectable()
export class StudentLogins implements OnModuleInit, OnModuleDestroy {
  private sweeper?: ReturnType<typeof setInterval>;
  onModuleInit() {
    this.sweeper = setInterval(() => {
      void this.core.db
        .$executeRaw`SELECT public.student_purge_packages()`.catch(() => {});
    }, 60_000);
    this.sweeper.unref();
  }
  onModuleDestroy() {
    clearInterval(this.sweeper);
  }
  constructor(
    private readonly core: SecurityCore,
    private readonly hub: StaffHubService,
    private readonly users: UsersService,
  ) {}
  private asDirector(r: AuthRequest) {
    if (r.actor.role !== "DIRECTOR") throw new ForbiddenException();
  }
  private async states(tx: Tx, r: AuthRequest, rows: Pupil[]) {
    if (!rows.length) return [];
    const ids = rows.flatMap((p) => (p.userId ? [p.userId] : []));
    const timings = ids.length
      ? await tx.$queryRaw<
          {
            userId: string;
            temporaryExpiresAt: Date | null;
            studentClaimedAt: Date | null;
          }[]
        >`
      SELECT "userId","temporaryExpiresAt","studentClaimedAt" FROM "StaffAccountSecurity" WHERE "schoolId"=${r.actor.schoolId} AND "userId" IN (${uuidList(ids)})`
      : [];
    const records = new Map(timings.map((t) => [t.userId, t]));
    const taken = await tx.user.findMany({
      where: {
        OR: rows.map((p) => ({
          login: { equals: p.studentNo, mode: "insensitive" },
        })),
      },
      select: { login: true },
      take: rows.length + 1,
    });
    const used = new Set(taken.map((u) => u.login.toLowerCase()));
    const seen = new Set<string>(),
      duplicates = new Set<string>();
    for (const p of rows) {
      const login = p.studentNo.toLowerCase();
      if (seen.has(login)) duplicates.add(login);
      seen.add(login);
    }
    return rows.map((p) => {
      const login = p.studentNo.toLowerCase(),
        issued = p.userId ? records.get(p.userId) : null;
      const replace = !!(
        p.user?.active &&
        p.user.mustChangePassword &&
        p.user.login === login &&
        issued?.temporaryExpiresAt &&
        (issued.studentClaimedAt || issued.temporaryExpiresAt <= new Date())
      );
      const action =
        !eligibleStatus.includes(p.status) || duplicates.has(login)
          ? "SKIP"
          : p.userId
            ? replace
              ? "CONVERT"
              : "SKIP"
            : used.has(login)
              ? "SKIP"
              : "CREATE";
      return {
        p,
        item: {
          id: p.id,
          name: name(p),
          employeeNo: p.studentNo,
          position: "O‘quvchi",
          action,
          state: !eligibleStatus.includes(p.status)
            ? "INACTIVE"
            : p.user && !p.user.active
              ? "BLOCKED"
              : p.userId
                ? "ACTIVE"
                : "NONE",
          login: p.user?.login ?? login,
          resetVersion: p.user?.active && p.user.role === "STUDENT" ? p.user.securityVersion : null,
        },
      };
    });
  }
  classes(r: AuthRequest) {
    this.asDirector(r);
    const today = dateOnly(schoolToday());
    return this.core.run(r, tx => tx.schoolClass.findMany({
      where: { schoolId: r.actor.schoolId, active: true, academicYear: {
        status: "ACTIVE", startDate: { lte: today }, endDate: { gte: today },
      } },
      select: { id: true, code: true, academicYear: { select: { id: true, name: true } } },
      orderBy: [{ grade: "asc" }, { label: "asc" }, { code: "asc" }],
    }), "director");
  }
  private async classRoster(tx: Tx, r: AuthRequest, classId: string) {
    const schoolId = r.actor.schoolId, today = dateOnly(schoolToday());
    const scoped = await tx.schoolClass.findFirst({ where: { id: classId, schoolId, active: true,
      academicYear: { status: "ACTIVE", startDate: { lte: today }, endDate: { gte: today } },
    }, select: { id: true } });
    if (!scoped) throw new NotFoundException();
    const rows = await tx.classEnrollment.findMany({
      where: { schoolId, classId, startDate: { lte: today }, endDate: { gt: today },
        student: { status: { in: ["ACTIVE", "PROBATION"] } } },
      select: { id: true, studentId: true }, orderBy: { id: "asc" },
    });
    return { ids: [...new Set(rows.map(row => row.studentId))], roster: digest(canonical(rows)) };
  }
  roster(r: AuthRequest, classId: string) {
    this.asDirector(r);
    return this.core.run(r, tx => this.classRoster(tx, r, classId), "director");
  }
  directory(r: AuthRequest, q: StudentLoginQuery) {
    this.asDirector(r);
    return this.core.run(
      r,
      async (tx) => {
        const today = dateOnly(schoolToday());
        const roster = q.classId ? await this.classRoster(tx, r, q.classId) : null;
        const where: Prisma.StudentWhereInput = {
          schoolId: r.actor.schoolId,
          status: { in: ["ACTIVE", "PROBATION"] },
          ...(roster ? { id: { in: roster.ids } } : q.pupil ? { id: q.pupil } : {}),
          ...(q.state === "NONE" ? { userId: null } :
            q.state ? { user: { is: { active: q.state === "ACTIVE" } } } : {}),
          ...(q.search
            ? {
                OR: ["firstName", "lastName", "studentNo"].map((k) => ({
                  [k]: { contains: q.search, mode: "insensitive" },
                })),
              }
            : {}),
        };
        const [rows, total] = await Promise.all([
          tx.student.findMany({
            where,
            select: { ...select, enrollments: {
              where: { schoolId: r.actor.schoolId, startDate: { lte: today }, endDate: { gt: today } },
              orderBy: [{ startDate: "desc" }, { id: "asc" }], take: 1,
              select: { schoolClass: { select: { code: true } } },
            } },
            orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
            skip: (q.page - 1) * 25,
            take: 25,
          }),
          tx.student.count({ where }),
        ]);
        const classes = new Map(rows.map(p => [p.id, p.enrollments[0]?.schoolClass.code ?? null]));
        return {
          items: (await this.states(tx, r, rows)).map(({ item }) => ({ ...item, classCode: classes.get(item.id) })),
          page: q.page,
          total,
          hasNext: q.page * 25 < total,
        };
      },
      "director",
    );
  }
  private async selected(tx: Tx, r: AuthRequest, selection: StudentLoginSelection) {
    const { ids, classId, roster } = selection;
    if (Boolean(classId) !== Boolean(roster)) throw new SecurityError("Sinf tanlovini yangilang.", 400);
    if (classId) {
      const current = await this.classRoster(tx, r, classId);
      const members = new Set(current.ids);
      if (current.roster !== roster || ids.some(id => !members.has(id)))
        throw new SecurityError("Sinf ro‘yxati o‘zgargan. Tanlovni yangilang.", 409);
    }
    const rows = await tx.student.findMany({
      where: { schoolId: r.actor.schoolId, id: { in: ids } },
      select,
      orderBy: { id: "asc" },
    });
    if (rows.length !== ids.length) throw new NotFoundException();
    const items = await this.states(tx, r, rows);
    if (classId || selection.createOnly) {
      for (const { item } of items) {
        if (item.action === "CONVERT") item.action = "SKIP";
      }
    }
    return {
      items,
      snapshot: digest(
        canonical(
          items.map(({ p, item }) => ({
            id: p.id,
            version: p.version,
            account: p.userId,
            accountVersion: p.user?.securityVersion,
            action: item.action,
            login: item.login,
            status: p.status,
          })),
        ),
      ),
    };
  }
  preview(r: AuthRequest, b: StudentLoginSelection) {
    this.asDirector(r);
    return this.core.run(
      r,
      async (tx) => {
        const state = await this.selected(tx, r, b),
          items = state.items.map((x) => x.item);
        return {
          snapshot: state.snapshot,
          items,
          create: items.filter((p) => p.action === "CREATE").length,
          convert: items.filter((p) => p.action === "CONVERT").length,
          skipped: items.filter((p) => p.action === "SKIP").length,
        };
      },
      "director",
    );
  }
  private async existing(
    tx: Tx,
    r: AuthRequest,
    key: string,
    fingerprint: string,
  ) {
    const [row] = await tx.$queryRaw<
      Package[]
    >`SELECT id,encrypted,"expiresAt" FROM "StudentCredentialPackage"
      WHERE "schoolId"=${r.actor.schoolId} AND "ownerId"=${r.actor.id}::uuid AND "requestKey"=${key}::uuid
      AND "sessionId"=${r.sessionId}::uuid AND "ownerVersion"=${r.actor.securityVersion}`;
    if (!row) return null;
    const value = JSON.parse(decrypt(row.encrypted)) as Stored;
    if (value.fingerprint !== fingerprint || row.expiresAt <= new Date())
      throw new SecurityError("Paket qayta ishlatib bo‘lmaydi.", 409);
    return {
      id: row.id,
      count: value.cards.length,
      expiresAt: row.expiresAt,
      replayed: true,
    };
  }
  create(r: AuthRequest, b: StudentLoginCreate) {
    this.asDirector(r);
    return this.users.hashWork(r, async () => {
      const fingerprint = digest(
        canonical({ ids: [...b.ids].sort(), snapshot: b.snapshot, classId: b.classId, roster: b.roster, createOnly: b.createOnly }),
      );
      const prepare = await this.core.run(
        r,
        async (tx) => {
          const repeat = await this.existing(tx, r, b.requestKey, fingerprint);
          if (repeat) return { repeat, ids: [] };
          const s = await this.selected(tx, r, b);
          if (s.snapshot !== b.snapshot)
            throw new SecurityError(
              "O‘quvchilar holati o‘zgargan. Qayta tekshiring.",
              409,
            );
          return {
            repeat: null,
            ids: s.items
              .filter((x) => x.item.action !== "SKIP")
              .map((x) => x.p.id),
          };
        },
        "director",
      );
      if (prepare.repeat) return prepare.repeat;
      if (!prepare.ids.length)
        throw new SecurityError(
          "Login kartasi beriladigan o‘quvchi topilmadi.",
          409,
        );
      const secrets = new Map<string, { password: string; hash: string }>();
      for (let start = 0; start < prepare.ids.length; start += 3) {
        await Promise.all(
          prepare.ids.slice(start, start + 3).map(async (id) => {
            secrets.set(id, await this.newSecret());
          }),
        );
      }
      return this.core.run(
        r,
        async (tx) => {
          const repeat = await this.existing(tx, r, b.requestKey, fingerprint);
          if (repeat) return repeat;
          const s = await this.selected(tx, r, b);
          if (s.snapshot !== b.snapshot)
            throw new SecurityError(
              "O‘quvchilar holati o‘zgargan. Qayta tekshiring.",
              409,
            );
          const cards: Card[] = [];
          for (const { p, item } of s.items) {
            if (item.action === "SKIP") continue;
            const secret = secrets.get(p.id)!;
            const [account] = await tx.$queryRaw<
              { userId: string; version: number }[]
            >`SELECT * FROM public.student_issue_credential(
            ${r.actor.id}::uuid,${r.sessionId}::uuid,${p.id}::uuid,${randomUUID()}::uuid,${secret.hash})`;
            await this.core.journal.record(
              tx,
              r,
              item.action === "CREATE"
                ? "USER_CREATED"
                : "USER_SECURITY_CHANGED",
              account.userId,
              {
                profileId: p.id,
                role: "STUDENT",
                method: "STUDENT_LOGIN_CARD",
                version: account.version,
              },
              undefined,
              "O‘quvchiga vaqtinchalik parol berildi",
            );
            cards.push({
              id: account.userId,
              profileId: p.id,
              employeeNo: p.studentNo,
              position: "O‘quvchi",
              name: item.name,
              login: item.login,
              password: secret.password,
              version: account.version,
            });
          }
          return this.storePackage(tx, r, b.requestKey, { cards, fingerprint, skipped: b.ids.length - cards.length });
        },
        "director",
      );
    });
  }
  private async newSecret() {
    const password = temporaryPassword();
    return { password, hash: await argon2.hash(password, {
      type: argon2.argon2id, memoryCost: 65536, timeCost: 3,
    }) };
  }
  private async storePackage(tx: Tx, r: AuthRequest, key: string, value: Stored) {
    const id = randomUUID(), expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const encrypted = encrypt(JSON.stringify(value));
    await tx.$executeRaw`SELECT public.student_purge_packages()`;
    await tx.$executeRaw`INSERT INTO "StudentCredentialPackage"(id,"schoolId","ownerId","ownerVersion","sessionId","requestKey",encrypted,"expiresAt")
      VALUES(${id}::uuid,${r.actor.schoolId},${r.actor.id}::uuid,${r.actor.securityVersion},${r.sessionId}::uuid,${key}::uuid,${encrypted},${expiresAt})`;
    await this.core.record(tx, r, "STUDENT_CARDS_CREATED", id, {
      count: value.cards.length, skipped: value.skipped,
    });
    return { id, count: value.cards.length, expiresAt };
  }
  reset(r: AuthRequest, id: string, b: StudentPasswordReset) {
    this.asDirector(r);
    return this.users.hashWork(r, async () => {
      const fingerprint = digest(canonical({ reset: id, version: b.version, reason: b.reason }));
      const prepare = async (tx: Tx) => {
        const repeat = await this.existing(tx, r, b.requestKey, fingerprint);
        if (repeat) return { repeat, pupil: null };
        const pupil = await tx.student.findFirst({
          where: { id, schoolId: r.actor.schoolId, status: { in: ["ACTIVE", "PROBATION"] } }, select,
        });
        if (!pupil?.user || pupil.user.role !== "STUDENT") throw new NotFoundException();
        if (!pupil.user.active || pupil.user.securityVersion !== b.version)
          throw new SecurityError("Hisob holati o‘zgargan. Ro‘yxatni yangilang.", 409);
        return { repeat: null, pupil };
      };
      const prepared = await this.core.run(r, prepare, "director");
      if (prepared.repeat) return prepared.repeat;
      const secret = await this.newSecret();
      return this.core.run(r, async tx => {
        const { repeat, pupil } = await prepare(tx);
        if (repeat) return repeat;
        const [account] = await tx.$queryRaw<{ userId: string; version: number; login: string }[]>`
          SELECT * FROM public.student_reset_credential(${r.actor.id}::uuid,${r.sessionId}::uuid,
            ${id}::uuid,${pupil!.userId!}::uuid,${b.version},${secret.hash})`;
        if (!account) throw new SecurityError("Hisob holati o‘zgargan. Ro‘yxatni yangilang.", 409);
        await this.core.journal.record(tx, r, "USER_SECURITY_CHANGED", account.userId,
          { profileId: id, role: "STUDENT", method: "STUDENT_PASSWORD_RESET", version: account.version },
          undefined, b.reason);
        return this.storePackage(tx, r, b.requestKey, { fingerprint, skipped: 0, cards: [{
          id: account.userId, profileId: id, name: name(pupil!), employeeNo: pupil!.studentNo,
          position: "O‘quvchi", login: account.login, password: secret.password, version: account.version,
        }] });
      }, "director");
    });
  }
  private async packageIn(tx: Tx, r: AuthRequest, id: string) {
    const [row] = await tx.$queryRaw<
      Package[]
    >`SELECT id,encrypted,"expiresAt" FROM "StudentCredentialPackage"
      WHERE id=${id}::uuid AND "schoolId"=${r.actor.schoolId} AND "ownerId"=${r.actor.id}::uuid
      AND "sessionId"=${r.sessionId}::uuid AND "ownerVersion"=${r.actor.securityVersion} AND "expiresAt">clock_timestamp()`;
    if (!row)
      throw new NotFoundException(
        "Login kartalari paketi topilmadi yoki muddati tugagan.",
      );
    const data = JSON.parse(decrypt(row.encrypted)) as Stored;
    const live = await tx.$queryRaw<{ id: string; securityVersion: number }[]>`
      SELECT u.id,u."securityVersion" FROM "User" u JOIN "StaffAccountSecurity" s ON s."userId"=u.id AND s."schoolId"=u."schoolId"
      JOIN "Student" p ON p."userId"=u.id AND p."schoolId"=u."schoolId"
      WHERE u."schoolId"=${r.actor.schoolId} AND u.active AND u.role='STUDENT' AND u."mustChangePassword"
      AND s."studentClaimedAt" IS NULL AND s."temporaryExpiresAt">clock_timestamp() AND p.status IN('ACTIVE','PROBATION')
      AND u.id IN (${uuidList(data.cards.map((card) => card.id))})`;
    const cards = data.cards.filter((card) =>
      live.some((u) => u.id === card.id && u.securityVersion === card.version),
    );
    return {
      id: row.id,
      count: cards.length,
      skipped: data.skipped,
      expiresAt: row.expiresAt,
      loginUrl: config.origin + "/login",
      cards,
    };
  }
  package(r: AuthRequest, id: string) {
    this.asDirector(r);
    return this.core.run(r, (tx) => this.packageIn(tx, r, id), "director");
  }
  pdf(r: AuthRequest, id: string) {
    this.asDirector(r);
    return this.core.run(
      r,
      async (tx) => {
        const pack = await this.packageIn(tx, r, id);
        if (!pack.cards.length)
          throw new SecurityError("Paketda amaldagi kartalar qolmagan.", 410);
        const school = await this.hub.school(tx, r);
        const pdf = await staffPrintPdf(
          pack.cards.map((c) => ({
            ...c,
            role: "O‘quvchi",
            initials: c.name
              .split(" ")
              .slice(0, 2)
              .map((s) => s[0])
              .join(""),
            year: "",
            qr: pack.loginUrl,
          })),
          {
            mode: "LOGIN",
            format: "A4",
            back: false,
            schoolName: school.name,
            footer: securityWatermark() ?? "Shaxsiy kirish kartalari",
            address: "",
            phone: "",
            website: school.website,
          },
          {
            logo: school.logo
              ? Buffer.from(school.logo.split(",")[1], "base64")
              : null,
            color: school.color,
          },
        );
        await this.core.record(tx, r, "STUDENT_CARDS_DOWNLOADED", id, {
          count: pack.cards.length,
          format: "PDF",
        });
        return pdf;
      },
      "director",
    );
  }
}

@Controller("student-logins")
@Director()
export class StudentLoginsController {
  constructor(private readonly service: StudentLogins) {}
  @Get() list(@Req() r: AuthRequest, @Query() q: StudentLoginQuery) {
    return this.service.directory(r, q);
  }
  @Get("classes") classes(@Req() r: AuthRequest) {
    return this.service.classes(r);
  }
  @Get("classes/:id/roster") roster(@Req() r: AuthRequest, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.service.roster(r, id);
  }
  @Post("pupils/:id/reset") reset(@Req() r: AuthRequest, @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: StudentPasswordReset) {
    return this.service.reset(r, id, b);
  }
  @Post("preview") preview(
    @Req() r: AuthRequest,
    @Body() b: StudentLoginSelection,
  ) {
    return this.service.preview(r, b);
  }
  @Post("create") create(@Req() r: AuthRequest, @Body() b: StudentLoginCreate) {
    return this.service.create(r, b);
  }
  @Get("packages/:id") package(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.package(r, id);
  }
  @Get("packages/:id/pdf") async pdf(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    res
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="oquvchi-login-kartalari.pdf"',
        "Cache-Control": "private,no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(await this.service.pdf(r, id));
  }
}
