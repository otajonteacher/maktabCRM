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
        },
      };
    });
  }
  directory(r: AuthRequest, q: StaffLoginQuery) {
    this.asDirector(r);
    return this.core.run(
      r,
      async (tx) => {
        const where: Prisma.StudentWhereInput = {
          schoolId: r.actor.schoolId,
          status: { in: ["ACTIVE", "PROBATION"] },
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
            select,
            orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
            skip: (q.page - 1) * 25,
            take: 25,
          }),
          tx.student.count({ where }),
        ]);
        return {
          items: (await this.states(tx, r, rows)).map((x) => x.item),
          page: q.page,
          total,
          hasNext: q.page * 25 < total,
        };
      },
      "director",
    );
  }
  private async selected(tx: Tx, r: AuthRequest, ids: string[]) {
    const rows = await tx.student.findMany({
      where: { schoolId: r.actor.schoolId, id: { in: ids } },
      select,
      orderBy: { id: "asc" },
    });
    if (rows.length !== ids.length) throw new NotFoundException();
    const items = await this.states(tx, r, rows);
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
  preview(r: AuthRequest, b: StaffLoginSelection) {
    this.asDirector(r);
    return this.core.run(
      r,
      async (tx) => {
        const state = await this.selected(tx, r, b.ids),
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
      WHERE "schoolId"=${r.actor.schoolId} AND "ownerId"=${r.actor.id}::uuid AND "requestKey"=${key}::uuid`;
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
  create(r: AuthRequest, b: StaffLoginCreate) {
    this.asDirector(r);
    return this.users.hashWork(r, async () => {
      const fingerprint = digest(
        canonical({ ids: [...b.ids].sort(), snapshot: b.snapshot }),
      );
      const prepare = await this.core.run(
        r,
        async (tx) => {
          const repeat = await this.existing(tx, r, b.requestKey, fingerprint);
          if (repeat) return { repeat, ids: [] };
          const s = await this.selected(tx, r, b.ids);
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
            const password = temporaryPassword();
            secrets.set(id, {
              password,
              hash: await argon2.hash(password, {
                type: argon2.argon2id,
                memoryCost: 65536,
                timeCost: 3,
              }),
            });
          }),
        );
      }
      return this.core.run(
        r,
        async (tx) => {
          const repeat = await this.existing(tx, r, b.requestKey, fingerprint);
          if (repeat) return repeat;
          const s = await this.selected(tx, r, b.ids);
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
          const id = randomUUID(),
            expiresAt = new Date(Date.now() + 10 * 60 * 1000);
          const encrypted = encrypt(
            JSON.stringify({
              cards,
              fingerprint,
              skipped: b.ids.length - cards.length,
            } satisfies Stored),
          );
          await tx.$executeRaw`SELECT public.student_purge_packages()`;
          await tx.$executeRaw`INSERT INTO "StudentCredentialPackage"(id,"schoolId","ownerId","ownerVersion","sessionId","requestKey",encrypted,"expiresAt")
          VALUES(${id}::uuid,${r.actor.schoolId},${r.actor.id}::uuid,${r.actor.securityVersion},${r.sessionId}::uuid,${b.requestKey}::uuid,${encrypted},${expiresAt})`;
          await this.core.record(tx, r, "STUDENT_CARDS_CREATED", id, {
            count: cards.length,
            skipped: b.ids.length - cards.length,
          });
          return { id, count: cards.length, expiresAt };
        },
        "director",
      );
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
  @Get() list(@Req() r: AuthRequest, @Query() q: StaffLoginQuery) {
    return this.service.directory(r, q);
  }
  @Post("preview") preview(
    @Req() r: AuthRequest,
    @Body() b: StaffLoginSelection,
  ) {
    return this.service.preview(r, b);
  }
  @Post("create") create(@Req() r: AuthRequest, @Body() b: StaffLoginCreate) {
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
