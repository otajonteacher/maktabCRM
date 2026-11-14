import {
  Body,
  CallHandler,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Injectable,
  NestInterceptor,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { finalize } from "rxjs";
import { AuthRequest, Director, Authenticated } from "./security";
import { StaffHubService } from "./staff-hub";
import * as D from "./staff-hub-dto";
import { UserState, UserVersion } from "./users-dto";
import { SettingsError } from "./settings-rules";
@Injectable()
export class StaffUploadLimit implements NestInterceptor {
  private active = new Set<string>();
  intercept(context: ExecutionContext, next: CallHandler) {
    const r = context
      .switchToHttp()
      .getRequest<AuthRequest & { file?: { buffer: Buffer } }>();
    if (this.active.size >= 2 || this.active.has(r.actor.id))
      throw new SettingsError("Fayl qayta ishlanmoqda.", 429);
    this.active.add(r.actor.id);
    return next.handle().pipe(
      finalize(() => {
        r.file?.buffer.fill(0);
        this.active.delete(r.actor.id);
      }),
    );
  }
}
function file(res: Response, bytes: Buffer, mime: string, name: string) {
  const clear = () => bytes.fill(0);
  res.once("finish", clear);
  res.once("close", clear);
  res
    .type(mime)
    .setHeader("Content-Disposition", 'attachment; filename="' + name + '"');
  res.send(bytes);
}
@Controller("staff/hub")
@Authenticated()
export class StaffHubController {
  constructor(private service: StaffHubService) {}
  @Get() list(@Req() r: AuthRequest, @Query() q: D.StaffHubQuery) {
    return this.service.list(r, q);
  }
  @Post("accounts/preview") preview(
    @Req() r: AuthRequest,
    @Body() b: D.StaffIssue,
  ) {
    return this.service.preview(r, b);
  }
  @Post("accounts") issue(@Req() r: AuthRequest, @Body() b: D.StaffIssue) {
    return this.service.issue(r, b);
  }
  @Get("accounts-report") async report(
    @Req() r: AuthRequest,
    @Res() res: Response,
  ) {
    file(
      res,
      await this.service.accountReport(r),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "xodim-hisoblari.xlsx",
    );
  }
  @Post("selected-export") async selectedExport(
    @Req() r: AuthRequest,
    @Body() b: D.StaffIds,
    @Res() res: Response,
  ) {
    if (!b.ids.length) throw new SettingsError("Xodim tanlang.");
    file(
      res,
      await this.service.accountReport(r, b.ids),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "tanlangan-xodimlar.xlsx",
    );
  }
  @Get("packages") packages(@Req() r: AuthRequest) {
    return this.service.packages(r);
  }
  @Get("packages/:id") package(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.getPackage(r, id);
  }
  @Get("packages/:id/pdf") async pdf(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    file(
      res,
      await this.service.packageFile(r, id, "PDF"),
      "application/pdf",
      "login-kartalari.pdf",
    );
  }
  @Get("packages/:id/excel") async excel(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    file(
      res,
      await this.service.packageFile(r, id, "XLSX"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "login-varaqlari.xlsx",
    );
  }
  @Post("packages/:id/sms") sms(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.sendSms(r, id);
  }
  @Director()
  @Post("messages")
  message(@Req() r: AuthRequest, @Body() b: D.StaffMessage) {
    return this.service.message(r, b);
  }
  @Post("id-cards/preview") idsPreview(
    @Req() r: AuthRequest,
    @Body() b: D.StaffIdPrint,
  ) {
    return this.service.idCards(r, b, true);
  }
  @Post("id-cards/pdf") async idsPdf(
    @Req() r: AuthRequest,
    @Body() b: D.StaffIdPrint,
    @Res() res: Response,
  ) {
    file(
      res,
      (await this.service.idCards(r, b)) as Buffer,
      "application/pdf",
      "xodim-id-kartalari.pdf",
    );
  }
  @Post("organisation") organisation(
    @Req() r: AuthRequest,
    @Body() b: D.StaffOrganisationBody,
  ) {
    return this.service.organisation(r, b);
  }
  @Get(":id") profile(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.profile(r, id);
  }
  @Post(":id") update(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.StaffProfileUpdate,
  ) {
    return this.service.update(r, id, b);
  }
  @Director()
  @Post(":id/points")
  points(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.StaffPointBody,
  ) {
    return this.service.point(r, id, b);
  }
  @Get(":id/access") access(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.access(r, id);
  }
  @Director()
  @Post(":id/reset") reset(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.StaffProof,
  ) {
    return this.service.reset(r, id, b);
  }
  @Director()
  @Get("password-resets/:id/pdf") async resetCard(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    file(
      res,
      await this.service.packageFile(r, id, "PDF", true),
      "application/pdf",
      "xodim-kirish-kartasi.pdf",
    );
  }
  @Director()
  @Post("password-resets/:id/sms") resetSms(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.sendSms(r, id, true);
  }
  @Post(":id/role") role(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.StaffRoleChange,
  ) {
    return this.service.changeRole(r, id, b);
  }
  @Post(":id/state") state(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: UserState,
  ) {
    return this.service.state(r, id, b);
  }
  @Post(":id/sessions/revoke") revokeAll(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: UserVersion,
  ) {
    return this.service.revoke(r, id, b);
  }
  @Post(":id/sessions/:sessionId/revoke") revoke(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("sessionId", new ParseUUIDPipe()) sid: string,
    @Body() b: UserVersion,
  ) {
    return this.service.revoke(r, id, b, sid);
  }
  @Get(":id/photo") async photo(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    file(res, await this.service.photo(r, id), "image/png", "xodim-rasmi.png");
  }
  @Post(":id/photo")
  @UseInterceptors(
    StaffUploadLimit,
    FileInterceptor("file", {
      limits: {
        fileSize: 1048576,
        files: 1,
        fields: 0,
        parts: 2,
        headerPairs: 100,
      },
    }),
  )
  photoUpload(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: D.StaffPhotoQuery,
    @UploadedFile() f?: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.service.uploadPhoto(r, id, q.version, f);
  }
  @Director()
  @Post(":id/documents")
  @UseInterceptors(
    StaffUploadLimit,
    FileInterceptor("file", {
      limits: {
        fileSize: 2097152,
        files: 1,
        fields: 0,
        parts: 2,
        headerPairs: 100,
      },
    }),
  )
  documentUpload(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: D.StaffDocumentQuery,
    @UploadedFile() f?: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.service.uploadDocument(r, id, q.title, f);
  }
  @Get(":id/documents/:doc") async document(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("doc", new ParseUUIDPipe()) doc: string,
    @Res() res: Response,
  ) {
    const result = (await this.service.document(r, id, doc)) as {
      bytes: Buffer;
      mime: string;
    };
    file(
      res,
      result.bytes,
      result.mime,
      "hujjat." +
        (result.mime === "application/pdf"
          ? "pdf"
          : result.mime === "image/png"
            ? "png"
            : "jpg"),
    );
  }
  @Director()
  @Delete(":id/documents/:doc")
  remove(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("doc", new ParseUUIDPipe()) doc: string,
  ) {
    return this.service.document(r, id, doc, true);
  }
}
