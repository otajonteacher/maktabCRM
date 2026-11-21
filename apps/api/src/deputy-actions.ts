import {
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  ForbiddenException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from "@nestjs/common";
import { Transform } from "class-transformer";
import { Prisma } from "@prisma/client";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { Authenticated, AuthRequest } from "./security";
import { DeputyPortalService } from "./deputy-portal";
import { JournalService } from "./journal";
import { KpiStudioCore } from "./kpi-studio-core";
import { KpiStudioCycles } from "./kpi-studio-cycles";
import { criteriaOf } from "./kpi-studio-rules";
import { SettingsError, termLocked } from "./settings-rules";
import { dateOnly, schoolToday } from "./student-rules";
import { audit } from "./audit";
export class ObservationBody {
  @IsUUID() cycleId!: string;
  @IsUUID() assignmentId!: string;
  @IsInt() @Min(0) version!: number;
  @IsISO8601({ strict: true }) date!: string;
  @IsArray()
  @ArrayMinSize(5)
  @ArrayMaxSize(5)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(5, { each: true })
  scores!: number[];
  @IsString() @MaxLength(500) comment = "";
}
export class CorrectionBody {
  @IsUUID() requestKey!: string;
  @IsUUID() lessonId!: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;
}
export class CorrectionDecision {
  @IsInt() @Min(0) version!: number;
  @IsIn(["APPROVED", "REJECTED"]) decision!: "APPROVED" | "REJECTED";
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;
  @IsInt() @Min(1) @Max(24) hours = 4;
}
@Injectable()
export class DeputyActions {
  constructor(
    readonly deputy: DeputyPortalService,
    readonly journal: JournalService,
    readonly kpi: KpiStudioCore,
    readonly cycles: KpiStudioCycles,
  ) {}
  async observation(r: AuthRequest, b: ObservationBody) {
    const prepared = await this.deputy.run(r, async (tx) => {
      const a = await this.kpi.access(tx, r);
      if (!a.write) throw new ForbiddenException();
      const cycle = await this.kpi.cycle(tx, r, b.cycleId),
        assignment = await tx.kpiAssignment.findFirst({
          where: {
            id: b.assignmentId,
            cycleId: b.cycleId,
            schoolId: r.actor.schoolId,
            evaluatorId: r.actor.id,
            revokedAt: null,
          },
        });
      if (!assignment) throw new NotFoundException();
      const k = criteriaOf(cycle.spec).find(
        (k) => k.key === assignment.criterionKey,
      );
      if (
        !k ||
        k.type === "AUTO" ||
        !/ochiq\s*dars/i.test(k.name) ||
        k.method === "BOOLEAN"
      )
        throw new ForbiddenException();
      if (
        b.date.slice(0, 10) > schoolToday() ||
        dateOnly(b.date.slice(0, 10)) < cycle.term.startDate ||
        dateOnly(b.date.slice(0, 10)) > cycle.term.endDate
      )
        throw new SettingsError(
          "Kuzatuv sanasi baholash davrida va bugundan keyin bo‘lmasin.",
        );
      const points = new Prisma.Decimal(b.scores.reduce((n, x) => n + x, 0))
        .div(25)
        .mul(k.weight)
        .toDecimalPlaces(2)
        .toNumber();
      return { points };
    });
    const fields = [
      "Dars maqsadi va tuzilishi",
      "O‘quvchilarni jalb qilish",
      "Metodika va ko‘rgazma",
      "Vaqtdan foydalanish",
      "Xulosa va uy vazifasi",
    ];
    const comment = [
      `Ochiq dars: ${b.date.slice(0, 10)}`,
      ...fields.map((f, i) => `${f}: ${b.scores[i]}/5`),
      b.comment,
    ].join("\n");
    return this.cycles.rate(r, b.cycleId, {
      reason: "O‘IBDO‘ ochiq darsni baholadi",
      cells: [
        {
          assignmentId: b.assignmentId,
          version: b.version,
          points: prepared.points,
          comment,
        },
      ],
    });
  }
  teacherOptions(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      if (r.actor.role !== "TEACHER") throw new ForbiddenException();
      const a = await this.journal.access(tx, r);
      if (!a.staffId) throw new ForbiddenException();
      const rows = await tx.journalLesson.findMany({
        where: {
          schoolId: r.actor.schoolId,
          teacherId: a.staffId,
          cancelled: false,
          date: { lte: dateOnly(schoolToday()) },
          termId: {
            in: (
              await tx.term.findMany({
                where: {
                  schoolId: r.actor.schoolId,
                  academicYear: { status: "ACTIVE" },
                },
                select: { id: true },
              })
            ).map((t) => t.id),
          },
        },
        select: {
          id: true,
          date: true,
          ordinal: true,
          subjectName: true,
          scopeName: true,
        },
        orderBy: [{ date: "desc" }, { ordinal: "asc" }],
        take: 200,
      });
      return { items: rows };
    });
  }
  request(r: AuthRequest, b: CorrectionBody) {
    return this.journal.transaction(r, async (tx) => {
      if (r.actor.role !== "TEACHER") throw new ForbiddenException();
      const a = await this.journal.access(tx, r);
      if (!a.staffId) throw new ForbiddenException();
      const l = await this.journal.lesson(tx, r, b.lessonId, a);
      if (
        l.teacherId !== a.staffId ||
        l.cancelled ||
        l.date > dateOnly(schoolToday())
      )
        throw new ForbiddenException();
      const term = await this.journal.term(tx, r, l.termId),
        state = await tx.journalTermState.findUnique({
          where: { termId: term.id },
        });
      if (termLocked(term, state, schoolToday()))
        throw new SettingsError(
          "Yopilgan chorak uchun direktorga murojaat qiling.",
          409,
        );
      const prior = await tx.journalCorrectionRequest.findUnique({
        where: {
          schoolId_requesterId_requestKey: {
            schoolId: r.actor.schoolId,
            requesterId: r.actor.id,
            requestKey: b.requestKey,
          },
        },
      });
      if (prior) {
        if (prior.lessonId !== l.id || prior.reason !== b.reason)
          throw new SettingsError(
            "So‘rov kaliti boshqa ma’lumot bilan ishlatilgan.",
            409,
          );
        return { id: prior.id, state: prior.state, replayed: true };
      }
      const pending = await tx.journalCorrectionRequest.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          lessonId: l.id,
          requesterId: r.actor.id,
          state: "PENDING",
        },
      });
      if (pending)
        return { id: pending.id, state: pending.state, replayed: true };
      const row = await tx.journalCorrectionRequest.create({
        data: {
          schoolId: r.actor.schoolId,
          lessonId: l.id,
          requesterId: r.actor.id,
          requestKey: b.requestKey,
          reason: b.reason,
        },
      });
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "JOURNAL_CORRECTION_REQUESTED",
        entityId: row.id,
        after: { lessonId: l.id, state: row.state },
        reason: b.reason,
      });
      return { id: row.id, state: row.state };
    });
  }
  decide(r: AuthRequest, id: string, b: CorrectionDecision) {
    return this.journal.transaction(r, async (tx) => {
      const c = await this.deputy.context(tx, r);
      this.deputy.require(c, "grades", "grade");
      const row = await tx.journalCorrectionRequest.findFirst({
        where: { id, schoolId: r.actor.schoolId },
      });
      if (!row) throw new NotFoundException();
      if (row.state !== "PENDING" || row.version !== b.version)
        throw new SettingsError("So‘rov yangilangan. Qayta oching.", 409);
      const grant =
        b.decision === "APPROVED"
          ? await this.journal.grantWithin(tx, r, row.lessonId, {
              userId: row.requesterId,
              expiresAt: new Date(Date.now() + b.hours * 3600000).toISOString(),
              reason: b.reason,
            })
          : null;
      await tx.journalCorrectionRequest.update({
        where: { id, version: b.version },
        data: {
          state: b.decision,
          version: { increment: 1 },
          decidedAt: new Date(),
          decidedById: r.actor.id,
          decisionReason: b.reason,
          grantId: grant?.id ?? null,
        },
      });
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "JOURNAL_CORRECTION_DECIDED",
        entityId: id,
        before: { state: row.state, version: row.version },
        after: {
          state: b.decision,
          lessonId: row.lessonId,
          grantId: grant?.id ?? null,
        },
        reason: b.reason,
      });
      return { id, state: b.decision };
    });
  }
}
@Controller("deputy")
@Authenticated()
export class DeputyActionsController {
  constructor(readonly s: DeputyActions) {}
  @Post("kpi/observation") observation(
    @Req() r: AuthRequest,
    @Body() b: ObservationBody,
  ) {
    return this.s.observation(r, b);
  }
  @Post("requests/:id/decide") decide(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: CorrectionDecision,
  ) {
    return this.s.decide(r, id, b);
  }
}
@Controller("journal/correction-requests")
@Authenticated()
export class JournalCorrectionController {
  constructor(readonly s: DeputyActions) {}
  @Get("options") options(@Req() r: AuthRequest) {
    return this.s.teacherOptions(r);
  }
  @Post() request(@Req() r: AuthRequest, @Body() b: CorrectionBody) {
    return this.s.request(r, b);
  }
}
