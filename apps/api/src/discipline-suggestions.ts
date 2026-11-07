import { Injectable, ForbiddenException } from "@nestjs/common";
import { DisciplineService } from "./discipline";
import { CommunityTx, fail } from "./community-core";
import { AuthRequest } from "./security";
import { rulesOf, stamp } from "./discipline-rules";
import { dateOnly } from "./student-rules";
import { schoolClock } from "./school-clock";
import * as D from "./discipline-dto";
@Injectable()
export class DisciplineSuggestions {
  constructor(readonly s: DisciplineService) {}
  async rows(tx: CommunityTx, r: AuthRequest, q: D.DisciplineQuery) {
    const a = await this.s.access(tx, r);
    if (a.personal || (!a.manage && !a.homerooms.length))
      throw new ForbiddenException();
    const term = await this.s.term(tx, r, q.termId),
      criteria = await tx.studentPointCriterion.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          ...(q.kind ? { kind: q.kind } : {}),
        },
        take: 501,
      }),
      today = schoolClock().date;
    const dateFrom = dateOnly(today);
    dateFrom.setUTCDate(dateFrom.getUTCDate() - 7);
    const lessons = await tx.journalLesson.findMany({
      where: {
        schoolId: r.actor.schoolId,
        termId: term.id,
        cancelled: false,
        date: { gte: dateFrom, lte: dateOnly(today) },
      },
      select: { id: true, date: true },
      take: 5001,
    });
    if (lessons.length > 5000) fail("Takliflar davri katta.", 413);
    const participants = await tx.journalParticipant.findMany({
      where: {
        schoolId: r.actor.schoolId,
        lessonId: { in: lessons.map((l) => l.id) },
        attendance: { in: ["LATE", "ABSENT"] },
        ...(!a.manage ? { classId: { in: a.homerooms } } : {}),
        ...(q.classId ? { classId: q.classId } : {}),
      },
      take: 5001,
    });
    if (participants.length > 5000) fail("Takliflar hajmi katta.", 413);
    const dismissed = await tx.disciplineDismissal.findMany({
      where: { schoolId: r.actor.schoolId },
      select: { sourceKey: true },
      take: 10001,
    });
    if (dismissed.length > 10000) fail("Takliflar arxivini toraytiring.", 413);
    const items: {
      sourceKey: string;
      studentId: string;
      classId: string;
      lessonId: string | undefined;
      criterionId: string;
      criterionName: string;
      points: number;
      kind: string;
      date: string;
      note: string;
    }[] = [];
    for (const p of participants) {
      const lesson = lessons.find((l) => l.id === p.lessonId)!;
      for (const c of criteria) {
        const source = rulesOf(c.rules, c.points).source;
        if (source !== (p.attendance === "LATE" ? "LATE" : "ABSENT")) continue;
        const sourceKey = "att:" + p.lessonId + ":" + p.studentId + ":" + c.id;
        if (dismissed.some((d) => d.sourceKey === sourceKey)) continue;
        items.push({
          sourceKey,
          studentId: p.studentId,
          classId: p.classId,
          lessonId: p.lessonId,
          criterionId: c.id,
          criterionName: c.name,
          points: c.points,
          kind: c.kind,
          date: stamp(lesson.date),
          note:
            "Davomat ma’lumotidan taklif: " +
            (source === "LATE" ? "kechikish" : "sababsiz yo‘qlik"),
        });
      }
    }
    const previousMonth = new Date(
        Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 2, 1),
      ),
      monthFrom = stamp(previousMonth),
      monthTo = today.slice(0, 7) + "-01";
    const monthlyCriteria = criteria.filter(
      (c) =>
        rulesOf(c.rules, c.points).source === "ATTENDANCE" &&
        c.kind === "REWARD",
    );
    if (monthlyCriteria.length && monthFrom >= stamp(term.startDate)) {
      const monthlyLessons = await tx.journalLesson.findMany({
        where: {
          schoolId: r.actor.schoolId,
          termId: term.id,
          cancelled: false,
          date: { gte: dateOnly(monthFrom), lt: dateOnly(monthTo) },
        },
        select: { id: true },
        take: 5001,
      });
      if (monthlyLessons.length > 5000) fail("Oylik davomat hajmi katta.", 413);
      const attendance = await tx.journalParticipant.findMany({
        where: {
          schoolId: r.actor.schoolId,
          lessonId: { in: monthlyLessons.map((l) => l.id) },
          ...(!a.manage ? { classId: { in: a.homerooms } } : {}),
          ...(q.classId ? { classId: q.classId } : {}),
        },
        select: { studentId: true, classId: true, attendance: true },
        take: 50001,
      });
      if (attendance.length > 50000) fail("Oylik davomat hajmi katta.", 413);
      const groups = new Map<string, typeof attendance>();
      for (const p of attendance) {
        const g = groups.get(p.studentId) || [];
        g.push(p);
        groups.set(p.studentId, g);
      }
      for (const [studentId, rows] of groups) {
        if (
          !rows.length ||
          rows.some((p) => !["PRESENT", "LATE"].includes(p.attendance))
        )
          continue;
        for (const c of monthlyCriteria) {
          const sourceKey =
            "month:" + monthFrom.slice(0, 7) + ":" + studentId + ":" + c.id;
          if (dismissed.some((d) => d.sourceKey === sourceKey)) continue;
          items.push({
            sourceKey,
            studentId,
            classId: rows[0].classId,
            lessonId: undefined,
            criterionId: c.id,
            criterionName: c.name,
            points: c.points,
            kind: c.kind,
            date: today,
            note:
              monthFrom.slice(0, 7) +
              " oyidagi ochilgan " +
              rows.length +
              " ta darsda 100% qatnashgan. Noma’lum/sababsiz/sababli yo‘qlik yo‘q.",
          });
        }
      }
    }
    const excellent = criteria.filter(
      (c) =>
        rulesOf(c.rules, c.points).source === "EXCELLENT" &&
        c.kind === "REWARD",
    );
    if (
      excellent.length &&
      dateOnly(today).getTime() >= term.endDate.getTime() - 6 * 86400000 &&
      today <= stamp(term.endDate)
    ) {
      const enrollments = await tx.classEnrollment.findMany({
        where: {
          schoolId: r.actor.schoolId,
          schoolClass: { academicYearId: term.academicYearId },
          ...(!a.manage ? { classId: { in: a.homerooms } } : {}),
          ...(q.classId ? { classId: q.classId } : {}),
          startDate: { lte: dateOnly(today) },
          endDate: { gt: dateOnly(today) },
        },
        select: { studentId: true, classId: true },
        take: 5001,
      });
      if (enrollments.length > 5000) fail("O‘quvchilar chegarasi.", 413);
      const results = await this.s.core.journal.resultRows(
        tx,
        r,
        term.id,
        enrollments.map((p) => p.studentId),
      );
      const plans = await tx.classTeachingPlan.findMany({
        where: {
          schoolId: r.actor.schoolId,
          classId: { in: enrollments.map((p) => p.classId) },
          startDate: { lte: dateOnly(today) },
          endDate: { gt: dateOnly(today) },
          subject: { active: true, graded: true },
        },
        select: { classId: true, subjectId: true },
      });
      for (const p of enrollments) {
        const grades = results.filter((x) => x.studentId === p.studentId);
        const expected = [
          ...new Set(
            plans
              .filter((x) => x.classId === p.classId)
              .map((x) => x.subjectId),
          ),
        ];
        if (
          !expected.length ||
          expected.some((id) => !grades.some((g) => g.subjectId === id))
        )
          continue;
        if (
          !grades.length ||
          grades.some(
            (x) => x.status !== "READY" || x.value === null || x.value < 86,
          )
        )
          continue;
        for (const c of excellent) {
          const sourceKey =
            "excellent:" + term.id + ":" + p.studentId + ":" + c.id;
          if (dismissed.some((d) => d.sourceKey === sourceKey)) continue;
          items.push({
            sourceKey,
            studentId: p.studentId,
            classId: p.classId,
            lessonId: undefined,
            criterionId: c.id,
            criterionName: c.name,
            points: c.points,
            kind: c.kind,
            date: today,
            note:
              term.name +
              " yakunidagi joriy hisob: " +
              grades.length +
              " ta baholangan fandan 86 va yuqori. Tasdiqlashda natijalar qayta tekshiriladi.",
          });
        }
      }
    }
    const people = await tx.student.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: [...new Set(items.map((x) => x.studentId))] },
        status: { in: ["ACTIVE", "PROBATION", "PAUSED"] },
      },
      select: { id: true },
    });
    const classes = await tx.schoolClass.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: [...new Set(items.map((x) => x.classId))] },
      },
      select: { id: true, grade: true },
    });
    const eligible = items.filter(
      (x) =>
        people.some((p) => p.id === x.studentId) &&
        rulesOf(
          criteria.find((c) => c.id === x.criterionId)!.rules,
        ).grades.includes(classes.find((c) => c.id === x.classId)?.grade || 0),
    );
    return {
      items: eligible.slice(0, 500),
      termId: term.id,
      note: "Takliflar avtomatik ball bermaydi. Davomatdagi kechikish va sababsiz yo‘qliklar manbadan qayta tekshiriladi.",
    };
  }
  list(r: AuthRequest, q: D.DisciplineQuery) {
    return this.s.run(r, (tx) => this.rows(tx, r, q), true);
  }
  decide(r: AuthRequest, b: D.DisciplineSuggestion) {
    return this.s.run(r, async (tx) => {
      const a = await this.s.access(tx, r);
      if (a.personal) throw new ForbiddenException();
      const existing = await tx.disciplineDismissal.findUnique({
        where: {
          schoolId_sourceKey: {
            schoolId: r.actor.schoolId,
            sourceKey: b.sourceKey,
          },
        },
      });
      if (existing) return { decided: true };
      const penalty = await this.rows(
          tx,
          r,
          Object.assign(new D.DisciplineQuery(), {
            termId: b.termId,
            kind: "PENALTY",
          }),
        ),
        reward = await this.rows(
          tx,
          r,
          Object.assign(new D.DisciplineQuery(), {
            termId: b.termId,
            kind: "REWARD",
          }),
        );
      const item = [...penalty.items, ...reward.items].find(
        (x) => x.sourceKey === b.sourceKey,
      );
      if (!item) fail("Taklif eskirgan yoki ruxsat yo‘q.", 409);
      if (b.accept)
        await this.s.giveIn(
          tx,
          r,
          Object.assign(new D.DisciplineGive(), {
            requestKey: b.requestKey,
            criterionId: item.criterionId,
            classId: item.classId,
            ...(item.lessonId ? { lessonId: item.lessonId } : {}),
            date: item.date,
            studentIds: [item.studentId],
            note: item.note + " · " + b.reason,
          }),
        );
      await tx.disciplineDismissal.create({
        data: {
          schoolId: r.actor.schoolId,
          sourceKey: b.sourceKey,
          actorId: r.actor.id,
          reason: b.reason,
        },
      });
      await this.s.audit(
        tx,
        r,
        b.accept ? "SUGGESTION_ACCEPTED" : "SUGGESTION_REJECTED",
        b.sourceKey,
        { accepted: b.accept },
        undefined,
        b.reason,
      );
      return { decided: true };
    });
  }
}
