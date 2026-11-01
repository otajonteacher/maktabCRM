import {createHash} from 'node:crypto';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Exam, ExamAttempt } from '@prisma/client';
import { AuthRequest } from './security';
import { ExamCore, ExamTx, ExamAccess, examJson } from './exam-core';
import { AnswersBody, ExamVersion, GradeBody, RetakeBody } from './exam-dto';
import { examFail, examStamp, ExamQuestionSnapshot, ExamAnswer, pointsOf, publicQuestions } from './exam-rules';
@Injectable()
export class ExamAttempts {
    constructor(readonly core: ExamCore) { }
    async pupil(tx: ExamTx, r: AuthRequest, e: Exam, a: ExamAccess, studentId: string, grading = false) {
        if (!a.manage && !(a.staffId && grading) && !(!grading && r.actor.role === 'STUDENT' && a.studentIds.includes(studentId)))
            throw new ForbiddenException();
        const p = await tx.examParticipant.findFirst({ where: { examId: e.id, studentId, schoolId: r.actor.schoolId, ...(!a.manage && a.staffId && grading ? { scope: { teacherId: a.staffId } } : {}) }, include: { scope: true } });
        if (!p)
            throw new NotFoundException();
        if (a.manage)
            return p;
        if (a.staffId && grading && p.scope.teacherId === a.staffId)
            return p;
        if (!grading && r.actor.role === 'STUDENT' && a.studentIds.includes(studentId))
            return p;
        throw new ForbiddenException();
    }
    async latest(tx: ExamTx, e: Exam, studentId: string) { return tx.examAttempt.findFirst({ where: { examId: e.id, schoolId: e.schoolId, studentId }, orderBy: { number: 'desc' } }); }
    async create(tx: ExamTx, r: AuthRequest, e: Exam, studentId: string, variantId: string, number = 1, from = e.startsAt, until = e.endsAt) { const variant = await tx.examVariant.findFirst({ where: { id: variantId, examId: e.id, schoolId: r.actor.schoolId } }); if (!variant)
        throw new NotFoundException(); const score = pointsOf(variant.questions as unknown as ExamQuestionSnapshot[], []); const attempt = await tx.examAttempt.create({ data: { schoolId: r.actor.schoolId, examId: e.id, studentId, variantId, number, availableFrom: from, availableUntil: until, answers: [], grading: examJson(score.grading), rawScore: score.rawScore, percent: score.percent } }); await this.core.record(tx, r, 'EXAM_ATTEMPT_CREATED', attempt.id, { examId: e.id, studentId, number }); return attempt; }
    async start(r: AuthRequest, id: string) {
        if (r.actor.role !== 'STUDENT')
            throw new ForbiddenException();
        return this.core.journal.transaction(r, async (tx) => {
            const a = await this.core.access(tx, r), e = await this.core.exam(tx, r, id, a), studentId = a.studentIds[0], p = await this.pupil(tx, r, e, a, studentId);
            await this.core.openPeriod(tx, e);
            if (e.mode !== 'ONLINE' || !['PLANNED', 'GRADING'].includes(e.status))
                examFail('Onlayn topshirish ochiq emas.');
            if (!await tx.student.count({ where: { id: studentId, schoolId: r.actor.schoolId, status: {in:['ACTIVE','PROBATION']} } }))
                throw new ForbiddenException();
            let attempt = await this.latest(tx, e, studentId);
            if (!attempt) {
                if (new Date() < e.startsAt || new Date() >= e.endsAt)
                    examFail('Imtihon vaqti hali boshlanmagan yoki tugagan.');
                attempt = await this.create(tx, r, e, studentId, p.variantId);
            }
            if (attempt.state === 'CREATED') {
                const now = new Date();
                if (now < attempt.availableFrom || now >= attempt.availableUntil || ((e.settings as any)?.lateMinutes!==undefined && attempt.number===1 && now.getTime()>e.startsAt.getTime()+Number((e.settings as any).lateMinutes)*60000))
                    examFail('Ushbu urinishning vaqti hali boshlanmagan yoki tugagan.');
                const deadline = new Date(Math.min(now.getTime() + e.duration * 60000, attempt.availableUntil.getTime()));
                attempt = await tx.examAttempt.update({ where: { id: attempt.id }, data: { state: 'ACTIVE', startedAt: now, deadline, version: { increment: 1 } } });
                await this.core.record(tx, r, 'EXAM_ATTEMPT_STARTED', attempt.id, { examId: id, number: attempt.number, deadline });
            }
            return this.view(tx, r, e, attempt, a);
        });
    }
    async view(tx: ExamTx, r: AuthRequest, e: Exam, attempt: ExamAttempt, a: ExamAccess) {
        const variant = await tx.examVariant.findFirst({ where: { id: attempt.variantId, examId: e.id, schoolId: r.actor.schoolId } });
        if (!variant)
            throw new NotFoundException();
        let questions = variant.questions as unknown as ExamQuestionSnapshot[];
        const settings=(e.settings||{}) as any;
        const hash=(id:string)=>createHash('sha256').update(attempt.id+':'+id).digest('hex');
        if(settings.shuffleQuestions)questions=[...questions].sort((a,b)=>hash(a.id).localeCompare(hash(b.id)));

        const grading = a.manage || !!a.staffId;
        return { id: attempt.id, studentId: attempt.studentId, number: attempt.number, state: attempt.state, version: attempt.version, startedAt: attempt.startedAt, deadline: attempt.deadline, availableFrom: attempt.availableFrom, availableUntil: attempt.availableUntil, submittedAt: attempt.submittedAt, answers: attempt.answers, questions: grading && ['GRADING', 'APPROVED', 'PUBLISHED', 'CANCELLED'].includes(e.status) ? questions : publicQuestions(questions).map(q=>({...q,...settings.shuffleOptions?{optionOrder:q.options.map((_,i)=>i).sort((a,b)=>hash(q.id+':'+a).localeCompare(hash(q.id+':'+b)))}:{}})), settings:{trackFocus:!!settings.trackFocus}, maxPoints: variant.maxPoints, ...(grading ? { grading: attempt.grading, rawScore: attempt.rawScore, percent: attempt.percent, note: attempt.note } : {}), correctionRequired: grading ? !!await tx.examDecision.count({ where: { schoolId: r.actor.schoolId, examId: e.id, kind: 'APPROVED' } }) : false, serverNow: new Date() };
    }
    async history(r: AuthRequest, id: string, studentId: string) { return this.core.journal.read(r, async (tx) => { const a = await this.core.access(tx, r), e = await this.core.exam(tx, r, id, a); await this.pupil(tx, r, e, a, studentId, true); if (a.staffId)
        await this.core.teacher(tx, r, a.staffId, e.subjectId, new Date(examStamp(e.startsAt))); return { items: await tx.examAttempt.findMany({ where: { examId: id, schoolId: r.actor.schoolId, studentId }, select: { id: true, number: true, state: true, rawScore: true, percent: true, submittedAt: true, version: true }, orderBy: { number: 'desc' }, take: 5 }) }; }); }
    async historical(r: AuthRequest, id: string, attemptId: string) { return this.core.journal.read(r, async (tx) => { const a = await this.core.access(tx, r), e = await this.core.exam(tx, r, id, a), attempt = await tx.examAttempt.findFirst({ where: { id: attemptId, examId: id, schoolId: r.actor.schoolId } }); if (!attempt)
        throw new NotFoundException(); await this.pupil(tx, r, e, a, attempt.studentId, true); if (!['GRADING', 'APPROVED', 'PUBLISHED', 'CANCELLED'].includes(e.status))
        examFail('Javoblarni ko‘rish bosqichi hali ochilmagan.'); if (a.staffId)
        await this.core.teacher(tx, r, a.staffId, e.subjectId, new Date(examStamp(e.startsAt))); return this.view(tx, r, e, attempt, a); }); }
    async get(r: AuthRequest, id: string, studentId: string) {
        return this.core.journal.transaction(r, async (tx) => {
            const a = await this.core.access(tx, r), e = await this.core.exam(tx, r, id, a);
            await this.pupil(tx, r, e, a, studentId, !!a.staffId || a.manage);
            if (!a.manage && !a.staffId)
                examFail('Savollarni boshlash tugmasi orqali oching.', 403);
            if (e.status !== 'GRADING')
                examFail('Baholash bosqichi ochiq emas.');
            await this.core.openPeriod(tx, e);
            if (a.staffId)
                await this.core.teacher(tx, r, a.staffId, e.subjectId, new Date(examStamp(e.startsAt)));
            let attempt = await this.latest(tx, e, studentId);
            const p = await tx.examParticipant.findUniqueOrThrow({ where: { examId_studentId_schoolId: { examId: id, studentId, schoolId: r.actor.schoolId } } });
            if (!attempt)
                attempt = await this.create(tx, r, e, studentId, p.variantId);
            return this.view(tx, r, e, attempt, a);
        });
    }
    async finish(tx: ExamTx, r: AuthRequest, attempt: ExamAttempt) { const state = attempt.rawScore === null ? 'SUBMITTED' : 'GRADED', saved = await tx.examAttempt.update({ where: { id: attempt.id }, data: { state, submittedAt: new Date(), version: { increment: 1 } } }); await this.core.record(tx, r, 'EXAM_ATTEMPT_SUBMITTED', attempt.id, { examId: attempt.examId, number: attempt.number, state }); return saved; }
    async answers(r: AuthRequest, attemptId: string, b: AnswersBody, submit = false) {
        if (r.actor.role !== 'STUDENT')
            throw new ForbiddenException();
        return this.core.journal.transaction(r, async (tx) => {
            const a = await this.core.access(tx, r), old = await tx.examAttempt.findFirst({ where: { id: attemptId, schoolId: r.actor.schoolId, studentId: { in: a.studentIds } } });
            if (!old)
                throw new NotFoundException();
            const e = await this.core.exam(tx, r, old.examId, a);
            await this.pupil(tx, r, e, a, old.studentId);
            await this.core.openPeriod(tx, e);
            if (!await tx.student.count({ where: { id: old.studentId, schoolId: r.actor.schoolId, status: {in:['ACTIVE','PROBATION']} } }))
                throw new ForbiddenException();
            if (e.mode !== 'ONLINE' || !['PLANNED', 'GRADING'].includes(e.status))
                examFail('Topshirish yopilgan.');
            this.core.version(old, b.version);
            if (old.state !== 'ACTIVE' || !old.deadline)
                examFail('Urinish faol emas.');
            if (new Date() >= old.deadline) {
                const saved = await this.finish(tx, r, old);
                return { ...await this.view(tx, r, e, saved, a), locked: true };
            }
            if (JSON.stringify(b.answers).length > 64000)
                examFail('Javoblar umumiy hajmi 64 ming belgidan oshmasin.', 400);
            const variant = await tx.examVariant.findFirstOrThrow({ where: { id: old.variantId, examId: e.id, schoolId: r.actor.schoolId } }), questions = variant.questions as unknown as ExamQuestionSnapshot[], answers = b.answers.map(answer => ({ ...answer })), score = pointsOf(questions, answers);
            let saved = await tx.examAttempt.update({ where: { id: old.id }, data: { answers: examJson(answers), grading: examJson(score.grading), rawScore: score.rawScore, percent: score.percent, version: { increment: 1 } } });
            await this.core.record(tx, r, 'EXAM_ATTEMPT_ANSWERS_SAVED', saved.id, { examId: e.id, number: saved.number, answered: answers.length });
            if (new Date() >= old.deadline)
                examFail('Saqlash davomida vaqt tugadi. Oxirgi saqlangan javoblar saqlanib qoladi.');
            if (submit)
                saved = await this.finish(tx, r, saved);
            return { ...await this.view(tx, r, e, saved, a), locked: submit };
        });
    }
    async grade(r: AuthRequest, id: string, studentId: string, b: GradeBody) {
        return this.core.journal.transaction(r, async (tx) => {
            const a = await this.core.access(tx, r), e = await this.core.exam(tx, r, id, a), p = await this.pupil(tx, r, e, a, studentId, true);
            if (e.status !== 'GRADING')
                examFail('Avval baholash bosqichini oching.');
            await this.core.openPeriod(tx, e);
            if (a.staffId)
                await this.core.teacher(tx, r, a.staffId, e.subjectId, new Date(examStamp(e.startsAt)));
            let old = b.attemptId ? await tx.examAttempt.findFirst({ where: { id: b.attemptId, examId: id, schoolId: r.actor.schoolId, studentId } }) : await this.latest(tx, e, studentId);
            if (b.attemptId && !old)
                throw new NotFoundException();
            if (!old) {
                if (b.version !== 0)
                    examFail('Urinish yangilangan.');
                old = await this.create(tx, r, e, studentId, p.variantId);
            }
            else
                this.core.version(old, b.version);
            if (await tx.examDecision.count({ where: { schoolId: r.actor.schoolId, examId: id, kind: 'APPROVED' } }) && !b.reason)
                examFail('Saqlangan natijani o‘zgartirish sababini kiriting.', 400);
            if (old.availableUntil > new Date() && (e.mode === 'PAPER' || b.state === 'ABSENT'))
                examFail('Urinish vaqti tugagach baholash yoki qatnashmagan deb belgilash mumkin.');
            if (old.state === 'ACTIVE')
                examFail('O‘quvchining urinish vaqti tugamagan yoki hali yakunlanmagan.');
            if (e.mode === 'ONLINE' && b.state === 'GRADED' && !['SUBMITTED', 'GRADED'].includes(old.state))
                examFail('Onlayn javob topshirilmagan.');
            const variant = await tx.examVariant.findFirstOrThrow({ where: { id: old.variantId, examId: id, schoolId: r.actor.schoolId } }), questions = variant.questions as unknown as ExamQuestionSnapshot[];
            let rawScore: number | null = null, percent: number | null = null, grading: unknown = [];
            if (b.state === 'GRADED') {
                if (e.mode === 'ONLINE') {
                    if (b.rawScore !== undefined)
                        examFail('Onlayn imtihonda jami ballni qo‘lda almashtirib bo‘lmaydi.', 400);
                    const result = pointsOf(questions, old.answers as unknown as ExamAnswer[], b.items);
                    if (result.rawScore === null)
                        examFail('Barcha yozma savollarni baholang.', 400);
                    rawScore = result.rawScore;
                    percent = result.percent;
                    grading = result.grading;
                }
                else {
                    if (b.items.length)
                        examFail('Qog‘oz imtihoni uchun jami ball kiriting.', 400);
                    if (b.rawScore === undefined || b.rawScore > variant.maxPoints)
                        examFail('Ball 0 va variantning maksimal bali oralig‘ida bo‘lsin.', 400);
                    rawScore = b.rawScore;
                    percent = Math.round(rawScore * 100 / variant.maxPoints);
                }
            }
            else if (b.rawScore !== undefined || b.items.length)
                examFail('Qatnashmagan o‘quvchiga ball qo‘yilmaydi.', 400);
            const saved = await tx.examAttempt.update({ where: { id: old.id }, data: { state: b.state, rawScore, percent, grading: examJson(grading), note: b.note, submittedAt: old.submittedAt || new Date(), version: { increment: 1 } } });
            await this.core.record(tx, r, 'EXAM_ATTEMPT_GRADED', saved.id, { examId: id, studentId, state: b.state, rawScore, percent, number: old.number }, { state: old.state, rawScore: old.rawScore, percent: old.percent }, b.reason);
            return { version: saved.version, state: saved.state };
        });
    }
    async retake(r: AuthRequest, id: string, b: RetakeBody) {
        this.core.admin(r);
        return this.core.journal.transaction(r, async (tx) => {
            const a = await this.core.access(tx, r), e = await this.core.exam(tx, r, id, a), p = await this.pupil(tx, r, e, a, b.studentId, true), last = await this.latest(tx, e, b.studentId);
            await this.core.openPeriod(tx, e);
            if (e.status !== 'GRADING' || !last || !['GRADED', 'ABSENT'].includes(last.state) || last.number >= e.maximumAttempts)
                examFail('Oldingi urinish yakunlangan bo‘lsin va urinishlar chegarasi oshmasin.');
            const from = new Date(b.startsAt), until = new Date(b.endsAt), term = await tx.term.findFirst({ where: { id: e.termId, schoolId: r.actor.schoolId, status: { not: 'CLOSED' } } });
            if (!term || from >= until || until <= new Date() || examStamp(from) !== examStamp(until) || new Date(examStamp(from)) < term.startDate || new Date(examStamp(until)) > term.endDate || until.getTime() - from.getTime() < e.duration * 60000)
                examFail('Qayta topshirish vaqti ochiq chorak ichida bo‘lsin.', 400);
            if (!await tx.student.count({ where: { id: b.studentId, schoolId: r.actor.schoolId, status: {in:['ACTIVE','PROBATION']} } }))
                examFail('Qayta topshirish uchun o‘quvchi faol bo‘lsin.', 400);
            await this.core.teacher(tx, r, p.scope.teacherId, e.subjectId, new Date(examStamp(from)));
            if (e.invigilatorId && !await tx.staffProfile.count({ where: { id: e.invigilatorId, schoolId: r.actor.schoolId, active: true, startDate: { lte: new Date(examStamp(from)) }, OR: [{ endDate: null }, { endDate: { gte: new Date(examStamp(from)) } }] } }))
                examFail('Nazoratchining biriktiruvi amal qilmaydi.', 400);
            if (e.roomId && !await tx.room.count({ where: { id: e.roomId, schoolId: r.actor.schoolId, active: true } }))
                examFail('Xona faol emas.', 400);
            const teacherIds = [p.scope.teacherId, ...(e.invigilatorId ? [e.invigilatorId] : [])], other = await tx.exam.count({ where: { schoolId: r.actor.schoolId, id: { not: id }, status: { notIn: ['DRAFT', 'CANCELLED'] }, startsAt: { lt: until }, endsAt: { gt: from }, OR: [...(e.roomId ? [{ roomId: e.roomId }] : []), { invigilatorId: { in: teacherIds } }, { scopes: { some: { teacherId: { in: teacherIds } } } }, { participants: { some: { studentId: b.studentId } } }] } });
            if (other || await this.core.retakeConflict(tx, r, from, until, [b.studentId], teacherIds, e.roomId, id))
                examFail('Qayta topshirish boshqa imtihon bilan to‘qnashmoqda.');
            const attempt = await this.create(tx, r, e, b.studentId, p.variantId, last.number + 1, from, until);
            await this.core.record(tx, r, 'EXAM_ATTEMPT_RETAKE_CREATED', attempt.id, { examId: id, studentId: b.studentId, number: attempt.number, from, until }, undefined, b.reason);
            return { id: attempt.id };
        });
    }
}
