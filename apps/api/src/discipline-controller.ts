import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  Param,
  ParseUUIDPipe,
  Res,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { DisciplineService } from "./discipline";
import { DisciplineExchange } from "./discipline-exchange";
import { DisciplineSuggestions } from "./discipline-suggestions";
import * as D from "./discipline-dto";
const upload = () =>
  FileInterceptor("file", {
    limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0 },
  });
@Controller("discipline")
@Authenticated()
export class DisciplineController {
  constructor(
    readonly s: DisciplineService,
    readonly x: DisciplineExchange,
    readonly suggestions: DisciplineSuggestions,
  ) {}
  @Get("lessons") lessons(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineLessonQuery,
  ) {
    return this.s.lessons(r, q);
  }
  @Get("meta") meta(@Req() r: AuthRequest, @Query() q: D.DisciplineQuery) {
    return this.s.meta(r, q);
  }
  @Get("records") records(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineQuery,
  ) {
    return this.s.list(r, q);
  }
  @Post("criteria") criterion(
    @Req() r: AuthRequest,
    @Body() b: D.DisciplineCriterion,
  ) {
    return this.s.criterion(r, b);
  }
  @Post("criteria/seed") seed(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineQuery,
  ) {
    return this.s.seed(r, q.kind);
  }
  @Post("criteria/bulk") bulk(
    @Req() r: AuthRequest,
    @Body() b: D.DisciplineBulk,
  ) {
    return this.s.bulk(r, b);
  }
  @Post("settings") settings(
    @Req() r: AuthRequest,
    @Body() b: D.DisciplineConfig,
  ) {
    return this.s.settings(r, b);
  }
  @Post("records") give(@Req() r: AuthRequest, @Body() b: D.DisciplineGive) {
    return this.s.give(r, b);
  }
  @Post("records/:id/change") change(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.DisciplineChange,
  ) {
    return this.s.change(r, id, b);
  }
  @Post("records/:id/appeal") appeal(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.DisciplineAppeal,
  ) {
    return this.s.appeal(r, id, b);
  }
  @Post("records/:id/appeal/document")
  @UseInterceptors(upload())
  appealDocument(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @UploadedFile()
    file: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.s.appealDocument(r, id, file);
  }
  @Get("records/:id/appeal/document") async appealFile(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const d = await this.s.appealDocumentFile(r, id);
    res
      .set({
        "Content-Type": d.mime,
        "Content-Disposition":
          'attachment; filename="etiroz-hujjati.' +
          (d.mime === "application/pdf" ? "pdf" : "png") +
          '"',
        "Cache-Control": "private, no-store",
      })
      .send(d.bytes);
  }
  @Post("tasks/bulk") taskBatch(
    @Req() r: AuthRequest,
    @Body() b: D.DisciplineTaskBatch,
  ) {
    return this.s.taskBatch(r, b);
  }
  @Post("tasks/:id") task(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.DisciplineTaskChange,
  ) {
    return this.s.task(r, id, b);
  }
  @Post("evidence") @UseInterceptors(upload()) evidence(
    @Req() r: AuthRequest,
    @UploadedFile()
    file: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.s.evidence(r, file);
  }
  @Get("records/:id/evidence") async document(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const d = await this.s.document(r, id);
    res.setHeader("Content-Type", d.mime);
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="dalil.' +
        (d.mime === "application/pdf" ? "pdf" : "png") +
        '"',
    );
    res.setHeader("Cache-Control", "no-store");
    res.send(d.bytes);
  }
  @Get("suggestions") listSuggestions(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineQuery,
  ) {
    return this.suggestions.list(r, q);
  }
  @Post("suggestions") decideSuggestion(
    @Req() r: AuthRequest,
    @Body() b: D.DisciplineSuggestion,
  ) {
    return this.suggestions.decide(r, b);
  }
  @Post("preference") preference(
    @Req() r: AuthRequest,
    @Body() b: D.DisciplinePreferenceBody,
  ) {
    return this.s.preference(r, b);
  }
  @Get("import/template") async template(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineImportQuery,
    @Res() res: Response,
  ) {
    this.file(res, await this.x.template(r, q), "intizom-shablon.xlsx");
  }
  @Post("import") @UseInterceptors(upload()) import(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineImportQuery,
    @UploadedFile() f: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.x.upload(r, q, f);
  }
  @Post("import/:id/confirm") confirm(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.DisciplineImportConfirm,
  ) {
    return this.x.confirm(r, id, b);
  }
  @Get("import/:id/errors") async errors(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    this.file(res, await this.x.errors(r, id), "intizom-xatolar.xlsx");
  }
  @Get("export/criteria") async exportCriteria(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineQuery,
    @Res() res: Response,
  ) {
    this.file(res, await this.x.export(r, q, "CRITERIA"), "mezonlar.xlsx");
  }
  @Get("export/records") async exportRecords(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineQuery,
    @Res() res: Response,
  ) {
    this.file(
      res,
      await this.x.export(r, q, "RECORDS"),
      "intizom." + (q.format === "PDF" ? "pdf" : "xlsx"),
    );
  }
  @Get("export/certificates") async certificates(
    @Req() r: AuthRequest,
    @Query() q: D.DisciplineQuery,
    @Res() res: Response,
  ) {
    this.file(
      res,
      await this.x.export(r, q, "CERTIFICATES"),
      "sertifikatlar.pdf",
    );
  }
  private file(res: Response, bytes: Buffer, name: string) {
    res.setHeader(
      "Content-Type",
      name.endsWith(".pdf")
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", 'attachment; filename="' + name + '"');
    res.setHeader("Cache-Control", "no-store");
    res.send(bytes);
  }
}
