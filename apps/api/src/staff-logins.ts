import {
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Type, Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import { Response } from "express";
import { SecurityVersion } from "./security-dto";
import { AuthRequest, Director } from "./security";
import { SecurityCore, SecurityError } from "./security-core";
import {
  StaffHubService,
  StaffLoginCard,
  personSelect,
  staffTemporaryPassword,
} from "./staff-hub";
import { staffTypes } from "./staff-directory";
import { canonical, digest } from "./crypto";
import { config } from "./config";
import { securityWatermark } from "./security-context";
import { dateOnly, schoolToday } from "./student-rules";
import { protectedStaffTypes, technicalAdminAccountTarget } from "./technical-admin-account";
import { UsersService } from "./users";
import { staffPrintPdf } from "./staff-print";
const trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class StaffLoginQuery {
  @IsOptional() @trim() @IsString() @MaxLength(100) search?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
export class StaffLoginSelection {
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID("all", { each: true })
  ids!: string[];
}
export class StaffLoginCreate extends StaffLoginSelection {
  @IsUUID() requestKey!: string;
  @Matches(/^[a-f0-9]{64}$/) snapshot!: string;
  @trim() @IsString() @MinLength(5) @MaxLength(300) reason = 'Xodimlarga login va vaqtinchalik parol yaratish';
}
type Tx = Prisma.TransactionClient;
type Person = Awaited<ReturnType<StaffLogins["targets"]>>["rows"][number];
type Secret = { password: string; hash: string };
const roleFor = (p: { kind: string; staffType: string }) =>
  p.kind === "TEACHER"
    ? "TEACHER"
    : p.staffType === "ACCOUNTANT"
      ? "ACCOUNTANT"
      : "ASSISTANT";
const cabinetFor = (p: { kind: string; staffType: string }) =>
  p.kind === "TEACHER"
    ? "TEACHER"
    : ["OIBDO", "MMIBDO"].includes(p.staffType)
      ? "DEPUTY"
      : p.staffType === "ACCOUNTANT"
        ? "ACCOUNTANT"
        : p.staffType === "CASHIER"
          ? "CASHIER"
          : "LIMITED";
const fullName = (p: {
  lastName: string;
  firstName: string;
  middleName: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
@Injectable()
export class StaffLogins {
  constructor(
    readonly core: SecurityCore,
    readonly hub: StaffHubService,
    readonly users: UsersService,
  ) {}
  run<T>(r: AuthRequest, work: (tx: Tx) => Promise<T>, targets?: string[]) {
    return this.core.run(r, (tx, access) => {
      if (!access.director && !access.admin) throw new SecurityError("Hisob boshqaruviga ruxsat yo‘q.", 403);
      return work(tx);
    }, "manage", targets);
  }
  async targets(tx: Tx, r: AuthRequest, ids: string[]) {
    const rows = await tx.staffProfile.findMany({
      where: { schoolId: r.actor.schoolId, id: { in: ids } },
      select: personSelect,
      orderBy: { id: "asc" },
    });
    if (rows.length !== ids.length) throw new NotFoundException();
    const invites = await tx.securityInvite.findMany({
        where: {
          schoolId: r.actor.schoolId,
          userId: { in: rows.flatMap((p) => (p.userId ? [p.userId] : [])) },
          state: "PENDING",
        },
        select: { id: true, userId: true, userVersion: true, version: true },
      }),
      today = dateOnly(schoolToday());
    if (r.technicalAdmin) {
      for (const p of rows) {
        if (protectedStaffTypes.includes(p.staffType) ||
            p.userId && !(await technicalAdminAccountTarget(tx, r, p.userId)))
          throw new SecurityError("Xodim hisobi himoyalangan.", 403);
      }
    }
    const classified = rows.map((p) => {
      const pending = invites.filter(
        (i) =>
          i.userId === p.userId && i.userVersion === p.user?.securityVersion,
      );
      const valid =
        p.active &&
        p.employmentStatus !== "LEFT" &&
        p.startDate <= today &&
        (!p.endDate || p.endDate >= today);
      const convert =
        valid &&
        !!p.user?.active &&
        p.user.mustChangePassword &&
        p.user.role === roleFor(p) &&
        p.user.id !== r.actor.id &&
        pending.length > 0;
      const action = !valid
        ? "SKIP"
        : !p.userId
          ? "CREATE"
          : convert
            ? "CONVERT"
            : "SKIP";
      return { ...p, pending, action };
    });
    const snapshot = digest(
      "staff-login:" +
        canonical(
          classified.map((p) => ({
            id: p.id,
            version: p.version,
            action: p.action,
            userId: p.userId,
            userVersion: p.user?.securityVersion ?? null,
            active: p.user?.active ?? null,
            login: p.user?.login ?? null,
            mustChange: p.user?.mustChangePassword ?? null,
            staffType: p.staffType,
            kind: p.kind,
            startDate: p.startDate,
            endDate: p.endDate,
            employment: p.employmentStatus,
            position: p.position,
            employeeNo: p.employeeNo,
            pending: p.pending,
          })),
        ),
    );
    return { rows: classified, snapshot };
  }
  async choices(r: AuthRequest, q: StaffLoginQuery) {
    return this.run(r, async (tx) => {
      const where: Prisma.StaffProfileWhereInput = {
        schoolId: r.actor.schoolId,
        ...(r.technicalAdmin ? { userId: null, staffType: { notIn: protectedStaffTypes } } : {}),
        ...(q.search
          ? {
              OR: [
                { employeeNo: { contains: q.search, mode: "insensitive" } },
                { firstName: { contains: q.search, mode: "insensitive" } },
                { lastName: { contains: q.search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [count, people] = await Promise.all([
        tx.staffProfile.count({ where }),
        tx.staffProfile.findMany({
          where,
          select: { id: true },
          orderBy: [{ employeeNo: "asc" }, { id: "asc" }],
          skip: (q.page - 1) * 25,
          take: 25,
        }),
      ]);
      const current = await this.targets(
        tx,
        r,
        people.map((p) => p.id),
      );
      return {
        items: people.map((p) =>
          this.publicPerson(current.rows.find((x) => x.id === p.id)!),
        ),
        page: q.page,
        total: count,
        hasNext: q.page * 25 < count,
      };
    });
  }
  publicPerson(p: Person) {
    return {
      id: p.id,
      name: fullName(p),
      employeeNo: p.employeeNo,
      position:
        p.position || staffTypes[p.staffType as keyof typeof staffTypes],
      action: p.action,
      login: p.user?.login ?? null,
      state:
        !p.active ||
        p.employmentStatus === "LEFT" ||
        (p.endDate && p.endDate < dateOnly(schoolToday()))
          ? "LEFT"
          : p.startDate > dateOnly(schoolToday())
            ? "FUTURE"
            : p.user && !p.user.active
              ? "BLOCKED"
              : p.user?.mustChangePassword
                ? "PENDING"
                : p.user
                  ? "ACTIVE"
                  : "NONE",
    };
  }
  preview(r: AuthRequest, b: StaffLoginSelection) {
    return this.run(r, async (tx) => {
      const d = await this.targets(tx, r, b.ids),
        planned = await this.hub.logins(
          tx,
          d.rows.filter((p) => p.action === "CREATE"),
          "NAME",
        );
      return {
        snapshot: d.snapshot,
        items: d.rows.map((p) => ({
          ...this.publicPerson(p),
          login:
            planned.find((x) => x.id === p.id)?.login ?? p.user?.login ?? null,
        })),
        create: d.rows.filter((p) => p.action === "CREATE").length,
        convert: d.rows.filter((p) => p.action === "CONVERT").length,
        skipped: d.rows.filter((p) => p.action === "SKIP").length,
      };
    });
  }
  async prepare(ids: string[]) {
    const prepared = new Map<string, Secret>();
    for (const id of ids) {
      const password = staffTemporaryPassword();
      prepared.set(id, {
        password,
        hash: await argon2.hash(password, {
          type: argon2.argon2id,
          memoryCost: 65536,
          timeCost: 3,
        }),
      });
    }
    return prepared;
  }
  async prior(
    tx: Tx,
    r: AuthRequest,
    b: StaffLoginCreate,
    fingerprint: string,
  ) {
    const old = await tx.staffCredentialPackage.findUnique({
      where: {
        schoolId_ownerId_requestKey: {
          schoolId: r.actor.schoolId,
          ownerId: r.actor.id,
          requestKey: b.requestKey,
        },
      },
    });
    if (!old) return null;
    const { row, data } = await this.read(tx, r, old.id);
    if (data.fingerprint !== fingerprint)
      throw new SecurityError("Takroriy so‘rov mazmuni o‘zgargan.", 409);
    return {
      id: row.id,
      count: row.count,
      expiresAt: row.expiresAt,
      replayed: true,
    };
  }
  async create(r: AuthRequest, b: StaffLoginCreate) {
    return this.users.hashWork(r, async () => {
      const fingerprint = canonical({
          ids: [...b.ids].sort(),
          snapshot: b.snapshot,
          reason: b.reason,
        }),
        first = await this.run(r, async (tx) => {
          const prior = await this.prior(tx, r, b, fingerprint);
          if (prior) return { prior, rows: [] as Person[] };
          const d = await this.targets(tx, r, b.ids);
          if (d.snapshot !== b.snapshot)
            throw new SecurityError(
              "Xodimlar holati o‘zgargan. Qayta tekshiring.",
              409,
            );
          return { prior: null, rows: d.rows };
        });
      if (first.prior) return first.prior;
      const eligible = first.rows.filter((p) => p.action !== "SKIP");
      if (!eligible.length)
        throw new SecurityError(
          "Yangi login/parol beriladigan xodim yo‘q. Mavjud hisob uchun parolni tiklashdan foydalaning.",
          409,
        );
      const secrets = await this.prepare(eligible.map((p) => p.id));
      return this.run(r, async (tx) => {
        const prior = await this.prior(tx, r, b, fingerprint);
        if (prior) return prior;
        const d = await this.targets(tx, r, b.ids);
        if (d.snapshot !== b.snapshot)
          throw new SecurityError(
            "Xodimlar holati o‘zgargan. Qayta tekshiring.",
            409,
          );
        return this.issueInTx(
          tx,
          r,
          d.rows,
          secrets,
          b.requestKey,
          fingerprint,
          b.reason,
        );
      });
    });
  }
  async issueInTx(
    tx: Tx,
    r: AuthRequest,
    rows: Person[],
    secrets: Map<string, Secret>,
    key: string,
    fingerprint: string,
    reason: string,
  ) {
    if (r.actor.role !== "DIRECTOR" && !r.technicalAdmin)
      throw new SecurityError("Faqat direktor login/parol yaratadi.", 403);
    const planned = await this.hub.logins(
        tx,
        rows.filter((p) => p.action === "CREATE"),
        "NAME",
      ),
      cards: StaffLoginCard[] = [];
    for (const p of rows.filter((p) => p.action !== "SKIP")) {
      const secret = secrets.get(p.id);
      if (!secret)
        throw new SecurityError("Tekshirilgan xodimlar holati o‘zgargan.", 409);
      let id = p.userId!,
        login = p.user?.login ?? "",
        version = 0;
      if (p.action === "CREATE") {
        id = randomUUID();
        login = planned.find((x) => x.id === p.id)!.login;
        await tx.$queryRaw`SELECT staff_create_cabinet(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${p.id}::uuid,${login},${secret.hash})`;
        await this.core.journal.record(
          tx,
          r,
          "USER_CREATED",
          id,
          { profileId: p.id, role: roleFor(p), method: "STAFF_LOGIN_CARD" },
          undefined,
          reason,
        );
        if (roleFor(p) === "ACCOUNTANT")
          await this.core.journal.record(
            tx,
            r,
            "FINANCE_ACCOUNT_CREATED",
            id,
            { profileId: p.id },
            undefined,
            reason,
          );
        const cabinet = cabinetFor(p);
        await tx.staffProfileDetails.upsert({
          where: { staffId: p.id },
          create: {
            staffId: p.id,
            schoolId: r.actor.schoolId,
            cabinetRole: cabinet,
          },
          update: { cabinetRole: cabinet, version: { increment: 1 } },
        });
        await this.hub.record(
          tx,
          r,
          "STAFF_CABINET_CREATED",
          p.id,
          { userId: id, cabinetRole: cabinet },
          reason,
        );
        if (!r.technicalAdmin) await this.hub.permissions(tx, r, id, cabinet, reason);
      } else {
        if (
          !p.user ||
          !p.pending.length ||
          !p.user.mustChangePassword ||
          !p.user.active
        )
          throw new SecurityError("Taklif holati o‘zgargan.", 409);
        const [changed] = await tx.$queryRaw<
          { version: number }[]
        >`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${p.user.securityVersion},'RESET_PASSWORD',${secret.hash}) AS version`;
        version = changed.version;
        await this.core.journal.record(
          tx,
          r,
          "USER_SECURITY_CHANGED",
          id,
          {
            operation: "RESET_PASSWORD",
            version,
            method: "STAFF_INVITE_CONVERTED",
          },
          undefined,
          reason,
        );
        for (const invite of p.pending) {
          await tx.securityInvite.update({
            where: { id: invite.id, version: invite.version },
            data: { state: "CANCELLED", version: { increment: 1 } },
          });
          await this.core.record(
            tx,
            r,
            "INVITE_CANCELLED",
            invite.id,
            { method: "STAFF_LOGIN_CARD" },
            reason,
          );
        }
      }
      cards.push({
        id,
        profileId: p.id,
        name: fullName(p),
        employeeNo: p.employeeNo,
        position:
          p.position || staffTypes[p.staffType as keyof typeof staffTypes],
        phone: p.phone,
        login,
        role: roleFor(p),
        cabinetRole: cabinetFor(p),
        version,
        password: secret.password,
      });
    }
    if (!cards.length)
      throw new SecurityError("Yaratiladigan hisob yo‘q.", 409);
    const row = await this.hub.package(tx, r, key, {
      purpose: "STAFF_LOGIN",
      sessionId: r.sessionId,
      fingerprint,
      cards,
      skipped: rows.length - cards.length,
      formats: { pdf: true, excel: false },
    });
    await this.hub.record(
      tx,
      r,
      "STAFF_LOGIN_CARDS_CREATED",
      row.id,
      {
        created: rows.filter((p) => p.action === "CREATE").length,
        converted: rows.filter((p) => p.action === "CONVERT").length,
        skipped: rows.length - cards.length,
      },
      reason,
    );
    return {
      id: row.id,
      count: row.count,
      expiresAt: row.expiresAt,
      replayed: false,
    };
  }
  reset(r: AuthRequest, id: string, b: SecurityVersion) {
    return this.users.hashWork(r, async () => {
      const { password, hash } = (await this.prepare([id])).get(id)!;
      return this.run(r, async (tx) => {
        const u = await this.core.target(tx, r, id);
        if (!u.staff || !u.active || !(await technicalAdminAccountTarget(tx, r, id)))
          throw new SecurityError("Xodim hisobi himoyalangan yoki faol emas.", 403);
        if (u.securityVersion !== b.version)
          throw new SecurityError("Hisob holati o‘zgargan.", 409);
        const [changed] = await tx.$queryRaw<{ version: number }[]>`
          SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,
            ${b.version},'RESET_PASSWORD',${hash}) AS version
        `;
        await this.core.journal.record(tx, r, "USER_SECURITY_CHANGED", id,
          { operation: "RESET_PASSWORD", version: changed.version }, undefined, b.reason);
        return { login: u.login, password };
      }, [id]);
    });
  }
  async read(tx: Tx, r: AuthRequest, id: string) {
    if (r.actor.role !== "DIRECTOR" && !r.technicalAdmin)
      throw new SecurityError("Faqat direktor kartalarni oladi.", 403);
    const result = await this.hub.readPackage(tx, r, id);
    if (
      result.row.kind !== "CREDENTIALS" ||
      result.data.purpose !== "STAFF_LOGIN" ||
      result.data.sessionId !== r.sessionId
    )
      throw new NotFoundException();
    if (r.technicalAdmin) {
      for (const card of result.data.cards) {
        if (!(await technicalAdminAccountTarget(tx,r,card.id))) throw new NotFoundException();
      }
    }
    return result;
  }
  get(r: AuthRequest, id: string) {
    return this.run(r, async (tx) => {
      const { row, data } = await this.read(tx, r, id);
      await this.hub.record(tx, r, "STAFF_LOGIN_CARDS_VIEWED", id, {
        count: data.cards.length,
      });
      return {
        id,
        count: row.count,
        skipped: data.skipped,
        expiresAt: row.expiresAt,
        loginUrl: config.origin + "/login",
        cards: data.cards.map((c) => ({
          id: c.id,
          name: c.name,
          employeeNo: c.employeeNo,
          position: c.position,
          login: c.login,
          password: c.password,
        })),
      };
    });
  }
  async pdfInTx(tx: Tx, r: AuthRequest, ids: string[], reason?: string) {
    if (!ids.length || ids.length > 40)
      throw new SecurityError("Login kartalari paketi topilmadi.", 410);
    const cards: StaffLoginCard[] = [];
    for (const id of ids) {
      const d = await this.read(tx, r, id);
      cards.push(...d.data.cards);
    }
    return this.renderPdf(tx, r, cards, ids, reason);
  }
  selectedPdf(r: AuthRequest, b: StaffLoginSelection) {
    return this.run(r, async tx => {
      await this.targets(tx, r, b.ids);
      const packages = await tx.staffCredentialPackage.findMany({
        where: {schoolId:r.actor.schoolId,ownerId:r.actor.id,ownerVersion:r.actor.securityVersion,kind:'CREDENTIALS',expiresAt:{gt:new Date()}},
        select:{id:true},orderBy:{createdAt:'desc'},take:40,
      });
      const cards:StaffLoginCard[]=[], ids:string[]=[];
      for(const p of packages){
        const d=await this.hub.readPackage(tx,r,p.id);
        if(d.data.purpose!=='STAFF_LOGIN'||d.data.sessionId!==r.sessionId)continue;
        const selected=d.data.cards.filter(c=>b.ids.includes(c.profileId)&&!cards.some(old=>old.id===c.id));
        if(selected.length){cards.push(...selected);ids.push(p.id)}
      }
      return this.renderPdf(tx,r,cards,ids);
    });
  }
  private async renderPdf(tx:Tx,r:AuthRequest,cards:StaffLoginCard[],ids:string[],reason?:string){
    if (!cards.length)
      throw new SecurityError(
        "Parollar almashtirilgan, hisob bloklangan yoki paket muddati tugagan.",
        410,
      );
    const school = await this.hub.school(tx, r),
      bytes = await staffPrintPdf(
        cards.map((c) => ({
          ...c,
          role: c.position ?? c.cabinetRole,
          initials: c.name
            .split(" ")
            .slice(0, 2)
            .map((x) => x[0])
            .join(""),
          year: "",
          qr: config.origin + "/login",
        })),
        {
          mode: "LOGIN",
          format: "A4",
          back: false,
          schoolName: school.name,
          footer: securityWatermark() ?? "Shaxsiy kirish kartalari",
          address: school.address,
          phone: school.phone,
          website: school.website,
        },
        {
          logo: school.logo
            ? Buffer.from(school.logo.split(",")[1], "base64")
            : null,
          color: school.color,
        },
      );
    await this.hub.record(
      tx,
      r,
      "STAFF_LOGIN_CARDS_DOWNLOADED",
      ids[0],
      { count: cards.length, packages: ids.length, format: "PDF" },
      reason,
    );
    return bytes;
  }
  pdf(r: AuthRequest, id: string) {
    return this.run(r, (tx) => this.pdfInTx(tx, r, [id]));
  }
}
@Controller("staff-logins")
@Director()
export class StaffLoginsController {
  constructor(readonly s: StaffLogins) {}
  @Get() choices(@Req() r: AuthRequest, @Query() q: StaffLoginQuery) {
    return this.s.choices(r, q);
  }
  @Post("preview") preview(
    @Req() r: AuthRequest,
    @Body() b: StaffLoginSelection,
  ) {
    return this.s.preview(r, b);
  }
  @Post("create") create(@Req() r: AuthRequest, @Body() b: StaffLoginCreate) {
    return this.s.create(r, b);
  }
  @Post("users/:id/reset") reset(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityVersion,
  ) { return this.s.reset(r, id, b); }
  @Get("packages/:id") get(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.get(r, id);
  }
  @Get("packages/:id/pdf") async pdf(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const bytes = await this.s.pdf(r, id);
    const clear = () => bytes.fill(0);
    res.once("finish", clear);
    res.once("close", clear);
    res.type("application/pdf").setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="xodim-login-kartalari.pdf"',
    );
    res.send(bytes);
  }
  @Post('cards/pdf') async selectedPdf(@Req() r:AuthRequest,@Body() b:StaffLoginSelection,@Res() res:Response){
    const bytes=await this.s.selectedPdf(r,b),clear=()=>bytes.fill(0);
    res.once('finish',clear);res.once('close',clear);
    res.type('application/pdf').setHeader('Cache-Control','no-store');
    res.setHeader('Content-Disposition','attachment; filename="xodim-login-kartalari.pdf"');
    res.send(bytes);
  }
}
