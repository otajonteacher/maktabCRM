import { SecurityImports } from "./security-import";
import { SecurityImportConfirm } from "./security-dto";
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
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { Authenticated, AuthRequest, Public } from "./security";
import {
  SecurityCore,
  securityAccess,
  securityPolicy,
  SecurityError,
} from "./security-core";
import { SecurityAccounts } from "./security-accounts";
import { SecurityRights } from "./security-rights";
import { SecuritySessions } from "./security-sessions";
import { SecurityAudit } from "./security-audit";
import {
  SecurityReason,
  SecurityQuery,
  SecurityRoleBody,
  SecurityGrantsBody,
  SecurityFieldBody,
  SecurityAssignBody,
  SecurityDecision,
  SecurityVersion,
  SecurityProofBody,
  SecurityInviteBody,
  SecurityAcceptBody,
  SecurityPolicyBody,
  SecurityEmergency,
  SecurityAlertBody,
  SecurityState,
  SecurityExport,
} from "./security-dto";
function file(
  res: Response,
  data: { bytes: Buffer; mime: string; name: string },
) {
  res.set({
    "Content-Type": data.mime,
    "Content-Disposition": 'attachment; filename="' + data.name + '"',
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.once("finish", () => data.bytes.fill(0));
  res.once("close", () => data.bytes.fill(0));
  res.status(200).send(data.bytes);
}
@Controller("security-studio")
@Authenticated()
export class SecurityController {
  constructor(
    readonly core: SecurityCore,
    readonly accounts: SecurityAccounts,
    readonly rights: SecurityRights,
    readonly sessions: SecuritySessions,
    readonly audit: SecurityAudit,
    readonly imports: SecurityImports,
  ) {}
  @Get("imports/template") async importTemplate(
    @Req() r: AuthRequest,
    @Res() res: Response,
  ) {
    file(res, await this.imports.template(r));
  }
  @Post("imports/preview")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 1 },
    }),
  )
  async importPreview(
    @Req() r: AuthRequest,
    @UploadedFile() f: any,
    @Body() b: SecurityReason,
  ) {
    try {
      return await this.imports.preview(r, f, b.reason);
    } finally {
      f?.buffer?.fill(0);
    }
  }
  @Post("imports/confirm") importConfirm(
    @Req() r: AuthRequest,
    @Body() b: SecurityImportConfirm,
  ) {
    return this.imports.confirm(r, b);
  }
  @Post("imports/:id/file") async importFile(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityReason,
    @Res() res: Response,
  ) {
    file(res, await this.imports.file(r, id, b));
  }
  @Post("staff/:id/close") close(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityReason,
  ) {
    return this.accounts.close(r, id, b);
  }
  @Get("login-history") loginHistory(
    @Req() r: AuthRequest,
    @Query() q: SecurityQuery,
  ) {
    return this.sessions.loginHistory(r, q);
  }
  @Get("access") access(@Req() r: AuthRequest) {
    return this.core.run(
      r,
      async (tx, a) => ({
        access: a,
        policy: a.admin ? undefined : await securityPolicy(tx, r.actor.schoolId),
        userId: r.actor.id,
        sessionId: r.sessionId,
      }),
      "personal",
    );
  }
  @Get("users") users(@Req() r: AuthRequest, @Query() q: SecurityQuery) {
    return this.accounts.usersList(r, q);
  }
  @Get("users/:id") profile(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.accounts.profile(r, id);
  }
  @Post("users/:id/state") state(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityState,
  ) {
    return this.accounts.users.state(r, id, b);
  }
  @Post("users/:id/sessions/revoke") revokeUser(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityVersion,
  ) {
    return this.accounts.users.revokeAll(r, id, b);
  }
  @Get("staff") staff(@Req() r: AuthRequest, @Query() q: SecurityQuery) {
    return this.accounts.staffList(r, q);
  }
  @Get("staff/:id/handover") handover(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.accounts.handover(r, id);
  }
  @Post("invites") invite(
    @Req() r: AuthRequest,
    @Body() b: SecurityInviteBody,
  ) {
    return this.accounts.createInvite(r, b);
  }
  @Post("invites/:id/cancel") cancelInvite(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityVersion,
  ) {
    return this.accounts.cancelInvite(r, id, b);
  }
  @Post("invites/accept") @Public() accept(
    @Req() r: AuthRequest,
    @Body() b: SecurityAcceptBody,
  ) {
    return this.accounts.accept(b, r);
  }
  @Get("roles") roles(@Req() r: AuthRequest) {
    return this.rights.roles(r);
  }
  @Post("roles") createRole(
    @Req() r: AuthRequest,
    @Body() b: SecurityRoleBody,
  ) {
    return this.rights.createRole(r, b);
  }
  @Post("roles/:id/grants") grants(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityGrantsBody,
  ) {
    return this.rights.grants(r, id, b);
  }
  @Post("roles/:id/field") fields(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityFieldBody,
  ) {
    return this.rights.field(r, id, b);
  }
  @Post("roles/:id/review") review(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityVersion,
  ) {
    return this.rights.review(r, id, b);
  }
  @Get("changes") changes(@Req() r: AuthRequest, @Query() q: SecurityQuery) {
    return this.rights.changes(r, q);
  }
  @Get("changes/:id") changeDetail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.rights.changeDetail(r, id);
  }
  @Get("reviews") reviews(@Req() r: AuthRequest) {
    return this.rights.reviews(r);
  }
  @Post("changes/:id/decision") decision(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityDecision,
  ) {
    return this.rights.decision(r, id, b);
  }
  @Get("assignments") assignments(
    @Req() r: AuthRequest,
    @Query() q: SecurityQuery,
  ) {
    return this.rights.assignments(r, q);
  }
  @Post("assignments") assign(
    @Req() r: AuthRequest,
    @Body() b: SecurityAssignBody,
  ) {
    return this.rights.assign(r, b);
  }
  @Post("assignments/:id/revoke") revokeAssignment(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityVersion,
  ) {
    return this.rights.revokeAssignment(r, id, b);
  }
  @Get("sessions") sessionsList(
    @Req() r: AuthRequest,
    @Query() q: SecurityQuery,
  ) {
    return this.sessions.list(r, q);
  }
  @Post("sessions/revoke-all") revokeAll(
    @Req() r: AuthRequest,
    @Body() b: SecurityReason,
  ) {
    return this.sessions.revokeAll(r, b);
  }
  @Post("sessions/:id/revoke") revoke(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityVersion,
  ) {
    return this.sessions.revoke(r, id, b);
  }
  @Get("devices") devices(@Req() r: AuthRequest, @Query() q: SecurityQuery) {
    return this.sessions.devices(r, q);
  }
  @Post("devices/:id/revoke") revokeDevice(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityReason,
  ) {
    return this.sessions.deviceRevoke(r, id, b);
  }
  @Post("proof") proof(@Req() r: AuthRequest, @Body() b: SecurityProofBody) {
    return this.sessions.proof(r, b);
  }
  @Get("policy") policy(@Req() r: AuthRequest) {
    return this.sessions.policy(r);
  }
  @Post("policy") savePolicy(
    @Req() r: AuthRequest,
    @Body() b: SecurityPolicyBody,
  ) {
    return this.sessions.savePolicy(r, b);
  }
  @Post("emergency") emergency(
    @Req() r: AuthRequest,
    @Body() b: SecurityEmergency,
  ) {
    return this.sessions.emergency(r, b);
  }
  @Get("alerts") alerts(@Req() r: AuthRequest, @Query() q: SecurityQuery) {
    return this.sessions.alerts(r, q);
  }
  @Post("alerts/:id/state") alert(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityAlertBody,
  ) {
    return this.sessions.alertState(r, id, b);
  }
  @Get("audit") logs(@Req() r: AuthRequest, @Query() q: SecurityQuery) {
    return this.audit.list(r, q);
  }
  @Get("audit/:id") log(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.audit.detail(r, id);
  }
  @Get("activity") activity(@Req() r: AuthRequest, @Query() q: SecurityQuery) {
    return this.audit.history(r, q);
  }
  @Post("reveal/:id") reveal(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityReason,
  ) {
    return this.audit.reveal(r, id, b);
  }
  @Post("export") async export(
    @Req() r: AuthRequest,
    @Body() b: SecurityExport,
    @Res() res: Response,
  ) {
    const result = await this.audit.export(r, b);
    if ("bytes" in result) file(res, result);
    else res.status(202).json(result);
  }
  @Get("choices") choices(@Req() r: AuthRequest, @Query() q: SecurityQuery) {
    return this.core.run(r, async (tx, a) => {
      if (!a.manage) throw new SecurityError("Ruxsat yo‘q.", 403);
      const search = q.search
        ? {
            OR: [
              {
                lastName: { contains: q.search, mode: "insensitive" as const },
              },
              {
                firstName: { contains: q.search, mode: "insensitive" as const },
              },
              { employeeNo: { equals: q.search } },
            ],
          }
        : {};
      const staff = await tx.staffProfile.findMany({
        where: { schoolId: r.actor.schoolId, active: true, ...search },
        select: {
          id: true,
          lastName: true,
          firstName: true,
          middleName: true,
          staffType: true,
          userId: true,
          employeeNo: true,
        },
        take: 50,
        skip: (q.page - 1) * 50,
        orderBy: { lastName: "asc" },
      });
      const users = await tx.user.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          ...(q.search
            ? { name: { contains: q.search, mode: "insensitive" as const } }
            : {}),
        },
        select: { id: true, name: true, role: true },
        take: 50,
      });
      return {
        staff: staff.map((p) => ({
          ...p,
          name: [p.lastName, p.firstName, p.middleName]
            .filter(Boolean)
            .join(" "),
        })),
        users,
      };
    });
  }
}
