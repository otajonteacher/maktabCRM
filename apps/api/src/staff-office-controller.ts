import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  Res,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Response } from "express";
import { randomBytes } from "node:crypto";
import { Authenticated, AuthRequest } from "./security";
import { StaffAccountsService } from "./staff-accounts";
import { StaffBirthdaysService } from "./staff-birthdays";
import { StaffOfficeCore } from "./staff-office-core";
import { StaffTelegramProvider } from "./staff-telegram";
import { AuthService } from "./auth";
import { digest } from "./crypto";
import * as D from "./staff-office-dto";
const mimeXlsx =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function download(res: Response, bytes: Buffer, mime: string, name: string) {
  const clear = () => bytes.fill(0);
  res.once("finish", clear);
  res.once("close", clear);
  res
    .type(mime)
    .setHeader("Content-Disposition", 'attachment; filename="' + name + '"');
  res.send(bytes);
}
@Controller("staff/office")
@Authenticated()
export class StaffOfficeController {
  constructor(
    private accounts: StaffAccountsService,
    private birthdays: StaffBirthdaysService,
    private core: StaffOfficeCore,
    private telegram: StaffTelegramProvider,
    private auth: AuthService,
  ) {}
  @Get("access") access(@Req() r: AuthRequest) {
    return this.core.run(r, (tx) => this.core.access(tx, r));
  }
  @Get("accounts") list(
    @Req() r: AuthRequest,
    @Query() q: D.StaffAccountsQuery,
  ) {
    return this.accounts.list(r, q);
  }
  @Post("accounts/report") async report(
    @Req() r: AuthRequest,
    @Body() b: D.StaffAccountReport,
    @Res() res: Response,
  ) {
    download(
      res,
      await this.accounts.report(r, b),
      b.format === "PDF" ? "application/pdf" : mimeXlsx,
      "xodim-hisoblari." + (b.format === "PDF" ? "pdf" : "xlsx"),
    );
  }
  @Post("accounts/bulk") bulk(
    @Req() r: AuthRequest,
    @Body() b: D.StaffBulkAction,
  ) {
    return b.action === "REMIND"
      ? this.birthdays.reminder(r, b)
      : this.accounts.bulk(r, b);
  }
  @Get("birthdays") birthdaysList(
    @Req() r: AuthRequest,
    @Query() q: D.BirthdayQuery,
  ) {
    return this.birthdays.list(r, q);
  }
  @Get("birthdays/settings") settings(@Req() r: AuthRequest) {
    return this.birthdays.settings(r);
  }
  @Post("birthdays/settings") save(
    @Req() r: AuthRequest,
    @Body() b: D.BirthdayPolicyBody,
  ) {
    return this.birthdays.saveSettings(r, b);
  }
  @Post("birthdays/greetings") greet(
    @Req() r: AuthRequest,
    @Body() b: D.StaffGreeting,
  ) {
    return this.birthdays.greet(r, b);
  }
  @Post("birthdays/export") async export(
    @Req() r: AuthRequest,
    @Body() b: D.BirthdayExport,
    @Res() res: Response,
  ) {
    download(
      res,
      await this.birthdays.export(r, b),
      b.format === "ICS" ? "text/calendar; charset=utf-8" : mimeXlsx,
      "xodim-tugilgan-kunlar." + (b.format === "ICS" ? "ics" : "xlsx"),
    );
  }
  @Get("notifications/:batchId") notifications(
    @Req() r: AuthRequest,
    @Param("batchId", new ParseUUIDPipe()) id: string,
  ) {
    return this.core.run(r, async (tx) => {
      if (!(await this.core.access(tx, r)).manage)
        throw new ForbiddenException();
      const rows = await tx.staffNotification.findMany({
        where: { schoolId: r.actor.schoolId, batchId: id },
        select: {
          id: true,
          staffId: true,
          channel: true,
          state: true,
          scheduledAt: true,
          finishedAt: true,
        },
        take: 200,
      });
      if (!rows.length) throw new NotFoundException();
      return { items: rows };
    });
  }
  private own(
    r: AuthRequest,
    work: (
      tx: Parameters<
        Parameters<StaffOfficeCore["journal"]["transaction"]>[1]
      >[0],
      p: { id: string; schoolId: string },
    ) => Promise<unknown>,
  ) {
    if (!["TEACHER", "ASSISTANT", "ACCOUNTANT"].includes(r.actor.role))
      throw new ForbiddenException();
    return this.core.journal.transaction(r, async (tx) => {
      const p = await tx.staffProfile.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          active: true,
          employmentStatus: { not: "LEFT" },
        },
        select: { id: true, schoolId: true },
      });
      if (!p) throw new NotFoundException();
      return work(tx, p);
    });
  }
  @Get("own/preferences") ownPreferences(@Req() r: AuthRequest) {
    return this.own(r, async (tx, p) => {
      const [pref, detail] = await Promise.all([
        tx.staffSelfPreference.findUnique({
          where: { staffId: p.id },
          select: { birthdayHidden: true, telegramChatEncrypted: true },
        }),
        tx.staffProfileDetails.findUnique({
          where: { staffId: p.id },
          select: { birthdayHidden: true },
        }),
      ]);
      return {
        hidden: !!pref?.birthdayHidden,
        enforcedHidden: !!detail?.birthdayHidden,
        telegramLinked: !!pref?.telegramChatEncrypted,
        telegramReady: this.telegram.ready(),
      };
    });
  }
  @Post("own/preferences") privacy(
    @Req() r: AuthRequest,
    @Body() b: D.OwnStaffPrivacy,
  ) {
    return this.own(r, async (tx, p) => {
      await tx.$queryRaw`SELECT staff_self_privacy(${r.actor.id}::uuid,${r.sessionId}::uuid,${b.hidden},false)`;
      await this.core.record(tx, r, "STAFF_SELF_PRIVACY_UPDATED", p.id, {
        hidden: b.hidden,
      });
      return { ok: true };
    });
  }
  @Post("own/telegram-link") async telegramLink(@Req() r: AuthRequest) {
    if (!this.telegram.ready()) throw new ForbiddenException();
    await this.auth.limit("staff-telegram-link:" + r.actor.id, 5);
    return this.own(r, async (tx, p) => {
      const token = randomBytes(24).toString("hex"),
        expiresAt = new Date(Date.now() + 900000);
      await tx.staffTelegramInvite.deleteMany({
        where: { userId: r.actor.id },
      });
      await tx.staffTelegramInvite.create({
        data: {
          tokenHash: digest("staff-telegram:" + token),
          schoolId: p.schoolId,
          staffId: p.id,
          userId: r.actor.id,
          expiresAt,
        },
      });
      await this.core.record(tx, r, "STAFF_TELEGRAM_LINK_REQUESTED", p.id, {
        expiresAt: expiresAt.toISOString(),
      });
      return {
        url:
          "https://t.me/" + this.telegram.botName() + "?start=staff_" + token,
        expiresAt,
      };
    });
  }
  @Post("own/telegram-unlink") telegramUnlink(@Req() r: AuthRequest) {
    return this.own(r, async (tx, p) => {
      const pref = await tx.staffSelfPreference.findUnique({
        where: { staffId: p.id },
      });
      await tx.$queryRaw`SELECT staff_self_privacy(${r.actor.id}::uuid,${r.sessionId}::uuid,${!!pref?.birthdayHidden},true)`;
      await this.core.record(tx, r, "STAFF_TELEGRAM_UNLINKED", p.id, {
        linked: false,
      });
      return { ok: true };
    });
  }
}
