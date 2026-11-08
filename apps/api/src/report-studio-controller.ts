import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { ReportStudio } from "./report-studio";
import {
  StudioAction,
  StudioExport,
  StudioId,
  StudioOpenSaved,
  StudioQuery,
  StudioRecalculate,
  StudioSave,
  StudioShare,
} from "./report-studio-dto";
import { actionPreview, actionSend } from "./report-studio-actions";
import {
  exportJob,
  exportJobs,
  openSaved,
  revokeShare,
  savedReports,
  saveReport,
  shareReport,
} from "./report-studio-artifacts";
import { XLSX_MIME } from "./xlsx-workbook";

function file(res: Response, bytes: Buffer, format: string) {
  res.setHeader(
    "Content-Type",
    format === "xlsx" ? XLSX_MIME : "application/pdf",
  );
  res.setHeader(
    "Content-Disposition",
    `${format === "print" ? "inline" : "attachment"}; filename="maktab-hisobot.${format === "xlsx" ? "xlsx" : "pdf"}"`,
  );
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(bytes);
}
@Controller("reports/studio")
@Authenticated()
export class ReportStudioController {
  constructor(readonly s: ReportStudio) {}
  @Get("catalog") catalog(@Req() r: AuthRequest, @Query() q: StudioQuery) {
    return this.s.catalog(r, q);
  }
  @Get("data") data(@Req() r: AuthRequest, @Query() q: StudioQuery) {
    return this.s.data(r, q);
  }
  @Post("recalculate") recalculate(
    @Req() r: AuthRequest,
    @Body() q: StudioRecalculate,
  ) {
    return this.s.recalculate(r, q);
  }
  @Post("action-preview") preview(
    @Req() r: AuthRequest,
    @Body() q: StudioAction,
  ) {
    return actionPreview(this.s, r, q);
  }
  @Post("action-send") send(@Req() r: AuthRequest, @Body() q: StudioAction) {
    return actionSend(this.s, r, q);
  }
  @Post("export") async export(
    @Req() r: AuthRequest,
    @Body() q: StudioExport,
    @Res() res: Response,
  ) {
    const result = await this.s.export(r, q);
    if ("job" in result) return res.status(202).json(result.job);
    if (result.bytes) file(res, result.bytes, result.format);
  }
  @Get("exports") jobs(@Req() r: AuthRequest) {
    return exportJobs(this.s, r);
  }
  @Get("exports/:id") status(@Req() r: AuthRequest, @Param() p: StudioId) {
    return exportJob(this.s, r, p.id);
  }
  @Get("exports/:id/file") async download(
    @Req() r: AuthRequest,
    @Param() p: StudioId,
    @Res() res: Response,
  ) {
    const result = await exportJob(this.s, r, p.id, true);
    if (result.bytes && result.format) file(res, result.bytes, result.format);
  }
  @Get("saved") saved(@Req() r: AuthRequest) {
    return savedReports(this.s, r);
  }
  @Post("saved") save(@Req() r: AuthRequest, @Body() q: StudioSave) {
    return saveReport(this.s, r, q);
  }
  @Post("saved/:id/open") open(
    @Req() r: AuthRequest,
    @Param() p: StudioId,
    @Body() b: StudioOpenSaved,
  ) {
    return openSaved(this.s, r, p.id, b);
  }
  @Post("saved/:id/share") share(
    @Req() r: AuthRequest,
    @Param() p: StudioId,
    @Body() b: StudioShare,
  ) {
    return shareReport(this.s, r, p.id, b);
  }
  @Post("shares/:id/revoke") revoke(
    @Req() r: AuthRequest,
    @Param() p: StudioId,
  ) {
    return revokeShare(this.s, r, p.id);
  }
}
