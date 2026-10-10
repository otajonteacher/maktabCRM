import {
  BadRequestException,
  Body,
  Controller,
  HttpException,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Response } from "express";
import { Database } from "./database";
import { GroupService } from "./groups";
import { GroupExportBody } from "./group-dto";
import { actionDate, GroupError, rosterRelation } from "./group-rules";
import { AuthRequest, Director } from "./security";
import { digest } from "./crypto";
import { templateParts, zipParts, GROUP_HEADERS } from "./teacher-xlsx";
import { worksheet, XLSX_MIME } from "./xlsx-workbook";

type ExportRow = {
  studentNo: string;
  lastName: string;
  firstName: string;
  middleName: string;
  groupCode: string | null;
};
@Injectable()
export class GroupExportService {
  private readonly active = new Set<string>();
  constructor(
    private readonly db: Database,
    private readonly groups: GroupService,
  ) {}
  private async reserve(req: AuthRequest) {
    if (this.active.has(req.actor.id) || this.active.size >= 2)
      throw new HttpException("Busy", 429);
    this.active.add(req.actor.id);
    try {
      const key = digest("limit:group-export:" + req.actor.id);
      const [row] = await this.db.$queryRaw<{ hits: number }[]>`
        INSERT INTO "RateLimit" ("key","hits","expiresAt") VALUES (${key},1,NOW()+INTERVAL '15 minutes')
        ON CONFLICT ("key") DO UPDATE SET "hits"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN 1 ELSE "RateLimit"."hits"+1 END,
          "expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN NOW()+INTERVAL '15 minutes' ELSE "RateLimit"."expiresAt" END RETURNING "hits"`;
      if (row.hits > 5) throw new HttpException("Limited", 429);
    } catch (error) {
      this.active.delete(req.actor.id);
      throw error;
    }
  }
  async export(req: AuthRequest, schemeId: string, body: GroupExportBody) {
    if ((body.scope === "GROUP") !== !!body.groupId)
      throw new BadRequestException();
    const date = actionDate(body.date);
    await this.reserve(req);
    let bytes: Buffer | undefined;
    try {
      // Recheck actor, session and director role under locks before selecting data.
      // Data, required audit and permission checks share the school transaction.
      return await this.groups.write(req, async (tx) => {
        const scheme = await this.groups.scheme(
          tx,
          req.actor.schoolId,
          schemeId,
        );
        if (date < scheme.startDate || date >= scheme.endDate)
          throw new GroupError("GROUP_PERIOD", 400);
        if (body.groupId) {
          const group = await this.groups.group(
            tx,
            req.actor.schoolId,
            body.groupId,
          );
          if (group.schemeId !== schemeId || group.deletedAt)
            throw new NotFoundException();
        }
        const relation = rosterRelation(req.actor.schoolId, schemeId, date, {
          q: body.q,
          state:
            body.scope === "UNASSIGNED"
              ? "UNASSIGNED"
              : body.scope === "GROUP"
                ? "ASSIGNED"
                : "ALL",
          groupId: body.groupId,
        });
        const rows = await tx.$queryRaw<ExportRow[]>(Prisma.sql`
          SELECT s."studentNo",s."lastName",s."firstName",s."middleName",g."code" AS "groupCode" ${relation}
          ORDER BY c."grade",c."label",regexp_replace(s."studentNo",'[0-9]+$',''),substring(s."studentNo" FROM '[0-9]+$')::numeric ASC NULLS LAST,s."studentNo",s."id" LIMIT 5001`);
        if (rows.length > 5000) throw new GroupError("GROUP_EXPORT_LIMIT");
        const parts = templateParts([], "groups");
        try {
          parts["xl/worksheets/sheet2.xml"] = worksheet(
            [
              GROUP_HEADERS,
              ...rows.map((r) => [
                r.studentNo,
                r.lastName,
                r.firstName,
                r.middleName,
                r.groupCode || "",
              ]),
            ],
            [24, 26, 24, 30, 24],
            4 * 1024 * 1024,
          );
        } catch (error) {
          if (error instanceof RangeError)
            throw new GroupError("GROUP_EXPORT_LIMIT");
          throw error;
        }
        bytes = await zipParts(parts);
        if (bytes.length > 5 * 1024 * 1024)
          throw new GroupError("GROUP_EXPORT_LIMIT");
        await this.groups.record(tx, req, "GROUP_EXPORT_PREPARED", schemeId, {
          scope: body.scope,
          date: body.date,
          groupId: body.groupId || null,
          students: rows.length,
          format: "XLSX",
        });
        return {
          bytes,
          filename:
            "guruhlar-" + body.scope.toLowerCase() + "-" + body.date + ".xlsx",
        };
      });
    } catch (error) {
      bytes?.fill(0);
      throw error;
    } finally {
      this.active.delete(req.actor.id);
    }
  }
}
@Controller("groups")
@Director()
export class GroupExportController {
  constructor(private readonly service: GroupExportService) {}
  @Post("schemes/:id/export") async export(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: GroupExportBody,
    @Res() res: Response,
  ) {
    if (Object.keys(req.query).length) throw new BadRequestException();
    const result = await this.service.export(req, id, body);
    const clear = () => result.bytes.fill(0);
    res.once("finish", clear);
    res.once("close", clear);
    res
      .type(XLSX_MIME)
      .setHeader(
        "Content-Disposition",
        `attachment; filename="${result.filename}"`,
      );
    res.setHeader("Cache-Control", "private, no-store");
    res.send(result.bytes);
  }
}
