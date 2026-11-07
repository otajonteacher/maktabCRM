import {
  Controller,
  Get,
  Post,
  Req,
  Query,
  Body,
  Param,
  ParseUUIDPipe,
  Res,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  Injectable,
  CanActivate,
  ExecutionContext,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { FinanceImports } from "./finance-import";
import { FinanceImportQuery, FinanceImportConfirm } from "./finance-import-dto";
import { ImportUploadSlots } from "./import-upload";
import { XLSX_MIME } from "./xlsx-workbook";
@Injectable()
export class FinanceImportUpload implements CanActivate {
  constructor(
    readonly imports: FinanceImports,
    readonly slots: ImportUploadSlots,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const r = ctx.switchToHttp().getRequest<AuthRequest>(),
      res = ctx.switchToHttp().getResponse<Response>();
    await this.imports.preflight(r, r.query.kind);
    await this.slots.reserve(r, "finance");
    const release = () => this.slots.release(r);
    r.once("aborted", release);
    res.once("finish", release);
    res.once("close", release);
    return true;
  }
}
@Controller("finance/imports")
@Authenticated()
export class FinanceImportController {
  constructor(readonly imports: FinanceImports) {}
  @Get("catalog") catalog(@Req() r: AuthRequest) {
    return this.imports.catalog(r);
  }
  @Get("template") async template(
    @Req() r: AuthRequest,
    @Query() q: FinanceImportQuery,
    @Res() res: Response,
  ) {
    const bytes = await this.imports.template(r, q);
    res
      .set({
        "Content-Type": XLSX_MIME,
        "Content-Disposition": 'attachment; filename="moliya-namuna.xlsx"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(bytes);
  }
  @Post("preview")
  @UseGuards(FinanceImportUpload)
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
    }),
  )
  preview(
    @Req() r: AuthRequest,
    @Query() q: FinanceImportQuery,
    @UploadedFile()
    file: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.imports.preview(r, q, file);
  }
  @Get(":id") get(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.imports.get(r, id);
  }
  @Get(":id/errors") async errors(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const bytes = await this.imports.errors(r, id);
    res
      .set({
        "Content-Type": XLSX_MIME,
        "Content-Disposition": 'attachment; filename="moliya-xatolari.xlsx"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(bytes);
  }
  @Post(":id/confirm") confirm(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: FinanceImportConfirm,
  ) {
    return this.imports.confirm(r, id, b);
  }
}
