import { BulletinActions } from "./bulletin-actions";
import { BulletinExport } from "./bulletin-export";
import {
  Body,
  Controller,
  Get,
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
import type { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { BulletinConfig } from "./bulletin-config";
import { BulletinPosts } from "./bulletin-posts";
import { BulletinRead } from "./bulletin-read";
import { BulletinInbox } from "./bulletin-inbox";
import { BulletinFiles } from "./bulletin-files";
import * as D from "./bulletin-dto";
@Controller("bulletin")
@Authenticated()
export class BulletinController {
  constructor(
    readonly config: BulletinConfig,
    readonly posts: BulletinPosts,
    readonly read: BulletinRead,
    readonly inbox: BulletinInbox,
    readonly files: BulletinFiles,
    readonly exports: BulletinExport,
    readonly actions: BulletinActions,
  ) {}
  @Get("access") access(@Req() r: AuthRequest) {
    return this.config.core.run(r, async (_tx, a) => ({
      send: a.send,
      approve: a.approve,
      export: a.export,
      settings: a.settings,
    }));
  }
  @Post("export") async export(
    @Req() r: AuthRequest,
    @Body() q: D.BulletinExport,
    @Res() res: Response,
  ) {
    const f = await this.exports.file(r, q);
    res.set({
      "Content-Type": f.mime,
      "Content-Disposition": `attachment; filename="${f.name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.send(f.bytes);
  }
  @Get("context") context(
    @Req() r: AuthRequest,
    @Query() q: D.BulletinContextQuery,
  ) {
    return this.config.core.forStudent(r, q.studentId, q.category);
  }
  @Get("catalog") catalog(@Req() r: AuthRequest) {
    return this.config.catalog(r);
  }
  @Get("data") data(@Req() r: AuthRequest, @Query() q: D.BulletinQuery) {
    return this.read.data(r, q);
  }
  @Post("contacts") contacts(
    @Req() r: AuthRequest,
    @Body() b: D.BulletinContacts,
  ) {
    return this.read.contacts(r, b, b.category, b.search, b.page);
  }
  @Get("budget") budget(
    @Req() r: AuthRequest,
    @Query() q: D.BulletinBudgetQuery,
  ) {
    return this.config.budget(r, q.month);
  }
  @Get("settings") settings(@Req() r: AuthRequest) {
    return this.config.settings(r);
  }
  @Post("settings") saveSettings(
    @Req() r: AuthRequest,
    @Body() b: D.BulletinSettingsBody,
  ) {
    return this.config.settings(r, b);
  }
  @Get("rules") rules(@Req() r: AuthRequest) {
    return this.config.rules(r);
  }
  @Post("rules") saveRule(
    @Req() r: AuthRequest,
    @Body() b: D.BulletinRuleBody,
  ) {
    return this.config.rules(r, b);
  }
  @Get("templates") templates(
    @Req() r: AuthRequest,
    @Query() q: D.BulletinQuery,
  ) {
    return this.config.templates(r, q);
  }
  @Post("templates") saveTemplate(
    @Req() r: AuthRequest,
    @Body() b: D.BulletinTemplateBody,
  ) {
    return this.config.template(r, b);
  }
  @Get("templates/:id/history") history(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.config.history(r, id);
  }
  @Post("preview") preview(@Req() r: AuthRequest, @Body() b: D.BulletinWrite) {
    return this.posts.preview(r, b);
  }
  @Post("posts") create(@Req() r: AuthRequest, @Body() b: D.BulletinWrite) {
    return this.posts.save(r, b);
  }
  @Get("posts/:id") detail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.read.detail(r, id);
  }
  @Post("posts/:id/preview") editPreview(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinWrite,
  ) {
    return this.posts.editPreview(r, id, b);
  }
  @Post("posts/:id/edit") edit(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinWrite,
  ) {
    return this.posts.save(r, b, id);
  }
  @Post("posts/:id/ready") ready(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.posts.ready(r, id);
  }
  @Post("posts/:id/submit") submit(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinDecision,
  ) {
    return this.posts.decision(r, id, "SUBMIT", b);
  }
  @Post("posts/:id/approve") approve(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinDecision,
  ) {
    return this.posts.decision(r, id, "APPROVE", b);
  }
  @Post("posts/:id/reject") reject(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinDecision,
  ) {
    return this.posts.decision(r, id, "REJECT", b);
  }
  @Post("posts/:id/cancel") cancel(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinDecision,
  ) {
    return this.posts.decision(r, id, "CANCEL", b);
  }
  @Post("posts/:id/retry/preview") retryPreview(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.actions.preview(r, id, "retry");
  }
  @Post("posts/:id/retry") retry(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinDecision,
  ) {
    return this.actions.execute(r, id, "retry", b);
  }
  @Post("posts/:id/remind/preview") reminderPreview(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.actions.preview(r, id, "remind");
  }
  @Post("posts/:id/remind") reminder(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinDecision,
  ) {
    return this.actions.execute(r, id, "remind", b);
  }
  @Post("posts/:id/status") status(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinStatusBody,
  ) {
    return this.actions.refresh(r, id, b);
  }
  @Get("preferences") preferences(@Req() r: AuthRequest) {
    return this.config.preferences(r);
  }
  @Post("preferences") savePreferences(
    @Req() r: AuthRequest,
    @Body() b: D.BulletinPreferenceBody,
  ) {
    return this.config.preferences(r, b);
  }
  @Get("inbox") feed(@Req() r: AuthRequest, @Query() q: D.BulletinInboxQuery) {
    return this.inbox.data(r, q);
  }
  @Post("inbox/read-all") allRead(@Req() r: AuthRequest) {
    return this.inbox.allRead(r);
  }
  @Post("inbox/:id/seen") seen(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.inbox.mark(r, id, "SEEN");
  }
  @Post("inbox/:id/read") markRead(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.inbox.mark(r, id, "READ");
  }
  @Post("inbox/:id/ack") ack(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.inbox.mark(r, id, "ACK");
  }
  @Get("banner") async banner(@Req() r: AuthRequest, @Res() res: Response) {
    res.json(await this.inbox.banner(r));
  }
  @Get("permissions/:id") permission(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.config.permission(r, id);
  }
  @Post("permissions/:id") savePermission(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.BulletinPermissionBody,
  ) {
    return this.config.permission(r, id, b);
  }
  @Post("attachments")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
    }),
  )
  upload(
    @Req() r: AuthRequest,
    @UploadedFile()
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.files.upload(r, file);
  }
  @Get("attachments/:id") async attachment(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const f = await this.files.get(r, id);
    res.set({
      "Content-Type": f.mime,
      "Content-Disposition": `attachment; filename="ilova.${f.mime === "application/pdf" ? "pdf" : "png"}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.send(f.bytes);
  }
}
