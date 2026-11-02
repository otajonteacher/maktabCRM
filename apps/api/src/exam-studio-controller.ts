import { ExamReason } from "./exam-dto";
import { FileInterceptor } from "@nestjs/platform-express";
import { ExamBankImport } from "./exam-bank-import";
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Patch,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { ExamRoleGuard, ExamStaffGuard } from "./exam-core";
import { ExamStudio } from "./exam-studio";
import {
  BankQuery,
  BankExportQuery,
  BankDecision,
  StudioDraft,
  StudioUpdate,
  StudioList,
  StudioCalendar,
  PolicyInput,
  QueueGrade,
  TransferLevel,
  ImportConfirm,
  TopicInput,
  QuestionBatch,
} from "./exam-studio-dto";
import { IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
class SimilarInput {
  @IsUUID() subjectId!: string;
  @IsString() @MaxLength(4000) text!: string;
  @IsOptional() @IsUUID() id?: string;
}
@Controller("exam-studio")
@Authenticated()
@UseGuards(ExamRoleGuard)
export class ExamStudioController {
  constructor(
    private s: ExamStudio,
    private imports: ExamBankImport,
  ) {}
  @Post("questions/batch") saveQuestions(
    @Req() r: AuthRequest,
    @Body() b: QuestionBatch,
  ) {
    return this.s.core.saveQuestionBatch(r, b);
  }
  @Post("bank/import")
  @UseGuards(ExamStaffGuard)
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0 },
    }),
  )
  importFile(
    @Req() r: AuthRequest,
    @UploadedFile() f: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.imports.file(r, f);
  }
  @Post("bank/confirm") confirmImport(
    @Req() r: AuthRequest,
    @Body() b: ImportConfirm,
  ) {
    return this.imports.confirm(r, b.previewId);
  }
  @Get("bank/export") async exportBank(
    @Req() r: AuthRequest,
    @Query() q: BankExportQuery,
    @Res() res: Response,
  ) {
    const word = q.format === "docx";
    const bytes = await this.imports.export(r, word, q.template === "true", q);
    res
      .set({
        "Content-Type": word
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="savollar.' + (word ? "docx" : "xlsx") + '"',
        "Cache-Control": "no-store",
      })
      .send(bytes);
  }
  @Get("bank") bank(@Req() r: AuthRequest, @Query() q: BankQuery) {
    return this.s.bank(r, q);
  }
  @Post("similar") similar(@Req() r: AuthRequest, @Body() b: SimilarInput) {
    return this.s.similar(r, b);
  }
  @Post("bank/:id/status") status(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: BankDecision,
  ) {
    return this.s.decision(r, id, b);
  }
  @Post("bank-policy") policy(@Req() r: AuthRequest, @Body() b: PolicyInput) {
    return this.s.policy(r, b);
  }
  @Post("topics") topic(@Req() r: AuthRequest, @Body() b: TopicInput) {
    return this.s.createTopic(r, b);
  }
  @Post("preview") preview(@Req() r: AuthRequest, @Body() b: StudioDraft) {
    return this.s.preview(r, b);
  }
  @Post("create") create(@Req() r: AuthRequest, @Body() b: StudioDraft) {
    return this.s.create(r, b);
  }
  @Get("results/export") async exportResults(
    @Req() r: AuthRequest,
    @Query() q: StudioList,
    @Res() res: Response,
  ) {
    const bytes = await this.s.exportResults(r, q);
    res
      .set({
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="imtihon-natijalari.xlsx"',
        "Cache-Control": "private, no-store",
      })
      .send(bytes);
  }
  @Get("calendar") calendar(@Req() r: AuthRequest, @Query() q: StudioCalendar) {
    return this.s.calendar(r, q);
  }
  @Get("list") list(@Req() r: AuthRequest, @Query() q: StudioList) {
    return this.s.list(r, q);
  }
  @Patch(":id") update(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: StudioUpdate,
  ) {
    return this.s.update(r, id, b);
  }
  @Get(":id/detail") detail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.detail(r, id);
  }
  @Post(":id/grade") grade(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: QueueGrade,
  ) {
    return this.s.grade(r, id, b);
  }
  @Post("attempts/:id/focus") focus(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.focus(r, id);
  }
  @Post(":id/archive") archive(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: ExamReason,
  ) {
    return this.s.archive(r, id, b);
  }
  @Post(":id/reopen") reopen(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: ExamReason,
  ) {
    return this.s.reopen(r, id, b);
  }
  @Post(":id/transfer") transfer(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: ExamReason,
  ) {
    return this.s.transfer(r, id, b);
  }
  @Post(":id/levels") levels(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: TransferLevel,
  ) {
    return this.s.levelPreview(r, id, b);
  }
}
