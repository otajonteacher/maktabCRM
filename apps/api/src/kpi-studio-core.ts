import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { CommunityCore, CommunityTx, fail, json } from "./community-core";
import { AuthRequest } from "./security";
import { dateOnly, schoolToday } from "./student-rules";
import { KpiTemplateSpec } from "./kpi-studio-dto";
import { KpiPerson } from "./kpi-studio-rules";
@Injectable()
export class KpiStudioCore {
  constructor(readonly community: CommunityCore) {}
  async access(tx: CommunityTx, r: AuthRequest) {
    const a = await this.community.access(tx, r);
    if (
      r.actor.role === "ASSISTANT" &&
      a.canKpiRead &&
      !(await tx.staffProfile.count({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          active: true,
          employmentStatus: { not: "LEFT" },
          startDate: { lte: dateOnly(schoolToday()) },
        },
      }))
    )
      throw new ForbiddenException();
    return {
      read: !!r.technicalAdmin || a.canKpiRead,
      write: !!r.technicalAdmin || a.canKpiWrite,
      director: r.actor.role === "DIRECTOR",
      prepare: !!r.technicalAdmin,
      userId: r.actor.id,
    };
  }
  run<T>(
    r: AuthRequest,
    work: (tx: CommunityTx) => Promise<T>,
    mode: "read" | "write" | "director" | "own" = "read",
  ) {
    return this.community.journal.transaction(
      r,
      async (tx) => {
        const a = await this.access(tx, r);
        if (
          (mode === "director" && !a.director) ||
          (mode === "write" && !a.write) ||
          (mode === "read" && !a.read)
        )
          throw new ForbiddenException();
        return work(tx);
      },
      mode === "read" || mode === "own",
    );
  }
  record(
    tx: CommunityTx,
    r: AuthRequest,
    action: string,
    id: string,
    data: unknown,
    reason?: string,
    before?: unknown,
  ) {
    return this.community.record(
      tx,
      r,
      "KPI_STUDIO_" + action,
      id,
      data,
      before,
      reason,
    );
  }
  async cycle(tx: CommunityTx, r: AuthRequest, id: string) {
    const c = await tx.kpiCycle.findFirst({
      where: { schoolId: r.actor.schoolId, id },
    });
    if (!c) throw new NotFoundException();
    const [template, term] = await Promise.all([
      tx.kpiTemplateVersion.findFirstOrThrow({
        where: { schoolId: r.actor.schoolId, id: c.templateVersionId },
      }),
      tx.term.findFirstOrThrow({
        where: { schoolId: r.actor.schoolId, id: c.termId },
        include: { academicYear: { select: { name: true } } },
      }),
    ]);
    return {
      ...c,
      template,
      term,
      spec: template.spec as unknown as KpiTemplateSpec,
    };
  }
  async approver(
    tx: CommunityTx,
    r: AuthRequest,
    c: { approverIds: string[] },
  ) {
    const a = await this.access(tx, r);
    if (!a.director && !r.technicalAdmin && (!a.write || !c.approverIds.includes(r.actor.id)))
      throw new ForbiddenException();
  }
  version(row: { version: number }, expected: number) {
    if (row.version !== expected)
      fail("Ma’lumot yangilangan. Sahifani qayta oching.", 409);
  }
  async ownStaff(tx: CommunityTx, r: AuthRequest) {
    if (!["TEACHER", "ASSISTANT", "ACCOUNTANT"].includes(r.actor.role))
      throw new ForbiddenException();
    const p = await tx.staffProfile.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        userId: r.actor.id,
        active: true,
        employmentStatus: { not: "LEFT" },
      },
      select: { id: true },
    });
    if (!p) throw new ForbiddenException();
    return p.id;
  }
  async evaluator(tx: CommunityTx, sid: string, id: string) {
    const u = await tx.user.findFirst({
      where: {
        id,
        schoolId: sid,
        active: true,
        mustChangePassword: false,
        role: { in: ["DIRECTOR", "ASSISTANT"] },
      },
      select: {
        id: true,
        name: true,
        role: true,
        staff: {
          select: {
            active: true,
            employmentStatus: true,
            startDate: true,
            staffType: true,
          },
        },
      },
    });
    if (
      !u ||
      (u.role === "ASSISTANT" &&
        (!u.staff?.active ||
          u.staff.employmentStatus === "LEFT" ||
          u.staff.startDate > dateOnly(schoolToday()) ||
          !(await tx.communityPermission.count({
            where: {
              schoolId: sid,
              userId: id,
              canKpiRead: true,
              canKpiWrite: true,
            },
          }))))
    )
      throw new ForbiddenException();
    return u;
  }
  async person(
    tx: CommunityTx,
    sid: string,
    staffId: string,
  ): Promise<KpiPerson> {
    const p = await tx.staffProfile.findFirst({
      where: { schoolId: sid, id: staffId },
      select: {
        id: true,
        employeeNo: true,
        firstName: true,
        lastName: true,
        middleName: true,
        staffType: true,
        position: true,
        userId: true,
        startDate: true,
        subjects: {
          where: { active: true },
          select: { subject: { select: { id: true, name: true } } },
        },
        homeroomClasses: { where: { active: true }, select: { code: true } },
      },
    });
    if (!p) throw new NotFoundException();
    return {
      id: p.id,
      name: [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" "),
      employeeNo: p.employeeNo,
      staffType: p.staffType,
      position: p.position,
      userId: p.userId,
      startDate: p.startDate.toISOString().slice(0, 10),
      subjects: p.subjects.map((x) => x.subject),
      homeroom: p.homeroomClasses.map((x) => x.code),
    };
  }
}
