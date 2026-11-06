import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { KpiStudioCore } from "./kpi-studio-core";
import { KpiStudioTemplates } from "./kpi-studio-templates";
import { KpiStudioCycles } from "./kpi-studio-cycles";
import { KpiStudioResults } from "./kpi-studio-results";
import { KpiStudioWorker } from "./kpi-studio-worker";
import * as D from "./kpi-studio-dto";
@Controller("kpi/studio")
@Authenticated()
export class KpiStudioController {
  constructor(
    readonly core: KpiStudioCore,
    readonly templates: KpiStudioTemplates,
    readonly cycles: KpiStudioCycles,
    readonly results: KpiStudioResults,
    readonly worker: KpiStudioWorker,
  ) {}
  @Get("meta") meta(@Req() r: AuthRequest) {
    return this.templates.meta(r);
  }
  @Post("templates") create(
    @Req() r: AuthRequest,
    @Body() b: D.KpiTemplateCreate,
  ) {
    return this.templates.create(r, b);
  }
  @Post("templates/starters") starters(
    @Req() r: AuthRequest,
    @Body() b: D.KpiStarter,
  ) {
    return this.templates.starters(r, b);
  }
  @Post("templates/:id") save(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiTemplateSave,
  ) {
    return this.templates.save(r, id, b);
  }
  @Post("templates/:id/approve") approveTemplate(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiVersion,
  ) {
    return this.templates.approve(r, id, b);
  }
  @Post("templates/:id/copy") copy(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiTemplateCopy,
  ) {
    return this.templates.copy(r, id, b);
  }
  @Post("simulate") simulate(@Req() r: AuthRequest, @Body() b: D.KpiSimulate) {
    return this.templates.simulate(r, b);
  }
  @Get("cycles") list(@Req() r: AuthRequest, @Query() q: D.KpiList) {
    return this.cycles.list(r, q);
  }
  @Post("cycles") createCycle(
    @Req() r: AuthRequest,
    @Body() b: D.KpiCycleCreate,
  ) {
    return this.cycles.create(r, b);
  }
  @Get("cycles/:id") overview(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.cycles.overview(r, id);
  }
  @Post("cycles/:id/stage") move(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiCycleMove,
  ) {
    return this.cycles.move(r, id, b);
  }
  @Post("cycles/:id/assignments") assign(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiAssignments,
  ) {
    return this.cycles.assign(r, id, b);
  }
  @Get("cycles/:id/matrix") matrix(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: D.KpiList,
  ) {
    return this.cycles.matrix(r, id, q);
  }
  @Post("cycles/:id/ratings") rate(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiRatingBatch,
  ) {
    return this.cycles.rate(r, id, b);
  }
  @Post("cycles/:id/refresh") refresh(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiVersion,
  ) {
    return this.cycles.refresh(r, id, b);
  }
  @Get("cycles/:id/review") review(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: D.KpiList,
  ) {
    return this.cycles.review(r, id, q);
  }
  @Post("cycles/:id/resolutions") resolve(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiResolve,
  ) {
    return this.cycles.resolve(r, id, b);
  }
  @Post("cycles/:id/staff/:staffId") participant(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("staffId", new ParseUUIDPipe()) staffId: string,
    @Body() b: D.KpiParticipantEdit,
  ) {
    return this.cycles.participant(r, id, staffId, b);
  }
  @Post("cycles/:id/remind") async remind(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiVersion,
  ) {
    await this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        await this.core.approver(tx, r, c);
        this.core.version(c, b.version);
        await this.core.record(tx, r, "REMINDER_REQUESTED", id, {}, b.reason);
      },
      "write",
    );
    return { count: await this.worker.remind(id) };
  }
  @Get("results") ranking(
    @Req() r: AuthRequest,
    @Query() q: D.KpiResultsQuery,
  ) {
    return this.results.list(r, q);
  }
  @Get("finals/:id") final(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.results.detail(r, id);
  }
  @Get("mine") mine(@Req() r: AuthRequest) {
    return this.results.mine(r);
  }
  @Post("finals/:id/appeals") appeal(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiAppealBody,
  ) {
    return this.results.appeal(r, id, b);
  }
  @Get("appeals") appeals(@Req() r: AuthRequest) {
    return this.results.appeals(r);
  }
  @Post("appeals/:id") respond(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiVersion,
  ) {
    return this.results.respond(r, id, b);
  }
  @Post("export") async export(
    @Req() r: AuthRequest,
    @Body() b: D.KpiExport,
    @Res() res: Response,
  ) {
    const bytes = await this.results.export(r, b),
      clear = () => bytes.fill(0);
    res.once("finish", clear);
    res.once("close", clear);
    res
      .type(
        b.format === "PDF"
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      )
      .setHeader(
        "Content-Disposition",
        'attachment; filename="kpi.' +
          (b.format === "PDF" ? "pdf" : "xlsx") +
          '"',
      );
    res.send(bytes);
  }
  @Post("results/estimate") estimate(
    @Req() r: AuthRequest,
    @Body() b: D.KpiEstimateBody,
  ) {
    return this.results.estimate(r, b);
  }
  @Post("cycles/:id/payroll") payroll(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiAdviceBody,
  ) {
    return this.results.propose(r, id, b);
  }
  @Get("payroll") advices(@Req() r: AuthRequest) {
    return this.results.advice(r);
  }
  @Post("payroll/:id") decide(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: D.KpiAdviceDecision,
  ) {
    return this.results.decideAdvice(r, id, b);
  }
  @Get("reminders") reminders(@Req() r: AuthRequest) {
    if (!["DIRECTOR", "ASSISTANT"].includes(r.actor.role))
      throw new ForbiddenException();
    return this.core.run(
      r,
      async (tx) => ({
        items: await tx.kpiReminder.findMany({
          where: { schoolId: r.actor.schoolId, userId: r.actor.id },
          select: {
            id: true,
            cycleId: true,
            body: true,
            createdAt: true,
            readAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
      }),
      "own",
    );
  }
  @Post("reminders/:id/read") readReminder(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.core.run(
      r,
      async (tx) => {
        const row = await tx.kpiReminder.findFirst({
          where: { id, schoolId: r.actor.schoolId, userId: r.actor.id },
        });
        if (!row) throw new ForbiddenException();
        await tx.kpiReminder.update({
          where: { id },
          data: { readAt: new Date() },
        });
        await this.core.record(tx, r, "REMINDER_READ", id, {});
        return { ok: true };
      },
      "own",
    );
  }
}
