import {employeeGrant} from "./delegated-access";
import {approvedExcuses,excuseAt,excuseCovers} from './excuse-coverage';
import {sessionIdleMs} from './security-policy';
import {notifyJournalGrade} from './journal-notice';
import {SmsProvider} from './sms-provider';
import {globalJournalPolicy,journalSettings,correctionOpen,defaultJournalSettings} from './journal-policy';
import {effectiveJournalSource,substitutionForJournal,teacherAbsent} from './journal-effective';
import {normalizeLevelBudgets} from './level-budget';
import {effectiveTerm,termLocked,SettingsError} from './settings-rules';
import { Body, Controller, Get, Post, Param, ParseUUIDPipe, Query, Req, Res, Injectable, ForbiddenException, NotFoundException,HttpException } from '@nestjs/common';
import { Prisma, JournalLesson } from '@prisma/client';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as argon2 from 'argon2';
import { Database } from './database';
import { Authenticated, AuthRequest, Director } from './security';
import { audit } from './audit';
import {revokeUserSessions} from './user-revocation';
import { dateOnly, nextDate, schoolToday } from './student-rules';
import { JournalError, calculate, rounded, ResultSource, stamp,schoolNow } from './journal-rules';
import { AccountBody,AccountStateBody, AssessmentBody, CancelJournal, GrantBody, JournalQuery, OpenJournal, QuickMark, PermissionBody, PolicyBody, ReasonBody, SaveJournal, TermJournalBody } from './journal-dto';
import { workbookParts, worksheet, XLSX_MIME } from './xlsx-workbook';
import { zipParts } from './teacher-xlsx';
type Tx = Prisma.TransactionClient;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const person = { id: true, lastName: true, firstName: true, middleName: true } as const;
const studentSelect = { ...person, studentNo: true, status: true } as const;
const fullname = (p: {
    lastName: string;
    firstName: string;
    middleName: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(' ');
export const sourceSelect = { id: true, schoolId: true, seriesId: true, termId: true, teacherId: true, planId: true, groupId: true, startDate: true, endDate: true,
    slot: { select: { ordinal: true, weekday: true, startMinute: true, endMinute: true } }, room: { select: { name: true } }, teacher: { select: { ...person, userId: true, active: true,startDate:true,endDate:true } },
    plan: { select: { id: true, subjectId: true, teacherId: true, startDate: true, endDate: true, subject: { select: { name: true,graded:true } }, schoolClass: { select: { id: true, code: true, academicYearId: true } } } },
    group: { select: { id: true, name: true, startDate: true, endDate: true, scheme: { select: { mode: true, academicYearId: true, subjectId: true, subject: { select: { name: true,graded:true } } } } } } } as const;
export type Source = Prisma.ScheduleLessonGetPayload<{
    select: typeof sourceSelect;
}>;
type Access = {
    read: boolean;
    export: boolean;
    correct: boolean;
    reopen: boolean;
    manage: boolean;
    staffId: string | null;
};
const scopeOf = (s: Source) => s.groupId || s.planId!;
const subjectOf = (s: Source) => s.group?.scheme.subjectId || s.plan!.subjectId;
const yearOf = (s: Source) => s.group?.scheme.academicYearId || s.plan!.schoolClass.academicYearId;
@Injectable()
export class JournalService {
    private readonly exports=new Set<string>();
    constructor(private readonly db: Database,private readonly sms:SmsProvider) { }
    async transaction<T>(r: AuthRequest, work: (tx: Tx) => Promise<T>, readOnly=false,otherUserId?:string|string[]) {
        try {
            return await this.db.$transaction(async (tx) => {
                if(otherUserId)await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id" IN (${Prisma.join([r.actor.id,...(Array.isArray(otherUserId)?otherUserId:[otherUserId])].map(id=>Prisma.sql`${id}::uuid`))}) ORDER BY "id" FOR UPDATE`);
                else await tx.$queryRaw `SELECT "id" FROM "User" WHERE "id"=${r.actor.id}::uuid FOR UPDATE`;
                await tx.$queryRaw `SELECT "id" FROM "Session" WHERE "id"=${r.sessionId}::uuid FOR UPDATE`;
                const [u, s] = await Promise.all([tx.user.findUnique({ where: { id: r.actor.id },select:{id:true,active:true,role:true,schoolId:true,securityVersion:true} }), tx.session.findUnique({ where: { id: r.sessionId } })]);
                const now = new Date();
                if (!u?.active || u.role !== r.actor.role || u.schoolId !== r.actor.schoolId || u.securityVersion !== r.actor.securityVersion || !s || s.userId !== u.id || s.securityVersion !== u.securityVersion || s.expiresAt <= now || s.lastSeenAt.getTime() <= now.getTime() - await sessionIdleMs(tx,r.actor))
                    throw new ForbiddenException();
                if(readOnly) await tx.$queryRaw`SELECT "id" FROM "School" WHERE "id"=${r.actor.schoolId} FOR SHARE`;
                else await tx.$queryRaw `SELECT "id" FROM "School" WHERE "id"=${r.actor.schoolId} FOR UPDATE`;
                if(!readOnly)await normalizeLevelBudgets(tx,r);
                const result=await work(tx);
                if(!readOnly)await normalizeLevelBudgets(tx,r);
                return result;
            }, { maxWait: 5000, timeout: 10000 });
        }
        catch (e) {
            if (e instanceof ForbiddenException || e instanceof JournalError && e.getStatus() === 403)
                await this.db.$transaction(tx => audit(tx, { actorId: r.actor.id, actorName: r.actor.name, actorRole: r.actor.role, action: 'ACCESS_DENIED', entityId: 'journal-authorization' }));
            if (e instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2025', 'P2034'].includes(e.code))
                throw new JournalError('JOURNAL_STALE');
            throw e;
        }
    }
    async read<T>(r:AuthRequest,work:(tx:Tx)=>Promise<T>){return this.transaction(r,work,true)}
    async access(tx: Tx, r: AuthRequest): Promise<Access> {
        const g=await employeeGrant(tx,r,'grades');if(g?.scope==='ALL')return {read:true,export:g.export,correct:g.update,reopen:g.approve,manage:true,staffId:null};
        if (r.actor.role === 'DIRECTOR')
            return { read: true, export:true, correct: true, reopen: true, manage: true, staffId: null };
        if (r.actor.role === 'ASSISTANT') {
            if(await tx.staffProfile.count({where:{schoolId:r.actor.schoolId,userId:r.actor.id,active:true,employmentStatus:'ACTIVE',staffType:{in:['OIBDO','MMIBDO']},startDate:{lte:dateOnly(schoolToday())},OR:[{endDate:null},{endDate:{gte:dateOnly(schoolToday())}}]}}))return {read:true,export:true,correct:true,reopen:true,manage:false,staffId:null};
            const p = await tx.journalPermission.findFirst({ where: { userId: r.actor.id, schoolId: r.actor.schoolId } });
            if (!p?.canRead)
                throw new ForbiddenException();
            return { read: true, export:p.canExport, correct: p.canCorrect, reopen: p.canReopen, manage: false, staffId: null };
        }
        if (r.actor.role === 'TEACHER') {
            const p = await tx.staffProfile.findFirst({ where: { userId: r.actor.id, schoolId: r.actor.schoolId, active: true, kind: 'TEACHER',employmentStatus:{in:['ACTIVE','PROBATION']},startDate:{lte:dateOnly(schoolToday())},OR:[{endDate:null},{endDate:{gte:dateOnly(schoolToday())}}] }, select: { id: true } });
            if (p)
                return { read: true, export:true, correct: false, reopen: false, manage: false, staffId: p.id };
        }
        throw new ForbiddenException();
    }
    async record(tx: Tx, r: AuthRequest, action: string, entityId: string, after: unknown, before?: unknown, reason?: string) { await audit(tx, { actorId: r.actor.id, actorName: r.actor.name, actorRole: r.actor.role, action, entityId, after: json(after), ...(before !== undefined ? { before: json(before) } : {}), ...(reason ? { reason } : {}) }); }
    async term(tx: Tx, r: AuthRequest, id?: string) { if (!id)
        throw new JournalError('JOURNAL_SOURCE', 400); const t = await tx.term.findFirst({ where: { id, schoolId: r.actor.schoolId }, include: { academicYear: { select: { status: true } } } }); if (!t)
        throw new NotFoundException(); return effectiveTerm(t,schoolToday()); }
    async canScope(tx: Tx, r: AuthRequest, a: Access, scopeId: string, termId: string) {
        if (!a.staffId)
            return;
        const t = await this.term(tx, r, termId);
        const count = await tx.scheduleLesson.count({ where: { schoolId: r.actor.schoolId, termId, endDate:{gt:tx.scheduleLesson.fields.startDate}, teacherId: a.staffId, OR: [{ planId: scopeId }, { groupId: scopeId }] } });
        const saved = await tx.journalLesson.count({ where: { schoolId: r.actor.schoolId, termId, scopeId, teacherId: a.staffId } });
        const substituted = await tx.lessonSubstitution.count({where:{schoolId:r.actor.schoolId,teacherId:a.staffId,teacherResponse:'ACCEPTED',status:{in:['CONFIRMED','COMPLETED']},sourceId:{in:(await tx.scheduleLesson.findMany({where:{schoolId:r.actor.schoolId,termId,OR:[{planId:scopeId},{groupId:scopeId}]},select:{id:true},take:1001})).map(s=>s.id)}}});
        if (!count && !saved && !substituted)
            throw new ForbiddenException();
    }
    async lesson(tx: Tx, r: AuthRequest, id: string, a: Access) { const l = await tx.journalLesson.findFirst({ where: { id, schoolId: r.actor.schoolId } }); if (!l)
        throw new NotFoundException(); await this.canScope(tx, r, a, l.scopeId, l.termId); if(a.staffId){const c=await substitutionForJournal(tx,r.actor.schoolId,l.sourceId,l.date);if((l.substitutionId||c)&&l.teacherId!==a.staffId)throw new ForbiddenException();if(l.teacherId!==a.staffId)throw new ForbiddenException();} return l; }
    async window(tx: Tx, r: AuthRequest, l: JournalLesson, a: Access, reason?: string) {
        const t = await this.term(tx, r, l.termId), state = await tx.journalTermState.findUnique({ where: { termId: t.id } });
        if (termLocked(t,state,schoolToday()) || ['CLOSED', 'ARCHIVED'].includes(t.academicYear.status))
            throw new JournalError('JOURNAL_TERM_CLOSED');
        if (stamp(l.date) > schoolToday())
            throw new JournalError('JOURNAL_FUTURE');
        if (l.cancelled)
            throw new JournalError('JOURNAL_SOURCE');
        if(!await tx.subject.count({where:{id:l.subjectId,schoolId:r.actor.schoolId,graded:true}}))throw new JournalError('JOURNAL_UNGRADED',400);
        const settings=journalSettings((await globalJournalPolicy(tx,r.actor.schoolId,l.academicYearId,t.startDate))?.settings)||defaultJournalSettings;
        if (a.staffId) {
            if (l.teacherId !== a.staffId)
                throw new ForbiddenException();
            // A grant only restores the time window; it never creates an underlying teacher assignment.
            const source = await tx.scheduleLesson.findFirst({ where: { id: l.sourceId, schoolId: r.actor.schoolId }, select: sourceSelect });
            if (!source || !await this.assignment(tx, r, source, l.date, a.staffId))
                throw new ForbiddenException();
            if (!correctionOpen(stamp(l.date),settings.correctionDays) && !await tx.journalGrant.count({ where: { schoolId: r.actor.schoolId, lessonId: l.id, userId: r.actor.id, revokedAt: null, expiresAt: { gt: new Date() } } }))
                throw new JournalError('JOURNAL_CLOSED');
        }
        else if (!a.correct)
            throw new ForbiddenException();
        if (!correctionOpen(stamp(l.date),settings.correctionDays) && !a.staffId && !reason)
            throw new JournalError('JOURNAL_REASON', 400);
    }
    async assignment(tx: Tx, r: AuthRequest, s: Source, date: Date, staffId: string) {
        const changed=await substitutionForJournal(tx,r.actor.schoolId,s.id,date);
        if(changed)return changed.teacherId===staffId&&!!await tx.staffProfile.count({where:{id:staffId,schoolId:r.actor.schoolId,kind:'TEACHER',active:true,employmentStatus:{in:['ACTIVE','PROBATION']},startDate:{lte:date},OR:[{endDate:null},{endDate:{gte:date}}]}})&&!await teacherAbsent(tx,r.actor.schoolId,staffId,date,changed.ordinal,changed.startMinute,changed.endMinute);
        if(await tx.lessonSubstitution.count({where:{schoolId:r.actor.schoolId,sourceId:s.id,date,status:{in:['CONFIRMED','COMPLETED']}}})||await teacherAbsent(tx,r.actor.schoolId,staffId,date,s.slot.ordinal,s.slot.startMinute,s.slot.endMinute))return false;
        if (s.teacherId !== staffId ||s.teacher.startDate>date||s.teacher.endDate&&s.teacher.endDate<date||stamp(date)>=schoolToday()&&!s.teacher.active)
            return false;
        if (s.plan)
            return s.plan.teacherId === staffId && s.plan.startDate <= date && s.plan.endDate > date;
        return !!await tx.groupTeacherAssignment.count({ where: { schoolId: r.actor.schoolId, groupId: s.groupId!, teacherId: staffId, startDate: { lte: date }, endDate: { gt: date } } });
    }
    async catalog(r: AuthRequest, q: JournalQuery) {
        return this.read(r, async (tx) => {
            const a = await this.access(tx, r), sid = r.actor.schoolId;
            const years = await tx.academicYear.findMany({ where: { schoolId: sid }, select: { id: true, name: true, status: true, startDate: true, endDate: true }, orderBy: { startDate: 'desc' }, take: 100 });
            const yearId = q.academicYearId || years.find(y => y.status === 'ACTIVE')?.id || years[0]?.id;
            const rawTerms = yearId ? await tx.term.findMany({ where: { schoolId: sid, academicYearId: yearId }, select: { id: true, name: true, startDate: true, endDate: true, status: true, autoCalendar:true, version: true }, orderBy: { order: 'asc' } }) : [];
            const terms=rawTerms.map(t=>effectiveTerm(t,schoolToday()));
            const scopeTerm=!q.termId&&q.scopeId&&yearId?await tx.scheduleLesson.findFirst({where:{schoolId:sid,endDate:{gt:tx.scheduleLesson.fields.startDate},OR:[{planId:q.scopeId},{groupId:q.scopeId}],slot:{schedule:{academicYearId:yearId}},...(a.staffId?{teacherId:a.staffId}:{})},select:{termId:true},orderBy:{startDate:'desc'}}):null;
            const termId = q.termId || scopeTerm?.termId || terms.find(t => t.status === 'OPEN')?.id || terms[0]?.id;
            if (q.termId && !terms.some(t => t.id === q.termId))
                throw new NotFoundException();
            // Count course scopes, not repeated weekly periods or historical revisions.
            const subIds=a.staffId?(await tx.lessonSubstitution.findMany({where:{schoolId:sid,teacherId:a.staffId,teacherResponse:'ACCEPTED',status:{in:['CONFIRMED','COMPLETED']}},select:{sourceId:true},take:1001})).map(s=>s.sourceId):[];
            const sources = termId ? await tx.scheduleLesson.findMany({ where: { schoolId: sid, termId, endDate:{gt:tx.scheduleLesson.fields.startDate}, ...(a.staffId ? { OR:[{teacherId:a.staffId},{id:{in:subIds}}] } : {}) }, select: sourceSelect, distinct: ['planId', 'groupId'], orderBy: { startDate: 'desc' }, take: 1001 }) : [];
            const saved = termId ? await tx.journalLesson.findMany({ where: { schoolId: sid, termId, ...(a.staffId ? { teacherId: a.staffId } : {}) }, select: { scopeId: true, scopeName: true, subjectId: true, subjectName: true, mode: true }, distinct: ['scopeId'], take: 1001 }) : [];
            if (sources.length > 1000 || saved.length > 1000)
                throw new JournalError('JOURNAL_LIMIT', 400);
            const scopes = new Map<string, {
                id: string;
                name: string;
                subjectId: string;
                subjectName: string;
                mode: string;
            }>();
            for (const s of sources.filter(s=>s.group?.scheme.subject.graded??s.plan?.subject.graded))
                scopes.set(scopeOf(s), { id: scopeOf(s), name: s.group?.name || s.plan!.schoolClass.code, subjectId: subjectOf(s), subjectName: s.group?.scheme.subject.name || s.plan!.subject.name, mode: s.group?.scheme.mode || 'WHOLE_CLASS' });
            const gradedSubjects=new Set((await tx.subject.findMany({where:{schoolId:sid,id:{in:saved.map(s=>s.subjectId)},graded:true},select:{id:true}})).map(s=>s.id));
            for (const s of saved.filter(s=>gradedSubjects.has(s.subjectId)))
                if (!scopes.has(s.scopeId))
                    scopes.set(s.scopeId, { id: s.scopeId, name: s.scopeName, subjectId: s.subjectId, subjectName: s.subjectName, mode: s.mode });
            const school = await tx.school.findUniqueOrThrow({ where: { id: sid }, select: { name: true, shortName: true, color: true, slogan: true } });
            return { school, years, terms, scopes: [...scopes.values()].sort((x, y) => x.name.localeCompare(y.name, 'uz')), yearId, termId, access: a, serverNow: new Date().toISOString() };
        });
    }
    async sources(tx: Tx, r: AuthRequest, scopeId: string, termId: string) { return tx.scheduleLesson.findMany({ where: { schoolId: r.actor.schoolId, termId, OR: [{ planId: scopeId }, { groupId: scopeId }] }, select: sourceSelect, orderBy: { startDate: 'asc' }, take: 1001 }); }
    async roster(tx: Tx, r: AuthRequest, s: Source, date: Date) {
        const where: Prisma.ClassEnrollmentWhereInput = { schoolId: r.actor.schoolId, startDate: { lte: date }, endDate: { gt: date } };
        if (s.plan)
            where.classId = s.plan.schoolClass.id;
        else
            where.groupMemberships = { some: { schoolId: r.actor.schoolId, groupId: s.groupId!, startDate: { lte: date }, endDate: { gt: date } } };
        const rows = await tx.classEnrollment.findMany({ where, select: { studentId: true, classId: true, schoolClass: { select: { code: true } } }, take: 5001 });
        if (rows.length > 5000)
            throw new JournalError('JOURNAL_LIMIT', 400);
        return rows;
    }
    async open(r: AuthRequest, b: OpenJournal) {
        return this.transaction(r, async tx => ({ id: (await this.openLesson(tx, r, b, await this.access(tx, r))).id }));
    }
    async openLesson(tx: Tx, r: AuthRequest, b: OpenJournal, a: Access) {
            const date = dateOnly(b.date), original = await tx.scheduleLesson.findFirst({ where: { id: b.sourceId, schoolId: r.actor.schoolId }, select: sourceSelect });
            const s=original?await effectiveJournalSource(tx,r.actor.schoolId,original,date):null;
            if (!s || !s.termId)
                throw new NotFoundException();
            await this.canScope(tx, r, a, scopeOf(s), s.termId);
            const grading=await tx.subject.findFirst({where:{id:subjectOf(s),schoolId:r.actor.schoolId},select:{graded:true}});
            if(!grading?.graded)throw new JournalError('JOURNAL_UNGRADED',400);
            const existing = await tx.journalLesson.findUnique({ where: { seriesId_date: { seriesId: s.seriesId, date } } });
            if (existing)
                return this.lesson(tx,r,existing.id,a);
            const t = await this.term(tx, r, s.termId);
            if (b.date > schoolToday())
                throw new JournalError('JOURNAL_FUTURE');
            if (s.startDate > date || s.endDate <= date || t.startDate > date || t.endDate < date || (date.getUTCDay() || 7) !== s.slot.weekday || !await this.assignment(tx, r, s, date, s.teacherId))
                throw new JournalError('JOURNAL_SOURCE');
            const state = await tx.journalTermState.findUnique({ where: { termId: t.id } });
            if (termLocked(t,state,schoolToday()) || ['CLOSED', 'ARCHIVED'].includes(t.academicYear.status))
                throw new JournalError('JOURNAL_TERM_CLOSED');
            const settings=journalSettings((await globalJournalPolicy(tx,r.actor.schoolId,t.academicYearId,t.startDate))?.settings)||defaultJournalSettings;
            if (a.staffId && (a.staffId !== s.teacherId || !correctionOpen(b.date,settings.correctionDays)))
                throw new JournalError('JOURNAL_CLOSED');
            if (!a.staffId && !a.correct)
                throw new ForbiddenException();
            const l = await tx.journalLesson.create({ data: { substitutionId:s.substitutionId, schoolId: r.actor.schoolId, sourceId: s.id, seriesId: s.seriesId, scopeId: scopeOf(s), academicYearId: yearOf(s), termId: t.id, subjectId: subjectOf(s), teacherId: s.teacherId, groupId: s.groupId, date, ordinal: s.slot.ordinal, startMinute: s.slot.startMinute, endMinute: s.slot.endMinute, mode: s.group?.scheme.mode || 'WHOLE_CLASS', subjectName: s.group?.scheme.subject.name || s.plan!.subject.name, teacherName: fullname(s.teacher), scopeName: s.group?.name || s.plan!.schoolClass.code, roomName: s.room.name } });
            const roster = await this.roster(tx, r, s, date);
            const excused=new Set((await tx.studentExcuse.findMany({where:{schoolId:r.actor.schoolId,studentId:{in:roster.map(p=>p.studentId)},...excuseAt(date,l.ordinal)},select:{studentId:true}})).map(e=>e.studentId));
            if (roster.length)
                await tx.journalParticipant.createMany({ data: roster.map(p => ({ schoolId: r.actor.schoolId, lessonId: l.id, studentId: p.studentId, classId: p.classId, classCode: p.schoolClass.code,...excused.has(p.studentId)?{attendance:'EXCUSED',attendanceNote:'Sababli yo‘qlik'}:{} })) });
            await tx.journalAssessment.create({ data: { schoolId: r.actor.schoolId, lessonId: l.id, kind: 'CURRENT', typeCode:settings.types.find(t=>t.group==='CURRENT')?.code||'KN', name: 'Joriy baholash' } });
            await this.record(tx, r, 'JOURNAL_LESSON_OPENED', l.id, { sourceId: s.id, date: b.date, students: roster.length });
            return l;
    }
    async detail(r: AuthRequest, id: string, q: JournalQuery) {
        return this.read(r, async (tx) => {
            const a = await this.access(tx, r), l = await this.lesson(tx, r, id, a);
            const all = await tx.journalParticipant.findMany({ where: { schoolId: r.actor.schoolId, lessonId: id }, orderBy: { studentId: 'asc' } });
            const ids = all.map(x => x.studentId), pupils = await tx.student.findMany({ where: { schoolId: r.actor.schoolId, id: { in: ids }, ...(q.q ? { OR: [{ lastName: { contains: q.q, mode: 'insensitive' } }, { firstName: { contains: q.q, mode: 'insensitive' } }, { studentNo: { contains: q.q, mode: 'insensitive' } }] } : {}) }, select: studentSelect, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 });
            const assessments = await tx.journalAssessment.findMany({ where: { schoolId: r.actor.schoolId, lessonId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
            const examLinks=await tx.examScope.findMany({where:{schoolId:r.actor.schoolId,journalLessonId:id,assessmentId:{not:null}},select:{assessmentId:true,examId:true}});
            const marks = await tx.journalMark.findMany({ where: { schoolId: r.actor.schoolId, lessonId: id, studentId: { in: pupils.map(x => x.id) } } });
            const grants = await tx.journalGrant.findMany({ where: { schoolId: r.actor.schoolId, lessonId: id, revokedAt: null, expiresAt: { gt: new Date() }, ...(a.staffId ? { userId: r.actor.id } : {}) }, select: { id: true, userId: true, expiresAt: true }, take: 100 });
            let editable = true, lockMessage = '';
            try {
                await this.window(tx, r, l, a, 'read-window-check');
            }
            catch (e) {
                editable = false;
                lockMessage = e instanceof JournalError ? String((e.getResponse() as {
                    message: string;
                }).message) : 'Bu darsni o‘zgartirish vakolati yo‘q.';
            }
            const teacher = await tx.staffProfile.findFirst({ where: { id: l.teacherId, schoolId: r.actor.schoolId }, select: { userId: true } });
            const courseLessons = await tx.journalLesson.findMany({ where: { schoolId: r.actor.schoolId, termId: l.termId, scopeId: l.scopeId, date: { lte: l.date } }, select: { id: true } });
            const retakeRoots = await tx.journalAssessment.findMany({ where: { schoolId: r.actor.schoolId, lessonId: { in: courseLessons.map(x => x.id) }, rootId: null, id: { notIn: assessments.map(x => x.id) } }, select: { id: true, name: true, kind: true, lessonId: true }, take: 500 });
            const gp=await globalJournalPolicy(tx,r.actor.schoolId,l.academicYearId,(await this.term(tx,r,l.termId)).startDate),settings=journalSettings(gp?.settings)||defaultJournalSettings;
            return { gradingSettings:settings,correctionUntil:new Date(Date.parse(stamp(l.date)+'T00:00:00+05:00')+(settings.correctionDays+1)*86400000).toISOString(), lesson: { ...l, privateNote: r.technicalAdmin || a.staffId && a.staffId !== l.teacherId ? '' : l.privateNote }, assessments:assessments.map(assessment=>({...assessment,examId:examLinks.find(link=>link.assessmentId===assessment.id)?.examId||null})), retakeRoots, students: pupils.map(p => ({ ...p, ...all.find(x => x.studentId === p.id) })), marks, total: all.length, page: q.page, hasNext: q.page * 50 < all.length, editable, lockMessage, grants, teacherUserId: teacher?.userId || null, access: a, serverNow: new Date().toISOString() };
        });
    }
    async save(r: AuthRequest, id: string, b: SaveJournal) {
        return this.transaction(r, async (tx) => {
            const a = await this.access(tx, r), l = await this.lesson(tx, r, id, a);
            await this.window(tx, r, l, a, b.reason);
            if (l.version !== b.version)
                throw new JournalError('JOURNAL_STALE');
            const assessment = await tx.journalAssessment.findFirst({ where: { id: b.assessmentId, schoolId: r.actor.schoolId, lessonId: id } });
            if(b.marks.length&&await tx.examScope.count({where:{schoolId:r.actor.schoolId,assessmentId:b.assessmentId}}))throw new JournalError('JOURNAL_EXAM_LOCKED',403);
            if (!assessment)
                throw new NotFoundException();
            const ids = [...b.marks.map(m => m.studentId), ...b.attendance.map(x => x.studentId)];
            if (new Set(b.marks.map(m => m.studentId)).size !== b.marks.length || new Set(b.attendance.map(m => m.studentId)).size !== b.attendance.length)
                throw new JournalError('JOURNAL_MARK', 400);
            const roster = await tx.journalParticipant.findMany({ where: { schoolId: r.actor.schoolId, lessonId: id, studentId: { in: ids } } });
            if (ids.some(x => !roster.some(p => p.studentId === x)))
                throw new JournalError('JOURNAL_ROSTER', 400);
            const attending=await tx.classEnrollment.findMany({where:{schoolId:r.actor.schoolId,studentId:{in:ids},startDate:{lte:l.date},endDate:{gt:l.date}},select:{studentId:true,classId:true}});
            if(ids.some(id=>!attending.some(e=>e.studentId===id&&roster.some(p=>p.studentId===id&&p.classId===e.classId))))throw new JournalError('JOURNAL_ROSTER',400);
            const excused=new Set((await tx.studentExcuse.findMany({where:{schoolId:r.actor.schoolId,studentId:{in:ids},...excuseAt(l.date,l.ordinal)},select:{studentId:true}})).map(e=>e.studentId));
            if(b.attendance.some(p=>excused.has(p.studentId)&&p.attendance!=='EXCUSED'||p.attendance==='EXCUSED'&&!excused.has(p.studentId)))throw new JournalError('JOURNAL_ABSENT',400);
            const clock=schoolNow();if(b.attendance.length&&stamp(l.date)===clock.date&&clock.minute<l.startMinute)throw new JournalError('JOURNAL_FUTURE');
            const old = await tx.journalMark.findMany({ where: { schoolId: r.actor.schoolId, assessmentId: assessment.id, studentId: { in: b.marks.map(x => x.studentId) } } });
            const settings=journalSettings((await globalJournalPolicy(tx,r.actor.schoolId,l.academicYearId,(await this.term(tx,r,l.termId)).startDate))?.settings)||defaultJournalSettings;
            const changes: unknown[] = [];
            if(a.staffId&&b.attendance.length&&!correctionOpen(stamp(l.date),2))throw new JournalError('JOURNAL_CLOSED');
            for (const m of b.marks) {
                if ((m.status === 'SCORED') !== (m.score !== null))
                    throw new JournalError('JOURNAL_MARK', 400);
                const observed=excused.has(m.studentId)?'EXCUSED':b.attendance.find(p=>p.studentId===m.studentId)?.attendance||roster.find(p=>p.studentId===m.studentId)?.attendance;
                if(settings.blockAbsent&&m.status==='SCORED'&&['ABSENT','EXCUSED'].includes(observed||''))throw new JournalError('JOURNAL_ABSENT',400);
                const previous = old.find(x => x.studentId === m.studentId);
                if ((previous?.version ?? -1) !== m.version)
                    throw new JournalError('JOURNAL_STALE');
                if (previous && a.staffId && previous.authorId !== r.actor.id)
                    throw new JournalError('JOURNAL_AUTHOR', 403);
                if ((m.status === 'VOIDED' || previous && !(correctionOpen(stamp(l.date),settings.correctionDays) && previous.status !== 'VOIDED' && m.status === 'SCORED' && m.comment === previous.comment && m.visibleComment === previous.visibleComment)) && !b.reason)
                    throw new JournalError('JOURNAL_REASON', 400);
                const data = { score: m.score, status: m.status, comment: m.comment, visibleComment: m.visibleComment };
                const next = previous ? await tx.journalMark.update({ where: { id: previous.id, version: m.version }, data: { ...data, version: { increment: 1 }, updatedAt: new Date() } }) : await tx.journalMark.create({ data: { ...data, schoolId: r.actor.schoolId, lessonId: id, assessmentId: assessment.id, studentId: m.studentId, authorId: r.actor.id } });
                changes.push({ studentId: m.studentId, before: previous || null, after: next });
                if(previous?.score!==next.score||previous?.status!==next.status)await notifyJournalGrade(tx,r,l,next,this.sms.ready());
            }
            const attendanceChanges: unknown[] = [];
            for (const p of b.attendance) {
                const previous = roster.find(x => x.studentId === p.studentId)!;
                if (previous.attendance !== 'UNKNOWN' && !b.reason)
                    throw new JournalError('JOURNAL_REASON', 400);
                await tx.journalParticipant.update({ where: { lessonId_studentId: { lessonId: id, studentId: p.studentId } }, data: { attendance: p.attendance, attendanceNote: p.attendanceNote } });
                attendanceChanges.push({ studentId: p.studentId, before: { attendance: previous.attendance, note: previous.attendanceNote }, after: p });
            }
            if ((l.topic && l.topic !== b.topic || b.homework!==undefined&&l.homework&&l.homework!==b.homework || l.privateNote && l.privateNote !== b.privateNote) && !b.reason)
                throw new JournalError('JOURNAL_REASON', 400);
            await tx.journalLesson.update({ where: { id, version: b.version }, data: { topic: b.topic, ...(b.homework!==undefined?{homework:b.homework}:{}), privateNote: b.privateNote, version: { increment: 1 } } });
            if(a.staffId && l.teacherId===a.staffId && b.topic.trim() && await tx.journalParticipant.count({where:{schoolId:r.actor.schoolId,lessonId:id}})>0 && !await tx.journalParticipant.count({where:{schoolId:r.actor.schoolId,lessonId:id,attendance:'UNKNOWN'}})) {
                const completed=await tx.journalCompletion.findUnique({where:{lessonId:id}});
                if(!completed)await tx.journalCompletion.create({data:{lessonId:id,schoolId:r.actor.schoolId,teacherId:l.teacherId,completedById:r.actor.id,completedAt:new Date()}});
            }
            await this.record(tx, r, 'JOURNAL_SAVED', id, { topic: b.topic, homework:b.homework??l.homework, privateNote: b.privateNote, marks: changes, attendance: attendanceChanges, late: !correctionOpen(stamp(l.date),settings.correctionDays) }, { topic: l.topic, homework:l.homework, privateNote: l.privateNote }, b.reason);
            // Time is rechecked at the end, including requests crossing 20:00 or a grant's expiry while saving.
            await this.window(tx, r, l, a, b.reason);
            if (old.length && !b.reason && !correctionOpen(stamp(l.date),settings.correctionDays))
                throw new JournalError('JOURNAL_REASON', 400);
            return { ok: true, version: b.version + 1 };
        });
    }
    async quickMark(r: AuthRequest, b: QuickMark) {
        return this.transaction(r, async tx => {
            const a = await this.access(tx, r), l = await this.openLesson(tx, r, b, a);
            await this.window(tx, r, l, a, b.reason);
            if (!await tx.journalParticipant.count({ where: { schoolId: r.actor.schoolId, lessonId: l.id, studentId: b.studentId } }))
                throw new JournalError('JOURNAL_ROSTER', 400);
            if(!await tx.classEnrollment.count({where:{schoolId:r.actor.schoolId,studentId:b.studentId,startDate:{lte:l.date},endDate:{gt:l.date}}}))throw new JournalError('JOURNAL_ROSTER',400);
            // Only the original current assessment is writable from the quick-entry grid.
            const assessment = await tx.journalAssessment.findFirst({ where: { schoolId: r.actor.schoolId, lessonId: l.id, kind: 'CURRENT', rootId: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
            if (!assessment || b.assessmentId && b.assessmentId !== assessment.id)
                throw new JournalError('JOURNAL_MARK', 400);
            const participation=await tx.journalParticipant.findUnique({where:{lessonId_studentId:{lessonId:l.id,studentId:b.studentId}}});
            const settings=journalSettings((await globalJournalPolicy(tx,r.actor.schoolId,l.academicYearId,(await this.term(tx,r,l.termId)).startDate))?.settings)||defaultJournalSettings;
            const excused=await tx.studentExcuse.count({where:{schoolId:r.actor.schoolId,studentId:b.studentId,...excuseAt(l.date,l.ordinal)}});
            if(settings.blockAbsent&&(excused||['ABSENT','EXCUSED'].includes(participation?.attendance||'')))throw new JournalError('JOURNAL_ABSENT',400);
            const previous = await tx.journalMark.findUnique({ where: { assessmentId_studentId: { assessmentId: assessment.id, studentId: b.studentId } } });
            if ((previous?.version ?? -1) !== b.version) throw new JournalError('JOURNAL_STALE');
            if (previous && a.staffId && previous.authorId !== r.actor.id) throw new JournalError('JOURNAL_AUTHOR', 403);
            if (previous && !b.reason && !(correctionOpen(stamp(l.date),settings.correctionDays) && previous.status !== 'VOIDED')) throw new JournalError('JOURNAL_REASON', 400);
            const mark = previous ? await tx.journalMark.update({ where: { id: previous.id, version: b.version }, data: { score: b.score, status: 'SCORED', version: { increment: 1 }, updatedAt: new Date() } })
                : await tx.journalMark.create({ data: { schoolId: r.actor.schoolId, lessonId: l.id, assessmentId: assessment.id, studentId: b.studentId, score: b.score, status: 'SCORED', authorId: r.actor.id } });
            if(previous?.score!==mark.score||previous?.status!==mark.status)await notifyJournalGrade(tx,r,l,mark,this.sms.ready());
            await tx.journalLesson.update({ where: { id: l.id }, data: { version: { increment: 1 } } });
            await this.record(tx, r, 'JOURNAL_SAVED', l.id, { marks: [{ studentId: b.studentId, before: previous, after: mark }], attendance: [], late: !correctionOpen(stamp(l.date),settings.correctionDays), entry: 'QUICK' }, undefined, b.reason);
            const result = (await this.resultRows(tx, r, l.termId, [b.studentId], l.subjectId))[0];
            await this.window(tx, r, l, a, b.reason);
            if (previous && !b.reason && !correctionOpen(stamp(l.date),settings.correctionDays))
                throw new JournalError('JOURNAL_REASON', 400);
            return { lessonId: l.id, assessment, mark, average: result ? { studentId: b.studentId, average: result.average, value: result.value, components: result.components ?? null, count: result.count, status: result.status } : null };
        });
    }
    async assessment(r: AuthRequest, id: string, b: AssessmentBody) {
        return this.transaction(r, async (tx) => {
            if(b.rootId&&await tx.examScope.count({where:{schoolId:r.actor.schoolId,assessmentId:b.rootId}}))throw new JournalError('JOURNAL_EXAM_LOCKED',403);
            const a = await this.access(tx, r), l = await this.lesson(tx, r, id, a);
            await this.window(tx, r, l, a, b.reason);
            if (l.version !== b.version)
                throw new JournalError('JOURNAL_STALE');
            if(await tx.journalAssessment.count({where:{schoolId:r.actor.schoolId,lessonId:id}})>=100)throw new JournalError('JOURNAL_LIMIT',400);
            if (b.rootId) {
                const root = await tx.journalAssessment.findFirst({ where: { id: b.rootId, schoolId: r.actor.schoolId, rootId: null } }), base = root ? await tx.journalLesson.findUnique({ where: { id: root.lessonId } }) : null;
                if (!root || !base || base.scopeId !== l.scopeId || base.termId !== l.termId || base.subjectId !== l.subjectId || base.date > l.date || root.kind !== b.kind)
                    throw new JournalError('JOURNAL_RETAKE', 400);
            }
            const settings=journalSettings((await globalJournalPolicy(tx,r.actor.schoolId,l.academicYearId,(await this.term(tx,r,l.termId)).startDate))?.settings)||defaultJournalSettings;
            const typeCode=b.typeCode||settings.types.find(t=>t.group===b.kind)?.code;
            if(!settings.types.some(t=>t.code===typeCode&&t.group===b.kind))throw new JournalError('JOURNAL_MARK',400);
            const result = await tx.journalAssessment.create({ data: { schoolId: r.actor.schoolId, lessonId: id, kind: b.kind,typeCode, name: b.name, rootId: b.rootId } });
            if(b.kind==='CONTROL'){const absent=await tx.journalParticipant.findMany({where:{schoolId:r.actor.schoolId,lessonId:id,attendance:{in:['ABSENT','EXCUSED']}},select:{studentId:true}});if(absent.length)await tx.journalMark.createMany({data:absent.map(p=>({schoolId:r.actor.schoolId,lessonId:id,assessmentId:result.id,studentId:p.studentId,score:null,status:'NOT_SUBMITTED',authorId:r.actor.id}))});}
            await tx.journalLesson.update({ where: { id }, data: { version: { increment: 1 } } });
            await this.record(tx, r, 'JOURNAL_ASSESSMENT_CREATED', result.id, result, undefined, b.reason);
            await this.window(tx, r, l, a, b.reason);
            return result;
        });
    }
    async cancel(r: AuthRequest, id: string, b: CancelJournal) {
        return this.transaction(r, async (tx) => {
            const a = await this.access(tx, r);
            if (!a.correct)
                throw new ForbiddenException();
            const l = await this.lesson(tx, r, id, a);
            await this.window(tx, r, l, a, b.reason);
            if (l.version !== b.version)
                throw new JournalError('JOURNAL_STALE');
            await tx.journalLesson.update({ where: { id, version: b.version }, data: { cancelled: true, version: { increment: 1 } } });
            await this.record(tx, r, 'JOURNAL_LESSON_CANCELLED', id, { cancelled: true }, l, b.reason);
            return { ok: true };
        });
    }
    async history(r: AuthRequest, id: string, q: JournalQuery) { return this.read(r, async (tx) => { const a = await this.access(tx, r), lesson = await this.lesson(tx, r, id, a); const items = await tx.auditEvent.findMany({ where: { entityId: id, action: { in: ['JOURNAL_SAVED', 'JOURNAL_LESSON_OPENED', 'JOURNAL_LESSON_CANCELLED'] } }, select: { id: true, action: true, actorName: true, createdAt: true, before: true, after: true, reason: true }, orderBy: { sequence: 'desc' }, skip: (q.page - 1) * 25, take: 26 }); const omitNote = (value: unknown) => { if (!value || typeof value !== 'object' || Array.isArray(value))
        return value; const { privateNote, ...rest } = value as Record<string, unknown>; return rest; }; return { items: items.slice(0, 25).map(x => r.technicalAdmin || a.staffId && a.staffId !== lesson.teacherId ? { ...x, before: omitNote(x.before), after: omitNote(x.after) } : x), page: q.page, hasNext: items.length > 25 }; }); }
    async grid(r: AuthRequest, q: JournalQuery) {
        return this.read(r, async (tx) => {
            const a = await this.access(tx, r), t = await this.term(tx, r, q.termId);
            if (!q.scopeId)
                throw new JournalError('JOURNAL_SOURCE', 400);
            await this.canScope(tx, r, a, q.scopeId, t.id);
            const from = q.from ? dateOnly(q.from) : t.startDate, to = q.to ? dateOnly(q.to) : t.endDate;
            if (from > to || to.getTime() - from.getTime() > 62 * 86400000)
                throw new JournalError('JOURNAL_LIMIT', 400);
            const sources = await this.sources(tx, r, q.scopeId, t.id); let saved = await tx.journalLesson.findMany({ where: { schoolId: r.actor.schoolId, termId: t.id, scopeId: q.scopeId, date: { gte: from, lte: to } }, orderBy: [{ date: 'asc' }, { ordinal: 'asc' }], take: 1001 });
            if (sources.length > 1000 || saved.length > 1000)
                throw new JournalError('JOURNAL_LIMIT', 400);
            if (!sources.length && !saved.length)
                throw new NotFoundException();
            if(sources.length&&!(sources[0].group?.scheme.subject.graded??sources[0].plan?.subject.graded))throw new JournalError('JOURNAL_UNGRADED',400);
            const changes=await tx.lessonSubstitution.findMany({where:{schoolId:r.actor.schoolId,sourceId:{in:sources.map(s=>s.id)},status:{in:['CONFIRMED','COMPLETED']},OR:[{date:{gte:from,lte:to}},{targetDate:{gte:from,lte:to}}]},take:1001});
            if(a.staffId)saved=saved.filter(l=>{const c=changes.find(c=>c.sourceId===l.sourceId&&(stamp(c.date)===stamp(l.date)||stamp(c.targetDate)===stamp(l.date)));return c?c.decision!=='CANCEL'&&c.teacherId===a.staffId:l.teacherId===a.staffId});
            const columns = new Map<string, {
                key: string;
                id: string | null;
                sourceId: string;
                date: string;
                ordinal: number;
                startMinute: number;
                endMinute: number;
                teacherName: string;
                substitution?:boolean;
                topic: string;
                homework?:string;
                cancelled: boolean;
                classIds: string[];
            }>();
            const rosterIds = new Set<string>(), eligibility = new Map<string, Set<string>>();
            for (const base of sources) {
                for (let date = new Date(from.getTime()); date <= to && date <= t.endDate; date = nextDate(date)) {
                    const s=await effectiveJournalSource(tx,r.actor.schoolId,base,date,changes);
                    if(!s||date<t.startDate||date<s.startDate||date>=s.endDate||(date.getUTCDay()||7)!==s.slot.weekday||a.staffId&&s.teacherId!==a.staffId)continue;
                    if (columns.size >= 300)
                        throw new JournalError('JOURNAL_LIMIT', 400);
                    const key = s.seriesId + ':' + stamp(date), roster = await this.roster(tx, r, s, date);
                    eligibility.set(key, new Set(roster.map(x => x.studentId)));
                    roster.forEach(x => rosterIds.add(x.studentId));
                    columns.set(key, { key, id: null, sourceId: s.id, date: stamp(date), ordinal: s.slot.ordinal, startMinute: s.slot.startMinute, endMinute: s.slot.endMinute, teacherName: fullname(s.teacher), substitution:!!s.substitutionId, topic: '', cancelled: false, classIds: [...new Set(roster.map(x => x.classId))] });
                }
            }
            const savedParticipants = await tx.journalParticipant.findMany({ where: { schoolId: r.actor.schoolId, lessonId: { in: saved.map(x => x.id) } } });
            for (const l of saved) {
                const key = l.seriesId + ':' + stamp(l.date), parts = savedParticipants.filter(x => x.lessonId === l.id);
                eligibility.set(key, new Set(parts.map(x => x.studentId)));
                parts.forEach(x => rosterIds.add(x.studentId));
                columns.set(key, { key, id: l.id, sourceId: l.sourceId, date: stamp(l.date), ordinal: l.ordinal, startMinute: l.startMinute, endMinute: l.endMinute, teacherName: l.teacherName, substitution:!!l.substitutionId, topic: l.topic, homework:l.homework, cancelled: l.cancelled, classIds: [...new Set(parts.map(x => x.classId))] });
            }
            const pupilWhere: Prisma.StudentWhereInput = { schoolId: r.actor.schoolId, id: { in: [...rosterIds] }, ...(q.q ? { OR: [{ lastName: { contains: q.q, mode: 'insensitive' } }, { firstName: { contains: q.q, mode: 'insensitive' } }, { studentNo: { contains: q.q, mode: 'insensitive' } }] } : {}) };
            const total = await tx.student.count({ where: pupilWhere }), students = await tx.student.findMany({ where: pupilWhere, select: studentSelect, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 });
            const assessments = await tx.journalAssessment.findMany({ where: { schoolId: r.actor.schoolId, lessonId: { in: saved.map(x => x.id) } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
            const marks = await tx.journalMark.findMany({ where: { schoolId: r.actor.schoolId, lessonId: { in: saved.map(x => x.id) }, studentId: { in: students.map(x => x.id) } } });
            const subjectId = sources[0] ? subjectOf(sources[0]) : saved[0].subjectId, state = await tx.journalTermState.findUnique({ where: { termId: t.id } });
            const regular=!a.staffId||sources.some(s=>s.teacherId===a.staffId);
            const calculated = !regular?[]:state?.closedAt ? (state.results as unknown as Awaited<ReturnType<JournalService['resultRows']>>).filter(x => x.subjectId === subjectId && students.some(p => p.id === x.studentId)) : await this.resultRows(tx, r, t.id, students.map(x => x.id), subjectId);
            const grading=journalSettings((await globalJournalPolicy(tx,r.actor.schoolId,t.academicYearId,t.startDate))?.settings);
            const correctionDays=grading?.correctionDays??3;
            const editing = new Map<string, { quickEditable: boolean; reasonRequired: boolean; correctionReasonRequired: boolean }>();
            const termOpen = !(termLocked(t,state,schoolToday()) || ['CLOSED', 'ARCHIVED'].includes(t.academicYear.status));
            const granted = a.staffId ? new Set((await tx.journalGrant.findMany({ where: { schoolId: r.actor.schoolId, userId: r.actor.id, lessonId: { in: saved.map(l => l.id) }, revokedAt: null, expiresAt: { gt: new Date() } }, select: { lessonId: true } })).map(g => g.lessonId)) : new Set<string>();
            for (const c of columns.values()) {
                let editable = false;
                const lesson = saved.find(l => l.id === c.id), source = sources.find(s => s.id === c.sourceId);
                if (termOpen && !c.cancelled && c.date <= schoolToday()) {
                    if (!a.staffId) editable = a.correct;
                    else if (lesson && (correctionOpen(c.date,correctionDays) || granted.has(lesson.id))) {
                        try { await this.window(tx, r, lesson, a, 'read-window-check'); editable = true; }
                        catch (e) { if (!(e instanceof ForbiddenException) && !(e instanceof JournalError)) throw e; }
                    } else if (!lesson && source && correctionOpen(c.date,correctionDays)) editable = await this.assignment(tx, r, source, dateOnly(c.date), a.staffId);
                }
                editing.set(c.key, { quickEditable: editable, reasonRequired: !correctionOpen(c.date,correctionDays), correctionReasonRequired: !correctionOpen(c.date,correctionDays) });
            }
            const excuses=await tx.studentExcuse.findMany({where:{schoolId:r.actor.schoolId,studentId:{in:students.map(p=>p.id)},...approvedExcuses,startDate:{lte:to},endDate:{gte:from}},select:{studentId:true,startDate:true,endDate:true,endedOn:true,endedOrdinal:true,ordinals:true}});
            const projected=[...columns.values()].flatMap(c=>students.filter(p=>eligibility.get(c.key)?.has(p.id)&&excuses.some(e=>e.studentId===p.id&&excuseCovers(e,dateOnly(c.date),c.ordinal))).map(p=>({lessonId:c.id||c.key,studentId:p.id,attendance:'EXCUSED'})));
            return { grading,term: t, columns: [...columns.values()].sort((x, y) => x.date.localeCompare(y.date) || x.ordinal - y.ordinal).map(c => ({ ...c, ...editing.get(c.key) })), students: students.map(p => ({ ...p, eligibleKeys: [...eligibility].filter(([, ids]) => ids.has(p.id)).map(([key]) => key) })), assessments, marks, averages: calculated.map(x => ({ studentId: x.studentId, average: x.average, value:x.value, components:x.components??null, count: x.count, status: x.status })), attendance: [...projected,...savedParticipants.filter(x => students.some(s => s.id === x.studentId))], total, page: q.page, hasNext: q.page * 50 < total, access: a, serverNow: new Date().toISOString() };
        });
    }
    async policies(r: AuthRequest, q: JournalQuery) { return this.read(r, async (tx) => { await this.access(tx, r); if (r.actor.role !== 'DIRECTOR' && r.actor.role !== 'ASSISTANT')
        throw new ForbiddenException(); return { items: await tx.gradingPolicy.findMany({ where: { schoolId: r.actor.schoolId, ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}), ...(q.subjectId ? { subjectId: q.subjectId } : {}) }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], take: 100 }) }; }); }
    async policyGuide(r: AuthRequest) {
        await this.read(r, async tx => {
            await this.access(tx, r);
            if (!['DIRECTOR', 'ASSISTANT'].includes(r.actor.role)) throw new ForbiddenException();
        });
        return readFile(join(__dirname, '../resources/guides/baholash-siyosati.pdf'));
    }
    async policy(r: AuthRequest, b: PolicyBody) {
        return this.transaction(r, async (tx) => {
            const a = await this.access(tx, r);
            if (!a.manage)
                throw new ForbiddenException();
            const year = await tx.academicYear.findFirst({ where: { id: b.academicYearId, schoolId: r.actor.schoolId, status: { notIn: ['CLOSED', 'ARCHIVED'] } } });
            const term = await tx.term.findFirst({ where: { schoolId: r.actor.schoolId, academicYearId: b.academicYearId, startDate: dateOnly(b.effectiveFrom) } });
            if (term&&await globalJournalPolicy(tx,r.actor.schoolId,b.academicYearId,term.startDate))throw new JournalError('JOURNAL_POLICY_DATE',400);
            if (!year || !term)
                throw new JournalError('JOURNAL_POLICY_DATE', 400);
            if (!await tx.subject.count({ where: { id: b.subjectId, schoolId: r.actor.schoolId } }))
                throw new NotFoundException();
            if (b.classId && !await tx.schoolClass.count({ where: { id: b.classId, schoolId: r.actor.schoolId, academicYearId: b.academicYearId } }))
                throw new NotFoundException();
            let previous = null;
            if (b.replacesId) {
                previous = await tx.gradingPolicy.findFirst({ where: { schoolId: r.actor.schoolId, id: b.replacesId } });
                if (!previous) throw new NotFoundException();
                if (previous.academicYearId !== b.academicYearId || previous.subjectId !== b.subjectId || previous.classId !== (b.classId || null))
                    throw new JournalError('JOURNAL_SOURCE', 400);
                const scope = { schoolId: r.actor.schoolId, academicYearId: previous.academicYearId, subjectId: previous.subjectId, classId: previous.classId };
                const latest = await tx.gradingPolicy.findFirst({ where: { ...scope, effectiveFrom: previous.effectiveFrom }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
                if (latest?.id !== previous.id) throw new JournalError('JOURNAL_STALE');
                if (stamp(previous.effectiveFrom) !== b.effectiveFrom && await tx.gradingPolicy.count({ where: { ...scope, effectiveFrom: dateOnly(b.effectiveFrom) } }))
                    throw new JournalError('JOURNAL_POLICY_TARGET', 400);
            }
            // The school write lock serializes revisions. Keep their ordering strict
            // even if the clock repeats a millisecond or moves backwards; UUIDs
            // must never decide which rule wins. Audit retains the action's time.
            const latestTarget = await tx.gradingPolicy.findFirst({ where: { schoolId: r.actor.schoolId, academicYearId: b.academicYearId, subjectId: b.subjectId, classId: b.classId || null, effectiveFrom: dateOnly(b.effectiveFrom) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
            const createdAt = new Date(Math.max(Date.now(), (latestTarget?.createdAt.getTime() ?? -1) + 1));
            const row = await tx.gradingPolicy.create({ data: { schoolId: r.actor.schoolId, academicYearId: b.academicYearId, subjectId: b.subjectId, classId: b.classId, effectiveFrom: dateOnly(b.effectiveFrom), minimumCount: b.minimumCount, rounding: b.rounding, annualPrecision: b.annualPrecision, retake: b.retake, createdById: r.actor.id, createdAt } });
            await this.record(tx, r, 'GRADING_POLICY_CREATED', row.id, { ...row, ...(previous ? { replacesId: previous.id } : {}) }, previous || undefined, b.reason);
            return row;
        });
    }
    async policyFor(tx: Tx, sid: string, yearId: string, subjectId: string, classId: string, date: Date) { const rows = await tx.gradingPolicy.findMany({ where: { schoolId: sid, academicYearId: yearId, subjectId, effectiveFrom: { lte: date }, OR: [{ classId }, { classId: null }] }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] }); const global=await globalJournalPolicy(tx,sid,yearId,date); return global || rows.find(x => x.classId === classId) || rows.find(x => !x.classId) || null; }
    async resultRows(tx: Tx, r: AuthRequest, termId: string, studentIds?: string[], subjectId?: string) {
        const term = await this.term(tx, r, termId), sid = r.actor.schoolId;
        const rows = await tx.$queryRaw<{
            id: string;
            studentId: string;
            classId: string;
            attendance:string;
            subjectId: string;
            assessmentId: string;
            rootId: string | null;
            score: number;
            date: Date;
            updatedAt: Date;
            attemptAt: Date;
            kind: string;
            name: string;
        }[]>(Prisma.sql `
   SELECT m."id",m."studentId",p."classId",p.attendance,l."subjectId",a."id" AS "assessmentId",a."rootId",m."score",l."date",m."updatedAt",a."createdAt" AS "attemptAt",a."kind",a."name"
   FROM "JournalMark" m JOIN "JournalLesson" l ON l."id"=m."lessonId" AND l."schoolId"=m."schoolId"
   JOIN "JournalAssessment" a ON a."id"=m."assessmentId" JOIN "JournalParticipant" p ON p."lessonId"=l."id" AND p."studentId"=m."studentId"
   WHERE l."schoolId"=${sid} AND l."termId"=${termId}::uuid AND NOT l."cancelled" AND m."status"='SCORED'
   ${studentIds ? Prisma.sql `AND m."studentId" IN (${Prisma.join(studentIds.length ? studentIds : ['00000000-0000-4000-8000-000000000000'])})` : Prisma.empty}
   ${subjectId ? Prisma.sql `AND l."subjectId"=${subjectId}::uuid` : Prisma.empty}
   ORDER BY l."date",a."createdAt",a."id",m."id" LIMIT 100001`);
        if (rows.length > 100000)
            throw new JournalError('JOURNAL_LIMIT', 400);
        // One result per pupil+subject, even after class/group transfers. Use the latest class for policy scope.
        const grouped = new Map<string, typeof rows>();
        for (const row of rows) {
            const key = row.studentId + ':' + row.subjectId;
            const bucket = grouped.get(key) || [];
            bucket.push(row);
            grouped.set(key, bucket);
        }
        const enrollment=await tx.classEnrollment.findMany({where:{schoolId:sid,studentId:{in:[...new Set(rows.map(x=>x.studentId))]},schoolClass:{academicYearId:term.academicYearId},startDate:{lte:term.endDate},endDate:{gt:term.startDate},NOT:{startDate:{equals:tx.classEnrollment.fields.endDate}}},select:{studentId:true,classId:true},orderBy:[{startDate:'desc'},{id:'desc'}]});
        const primary=new Map<string,string>();for(const e of enrollment)if(!primary.has(e.studentId))primary.set(e.studentId,e.classId);
        const output = [], policies = await tx.gradingPolicy.findMany({ where: { schoolId: sid, academicYearId: term.academicYearId, OR:[{subjectId: { in: [...new Set(rows.map(x => x.subjectId))] }},{subjectId:null}], effectiveFrom: { lte: term.startDate } }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] });
        const global=await globalJournalPolicy(tx,sid,term.academicYearId,term.startDate);
        for (const values of grouped.values()) {
            const last = values[values.length - 1], classId=primary.get(last.studentId)||last.classId,subjectPolicies = policies.filter(p => p.subjectId === last.subjectId), policy = global || subjectPolicies.find(p => p.classId === classId) || subjectPolicies.find(p => !p.classId) || null;
            const sources: ResultSource[] = values.filter(x=>x.kind==='FINAL'||!(journalSettings(policy?.settings)||defaultJournalSettings).blockAbsent||!['ABSENT','EXCUSED'].includes(x.attendance)).map(x => ({ ...x, date: stamp(x.date), updatedAt: x.updatedAt.toISOString(), attemptAt: x.attemptAt.toISOString() }));
            const result=calculate(sources,policy);
            output.push({ studentId: last.studentId, subjectId: last.subjectId, classId, policyId: policy?.id || null, policy, ...result,sourceIds:result.sources.map(x=>x.id),calculatedAt:new Date().toISOString() });
        }
        return output;
    }
    async frozenRows(tx:Tx,r:AuthRequest,stored:unknown,studentIds:string[],subjectId:string){
        const rows=(stored as Awaited<ReturnType<JournalService['resultRows']>>).filter(x=>studentIds.includes(x.studentId)&&x.subjectId===subjectId);
        const ids=rows.flatMap(x=>x.sourceIds||[]);if(ids.length>50000)throw new JournalError('JOURNAL_LIMIT',400);
        if(!ids.length)return rows;
        const marks=await tx.journalMark.findMany({where:{schoolId:r.actor.schoolId,id:{in:ids},studentId:{in:studentIds}},select:{id:true,assessmentId:true,lessonId:true,score:true,updatedAt:true}});
        const assessments=await tx.journalAssessment.findMany({where:{schoolId:r.actor.schoolId,id:{in:marks.map(x=>x.assessmentId)}},select:{id:true,kind:true,name:true,rootId:true,createdAt:true}}),lessons=await tx.journalLesson.findMany({where:{schoolId:r.actor.schoolId,id:{in:marks.map(x=>x.lessonId)}},select:{id:true,date:true}});
        const sources=new Map(marks.map(m=>{const a=assessments.find(a=>a.id===m.assessmentId)!,l=lessons.find(l=>l.id===m.lessonId)!;return[m.id,{id:m.id,assessmentId:m.assessmentId,rootId:a.rootId,score:m.score!,date:stamp(l.date),updatedAt:m.updatedAt.toISOString(),attemptAt:a.createdAt.toISOString(),kind:a.kind,name:a.name}]}));
        return rows.map(x=>({...x,sources:(x.sourceIds||[]).map(id=>sources.get(id)).filter((x):x is NonNullable<typeof x>=>!!x)}));
    }
    async closureResults(tx:Tx,r:AuthRequest,termId:string){
        const people=await tx.$queryRaw<{studentId:string}[]>`SELECT DISTINCT p."studentId" FROM "JournalParticipant" p JOIN "JournalLesson" l ON l."id"=p."lessonId" AND l."schoolId"=p."schoolId" WHERE l."schoolId"=${r.actor.schoolId} AND l."termId"=${termId}::uuid LIMIT 10001`;
        if(people.length>10000)throw new JournalError('JOURNAL_LIMIT',400);
        const output:Awaited<ReturnType<JournalService['resultRows']>>=[];
        // Bound working memory by pupils; frozen results retain source IDs, not duplicated lesson descriptions.
        for(let i=0;i<people.length;i+=50){const rows=await this.resultRows(tx,r,termId,people.slice(i,i+50).map(x=>x.studentId));output.push(...rows.map(x=>({...x,sources:[]})))}
        return output;
    }
    async closureMissing(tx:Tx,r:AuthRequest,t:Awaited<ReturnType<JournalService['term']>>,results:Awaited<ReturnType<JournalService['resultRows']>>){
        const plans=await tx.classTeachingPlan.findMany({where:{schoolId:r.actor.schoolId,schoolClass:{academicYearId:t.academicYearId},subject:{graded:true},startDate:{lte:t.endDate},endDate:{gt:t.startDate},NOT:{startDate:{equals:tx.classTeachingPlan.fields.endDate}}},select:{classId:true,subjectId:true,startDate:true,endDate:true}});
        const enrollment=await tx.classEnrollment.findMany({where:{schoolId:r.actor.schoolId,classId:{in:plans.map(x=>x.classId)},startDate:{lte:t.endDate},endDate:{gt:t.startDate},NOT:{startDate:{equals:tx.classEnrollment.fields.endDate}}},select:{studentId:true,classId:true,startDate:true,endDate:true},take:50001});if(enrollment.length>50000)throw new JournalError('JOURNAL_LIMIT',400);
        const ready=new Set(results.filter(x=>x.status==='READY').map(x=>x.studentId+':'+x.subjectId)),missing=new Map<string,{studentId:string;subjectId:string;classId:string}>();
        for(const p of plans)for(const e of enrollment.filter(x=>x.classId===p.classId&&x.startDate<p.endDate&&x.endDate>p.startDate)){const key=e.studentId+':'+p.subjectId;if(!ready.has(key))missing.set(key,{studentId:e.studentId,subjectId:p.subjectId,classId:e.classId})}
        return [...missing.values()];
    }
    async results(r: AuthRequest, q: JournalQuery) {
        return this.read(r, async (tx) => {
            const a = await this.access(tx, r), term = await this.term(tx, r, q.termId);
            if (!q.scopeId)
                throw new JournalError('JOURNAL_SOURCE', 400);
            await this.canScope(tx, r, a, q.scopeId, term.id);
            const sources = await this.sources(tx, r, q.scopeId, term.id), snapshots = await tx.journalLesson.findMany({ where: { schoolId: r.actor.schoolId, scopeId: q.scopeId, termId: term.id }, select: { id: true, subjectId: true } });
            if(a.staffId&&!sources.some(s=>s.teacherId===a.staffId))throw new ForbiddenException();
            const subjectId = sources[0] ? subjectOf(sources[0]) : snapshots[0]?.subjectId;
            if (!subjectId)
                throw new NotFoundException();
            const ids = new Set((await tx.journalParticipant.findMany({ where: { schoolId: r.actor.schoolId, lessonId: { in: snapshots.map(x => x.id) } }, select: { studentId: true } })).map(x => x.studentId));
            for (const source of sources) {
                const from = new Date(Math.max(source.startDate.getTime(), term.startDate.getTime())), until = new Date(Math.min(source.endDate.getTime(), nextDate(term.endDate).getTime()));
                if (from >= until)
                    continue;
                const current = await tx.classEnrollment.findMany({ where: { schoolId: r.actor.schoolId, startDate: { lt: until }, endDate: { gt: from }, ...(source.plan ? { classId: source.plan.schoolClass.id } : { groupMemberships: { some: { groupId: source.groupId!, startDate: { lt: until }, endDate: { gt: from } } } }) }, select: { studentId: true }, take: 5001 });
                current.forEach(x => ids.add(x.studentId));
            }
            const where: Prisma.StudentWhereInput = { schoolId: r.actor.schoolId, id: { in: [...ids] }, ...(q.q ? { OR: [{ lastName: { contains: q.q, mode: 'insensitive' } }, { firstName: { contains: q.q, mode: 'insensitive' } }, { studentNo: { contains: q.q, mode: 'insensitive' } }] } : {}) };
            const students = await tx.student.findMany({ where, select: studentSelect, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 }), total = await tx.student.count({ where }), terms = await tx.term.findMany({ where: { schoolId: r.actor.schoolId, academicYearId: term.academicYearId }, orderBy: { order: 'asc' }, select: { id: true, name: true, status: true, startDate: true } });
            const perTerm: {
                term: typeof terms[number];
                final: boolean;
                rows: Awaited<ReturnType<JournalService['resultRows']>>;
            }[] = [];
            for (const t of terms) {
                const frozen = await tx.journalTermState.findUnique({ where: { termId: t.id } });
                const all = frozen?.closedAt ? await this.frozenRows(tx,r,frozen.results,students.map(x=>x.id),subjectId) : await this.resultRows(tx, r, t.id, students.map(x => x.id), subjectId);
                perTerm.push({ term: t, final: !!frozen?.closedAt, rows: all });
            }
            return { students: students.map(student => { const values = perTerm.map(t => ({ termId: t.term.id, final: t.final, result: t.rows.find(x => x.studentId === student.id) || null })); const latest = [...values].reverse().find(x => x.result?.policy)?.result?.policy; const complete = terms.length > 0 && (!journalSettings(latest?.settings)||terms.length===4) && values.every(x => x.final && x.result?.status === 'READY'); const annual = complete && latest ? this.annual(values.map(x => x.result!), latest.annualPrecision, latest.rounding) : null; return { ...student, terms: values, annual, annualStatus: complete ? 'FINAL' : 'INCOMPLETE' }; }), terms, total, page: q.page, hasNext: q.page * 50 < total, access: a };
        });
    }
    annual(results: {
        sum: number;
        count: number;
        value: number | null;
    }[], precision: string, rounding: string) {
        // Rational arithmetic avoids rounding each quarter before an EXACT annual calculation.
        let numerator = 0n, denominator = 1n;
        for (const r of results) {
            const n = precision === 'ROUNDED' ? BigInt(Math.round(r.value! * 10)) : BigInt(r.sum), d = precision === 'ROUNDED' ? 10n : BigInt(r.count);
            numerator = numerator * d + n * denominator;
            denominator *= d;
        }
        denominator *= BigInt(results.length);
        const factor = rounding === 'ONE_DECIMAL' ? 10n : 1n;
        return Number((2n * numerator * factor + denominator) / (2n * denominator)) / Number(factor);
    }
    async termAction(r: AuthRequest, id: string, b: TermJournalBody) {
        return this.transaction(r, async (tx) => {
            const a = await this.access(tx, r);
            if (!a.reopen)
                throw new ForbiddenException();
            const t = await this.term(tx, r, id);
            if (['CLOSED', 'ARCHIVED'].includes(t.academicYear.status))
                throw new JournalError('JOURNAL_TERM_CLOSED');
            const old = await tx.journalTermState.findUnique({ where: { termId: id } });
            if ((old?.version ?? 0) !== b.version)
                throw new JournalError('JOURNAL_STALE');
            if (b.action === 'REOPEN') {
                if(r.actor.role!=='DIRECTOR')throw new ForbiddenException();
                if(t.autoCalendar&&(r.actor.role!=='DIRECTOR'||t.academicYear.status!=='ACTIVE'))throw new ForbiddenException();
                const expiresAt=b.expiresAt?new Date(b.expiresAt):null;
                if(t.autoCalendar&&(!expiresAt||expiresAt<=new Date()||expiresAt.getTime()>Date.now()+24*3600000))throw new SettingsError('Qayta ochish muddati kelajakda, ko‘pi bilan 24 soat bo‘lsin.');
                if (!old?.closedAt && t.status !== 'CLOSED')
                    throw new JournalError('JOURNAL_STALE');
                await tx.journalTermState.upsert({ where: { termId: id }, create: { termId: id, schoolId: r.actor.schoolId, results: [], reopenedUntil:expiresAt, version: 1 }, update: { closedAt: null, reopenedUntil:expiresAt, version: { increment: 1 } } });
                // Reopen academic entry only. The immutable timetable term remains closed so historic schedules cannot change.
                await this.record(tx, r, 'JOURNAL_TERM_REOPENED', id, { closed: false, expiresAt:expiresAt?.toISOString()??null }, old, b.reason);
                return { ok: true };
            }
            if (old?.closedAt)
                throw new JournalError('JOURNAL_STALE');
            const results = await this.closureResults(tx, r, id),missing=await this.closureMissing(tx,r,t,results);
            if (missing.length || results.some(x => x.status !== 'READY') || !results.length)
                throw new JournalError('JOURNAL_POLICY');
            const next = await tx.journalTermState.upsert({ where: { termId: id }, create: { termId: id, schoolId: r.actor.schoolId, closedAt: new Date(), results: json(results), version: 1 }, update: { closedAt: new Date(), results: json(results), version: { increment: 1 } } });
            await tx.term.updateMany({ where: { id,schoolId:r.actor.schoolId,status:{not:'CLOSED'} }, data: { status: 'CLOSED', version: { increment: 1 } } });
            await this.record(tx, r, 'JOURNAL_TERM_CLOSED', id, { version: next.version, results: results.length, policyIds: [...new Set(results.map(x => x.policyId))] }, old, b.reason);
            return { ok: true };
        });
    }
    async review(r: AuthRequest, q: JournalQuery) {
        return this.read(r, async (tx) => {
            const a = await this.access(tx, r);
            if (a.staffId)
                throw new ForbiddenException();
            const t = await this.term(tx, r, q.termId);
            const sid = r.actor.schoolId;
            let subjectId = q.subjectId, people: Set<string> | null = null;
            if (subjectId && !await tx.subject.count({ where: { id: subjectId, schoolId: sid } })) throw new NotFoundException();
            if (q.scopeId) {
                const sources = await this.sources(tx, r, q.scopeId, t.id);
                const snapshots = await tx.journalLesson.findMany({ where: { schoolId: sid, termId: t.id, scopeId: q.scopeId }, select: { id: true, subjectId: true }, take: 1001 });
                if (sources.length > 1000 || snapshots.length > 1000) throw new JournalError('JOURNAL_LIMIT', 400);
                const selectedSubject = sources[0] ? subjectOf(sources[0]) : snapshots[0]?.subjectId;
                if (!selectedSubject) throw new NotFoundException();
                if (subjectId && subjectId !== selectedSubject) throw new JournalError('JOURNAL_SOURCE', 400);
                subjectId = selectedSubject;
                people = new Set((await tx.journalParticipant.findMany({ where: { schoolId: sid, lessonId: { in: snapshots.map(x => x.id) } }, select: { studentId: true } })).map(x => x.studentId));
                for (const source of sources) {
                    const from = new Date(Math.max(source.startDate.getTime(), t.startDate.getTime())), until = new Date(Math.min(source.endDate.getTime(), nextDate(t.endDate).getTime()));
                    if (from >= until) continue;
                    const enrolled = source.plan
                        ? await tx.classEnrollment.findMany({ where: { schoolId: sid, classId: source.plan.schoolClass.id, startDate: { lt: until }, endDate: { gt: from }, NOT: { startDate: { equals: tx.classEnrollment.fields.endDate } } }, select: { studentId: true }, take: 5001 })
                        : (await tx.groupMember.findMany({ where: { schoolId: sid, groupId: source.groupId!, startDate: { lt: until }, endDate: { gt: from } }, select: { studentId: true, startDate: true, endDate: true, enrollment: { select: { startDate: true, endDate: true } } }, take: 5001 })).filter((m, i, all) => { if (all.length > 5000) throw new JournalError('JOURNAL_LIMIT', 400); return Math.max(from.getTime(), m.startDate.getTime(), m.enrollment.startDate.getTime()) < Math.min(until.getTime(), m.endDate.getTime(), m.enrollment.endDate.getTime()); });
                    if (enrolled.length > 5000) throw new JournalError('JOURNAL_LIMIT', 400);
                    enrolled.forEach(x => people!.add(x.studentId));
                }
            }
            const where = { schoolId: sid, termId: t.id, ...(q.scopeId ? { scopeId: q.scopeId } : {}), ...(subjectId ? { subjectId } : {}) };
            const state = await tx.journalTermState.findUnique({ where: { termId: t.id } });
            const lessons = await tx.journalLesson.findMany({ where: { ...where, cancelled: false, topic: '' }, select: { id: true, date: true, subjectName: true, scopeName: true, teacherName: true }, orderBy: [{ date: 'desc' }, { id: 'asc' }], take: 50 });
            const missingTopicCount = await tx.journalLesson.count({ where: { ...where, cancelled: false, topic: '' } });
            const grants = await tx.$queryRaw<{id:string;lessonId:string;expiresAt:Date;reason:string;total:number}[]>(Prisma.sql`SELECT (count(*) OVER())::int AS total,g."id",g."lessonId",g."expiresAt",g."reason" FROM "JournalGrant" g JOIN "JournalLesson" l ON l."id"=g."lessonId" AND l."schoolId"=g."schoolId" WHERE g."schoolId"=${sid} AND l."termId"=${t.id}::uuid AND g."revokedAt" IS NULL AND g."expiresAt">${new Date()} ${q.scopeId ? Prisma.sql`AND l."scopeId"=${q.scopeId}::uuid` : Prisma.empty} ${subjectId ? Prisma.sql`AND l."subjectId"=${subjectId}::uuid` : Prisma.empty} ORDER BY g."expiresAt",g."id" LIMIT 50`);
            const allMissing = state?.closedAt ? [] : await this.closureMissing(tx,r,t,await this.closureResults(tx,r,t.id));
            const missing = allMissing.filter(x => (!subjectId || x.subjectId === subjectId) && (!people || people.has(x.studentId))), preview = missing.slice(0,50);
            const pupils=await tx.student.findMany({where:{schoolId:r.actor.schoolId,id:{in:preview.map(x=>x.studentId)}},select:studentSelect}),subjects=await tx.subject.findMany({where:{schoolId:r.actor.schoolId,id:{in:preview.map(x=>x.subjectId)}},select:{id:true,name:true}}),classes=await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,id:{in:preview.map(x=>x.classId)}},select:{id:true,code:true}});
            return { term: { ...t, status: state && !termLocked(t,state,schoolToday()) ? 'OPEN' : t.status }, state: state ? { version: state.version, closedAt: state.closedAt } : null, missingTopics: lessons, missingTopicCount, activeGrantCount: grants[0]?.total || 0, schoolMissingCount: allMissing.length, missingCount:missing.length,missingGrades:preview.map(x=>({...x,studentName:fullname(pupils.find(p=>p.id===x.studentId)!),subjectName:subjects.find(s=>s.id===x.subjectId)?.name||'',classCode:classes.find(c=>c.id===x.classId)?.code||''})),grants, access: a };
        });
    }
    async grantWithin(tx: Tx, r: AuthRequest, id: string, b: GrantBody) {
            const a = await this.access(tx, r);
            if (!a.reopen)
                throw new ForbiddenException();
            const l = await this.lesson(tx, r, id, a), expiresAt = new Date(b.expiresAt), now = new Date();
            const teacher = await tx.staffProfile.findFirst({ where: { id: l.teacherId, schoolId: r.actor.schoolId, userId: b.userId, active: true, kind: 'TEACHER' } });
            const u = await tx.user.findFirst({ where: { id: b.userId, schoolId: r.actor.schoolId, role: 'TEACHER', active: true } });
            if (!teacher || !u || expiresAt <= now || expiresAt.getTime() - now.getTime() > 86400000)
                throw new JournalError('JOURNAL_GRANT', 400);
            const t = await this.term(tx, r, l.termId), state = await tx.journalTermState.findUnique({ where: { termId: t.id } });
            if (termLocked(t,state,schoolToday()))
                throw new JournalError('JOURNAL_TERM_CLOSED');
            const g = await tx.journalGrant.create({ data: { schoolId: r.actor.schoolId, lessonId: id, userId: b.userId, expiresAt, reason: b.reason, createdById: r.actor.id } });
            await this.record(tx, r, 'JOURNAL_GRANT_CREATED', g.id, g, undefined, b.reason);
            return { id: g.id, expiresAt };
    }
    async grant(r: AuthRequest, id: string, b: GrantBody) {return this.transaction(r,tx=>this.grantWithin(tx,r,id,b));}
    async revoke(r: AuthRequest, id: string, b: ReasonBody) { return this.transaction(r, async (tx) => { const a = await this.access(tx, r); if (!a.reopen)
        throw new ForbiddenException(); const old = await tx.journalGrant.findFirst({ where: { id, schoolId: r.actor.schoolId, revokedAt: null } }); if (!old)
        throw new NotFoundException(); await tx.journalGrant.update({ where: { id }, data: { revokedAt: new Date() } }); await this.record(tx, r, 'JOURNAL_GRANT_REVOKED', id, { revoked: true }, old, b.reason); return { ok: true }; }); }
    async mine(r: AuthRequest, q: JournalQuery) {
        return this.read(r, async (tx) => {
            const sid = r.actor.schoolId, now = new Date();
            let ids: string[] = [];
            if (r.actor.role === 'STUDENT')
                ids = (await tx.student.findMany({ where: { schoolId: sid, userId: r.actor.id }, select: { id: true } })).map(x => x.id);
            else if (r.actor.role === 'PARENT')
                ids = (await tx.studentGuardian.findMany({ where: { schoolId: sid, cabinetAccess: true, guardian: { userId: r.actor.id, active: true }, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gt: now } }] }, select: { studentId: true } })).map(x => x.studentId);
            else
                throw new ForbiddenException();
            const students = await tx.student.findMany({ where: { schoolId: sid, id: { in: ids } }, select: studentSelect });
            const where: Prisma.JournalMarkWhereInput = { schoolId: sid, studentId: { in: ids }, status: { not: 'VOIDED' } };
            const total = await tx.journalMark.count({ where });
            const marks = await tx.journalMark.findMany({ where, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip: (q.page - 1) * 50, take: 50 });
            const lessons = await tx.journalLesson.findMany({ where: { schoolId: sid, id: { in: marks.map(x => x.lessonId) }, cancelled: false }, select: { id: true, date: true, subjectName: true, topic: true, ordinal: true } });
            const assessments = await tx.journalAssessment.findMany({ where: { schoolId: sid, id: { in: marks.map(x => x.assessmentId) } }, select: { id: true, name: true, kind: true } });
            const frozen = await tx.journalTermState.findMany({ where: { schoolId: sid, closedAt: { not: null }, ...(q.termId ? { termId: q.termId } : {}) }, take: 100 });
            const finals = frozen.flatMap(s => (s.results as unknown as {
                studentId: string;
                subjectId: string;
                value: number;
            }[]).filter(x => ids.includes(x.studentId)).map(x => ({ termId: s.termId, studentId: x.studentId, subjectId: x.subjectId, value: x.value })));
            const subjects = await tx.subject.findMany({ where: { schoolId: sid, id: { in: finals.map(x => x.subjectId) } }, select: { id: true, name: true } }), terms = await tx.term.findMany({ where: { schoolId: sid }, select: { id: true, name: true, academicYearId: true, order: true }, orderBy: { order: 'asc' }, take: 400 });
            const years = await tx.academicYear.findMany({ where: { schoolId: sid, id: { in: terms.map(t => t.academicYearId) } }, select: { id: true, name: true } });
            const annuals: {
                studentId: string;
                subjectName: string;
                yearName: string;
                value: number;
            }[] = [];
            for (const year of years)
                for (const student of students)
                    for (const subject of subjects) {
                        const expected = terms.filter(t => t.academicYearId === year.id), values = expected.map(t => { const state = frozen.find(s => s.termId === t.id); return state ? (state.results as unknown as Awaited<ReturnType<JournalService['resultRows']>>).find(x => x.studentId === student.id && x.subjectId === subject.id) : undefined; });
                        const latest = [...values].reverse().find(x => x?.policy)?.policy;
                        if (expected.length && latest && (!journalSettings(latest.settings)||expected.length===4) && values.every(x => x?.status === 'READY'))
                            annuals.push({ studentId: student.id, subjectName: subject.name, yearName: year.name, value: this.annual(values as NonNullable<typeof values[number]>[], latest.annualPrecision, latest.rounding) });
                    }
            return { students, items: marks.filter(m => lessons.some(l => l.id === m.lessonId)).map(m => ({ id: m.id, studentId: m.studentId, score: m.score, status: m.status, comment: m.visibleComment ? m.comment : '', lesson: lessons.find(l => l.id === m.lessonId), assessment: assessments.find(a => a.id === m.assessmentId) })), finals: finals.map(x => ({ ...x, subjectName: subjects.find(s => s.id === x.subjectId)?.name, termName: terms.find(t => t.id === x.termId)?.name })), annuals, page: q.page, hasNext: q.page * 50 < total };
        });
    }
    async accounts(r: AuthRequest, q: JournalQuery) {
        return this.read(r, async (tx) => {
            if (!(await this.access(tx, r)).manage)
                throw new ForbiddenException();
            const sid = r.actor.schoolId;
            const users = await tx.user.findMany({ where: { schoolId: sid, role: { in: ['ASSISTANT', 'TEACHER', 'PARENT', 'STUDENT'] } }, select: { id: true, name: true, login: true, role: true, active: true,securityVersion:true }, orderBy: { name: 'asc' }, skip: (q.page - 1) * 50, take: 51 });
            const permissions = await tx.journalPermission.findMany({ where: { schoolId: sid, userId: { in: users.map(x => x.id) } } });
            const query = q.q ? { OR: [{ lastName: { contains: q.q, mode: 'insensitive' as const } }, { firstName: { contains: q.q, mode: 'insensitive' as const } }] } : {};
            const [staff, guardians, students] = await Promise.all([tx.staffProfile.findMany({ where: { schoolId: sid, userId: null, active: true, kind: 'TEACHER', ...query }, select: person, take: 50 }), tx.guardian.findMany({ where: { schoolId: sid, userId: null, active: true, ...query }, select: person, take: 50 }), tx.student.findMany({ where: { schoolId: sid, userId: null, ...query }, select: studentSelect, take: 50 })]);
            return { users: users.slice(0, 50).map(({securityVersion,...u})=>({...u,version:securityVersion})), permissions, profiles: { TEACHER: staff, PARENT: guardians, STUDENT: students }, page: q.page, hasNext: users.length > 50 };
        });
    }
    async account(r: AuthRequest, b: AccountBody) {
        // Argon2 work happens before the short transaction, never inside a DB lock.
        const hash = await argon2.hash(b.password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3 });
        return this.transaction(r, async (tx) => {
            if (!(await this.access(tx, r)).manage)
                throw new ForbiddenException();
            const linked = b.role === 'TEACHER' ? await tx.staffProfile.findFirst({ where: { id: b.profileId, schoolId: r.actor.schoolId, kind: 'TEACHER', active: true }, select: { userId: true } }) : b.role === 'PARENT' ? await tx.guardian.findFirst({ where: { id: b.profileId, schoolId: r.actor.schoolId, active: true }, select: { userId: true } }) : await tx.student.findFirst({ where: { id: b.profileId, schoolId: r.actor.schoolId }, select: { userId: true } });
            if (!linked || linked.userId || await tx.user.count({ where: { login: b.login } }))
                throw new JournalError('JOURNAL_ACCOUNT', 400);
            const id = randomUUID();
            if(b.role==='TEACHER'){
                await tx.$queryRaw`SELECT create_managed_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,'TEACHER',${b.profileId}::uuid,${b.login},'',${hash})`;
                await this.record(tx,r,'USER_CREATED',id,{role:b.role,profileId:b.profileId,login:b.login,mustChangePassword:true});
            }else await tx.$queryRaw `SELECT create_academic_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.login},${hash},${b.role},${b.profileId}::uuid)`;
            await this.record(tx, r, 'ACADEMIC_ACCOUNT_CREATED', id, { role: b.role, profileId: b.profileId, login: b.login });
            return { id, login: b.login, role: b.role };
        });
    }
    async permission(r: AuthRequest, id: string, b: PermissionBody) {
        return this.transaction(r, async (tx) => {
            if (!(await this.access(tx, r)).manage)
                throw new ForbiddenException();
            if (!await tx.user.count({ where: { id, schoolId: r.actor.schoolId, role: 'ASSISTANT' } }) || !b.canRead && (b.canCorrect || b.canReopen))
                throw new ForbiddenException();
            const old = await tx.journalPermission.findUnique({ where: { userId: id } });
            if ((old?.version ?? 0) !== b.version)
                throw new JournalError('JOURNAL_STALE');
            if(b.canExport&&!b.canRead)throw new ForbiddenException();
            const data = { canRead: b.canRead, canCorrect: b.canCorrect, canReopen: b.canReopen,canExport:b.canRead&&(b.canExport??old?.canExport??false) };
            const row = await tx.journalPermission.upsert({ where: { userId: id }, create: { userId: id, schoolId: r.actor.schoolId, ...data, version: 1 }, update: { ...data, version: { increment: 1 } } });
            await this.record(tx, r, 'JOURNAL_PERMISSION_CHANGED', id, row, old, b.reason);
            if(old&&Object.entries(data).some(([k,v])=>!!old[k as keyof typeof data]&&!v))await revokeUserSessions(tx,r,id,b.reason);
            return row;
        },false,id);
    }
    async accountState(r:AuthRequest,id:string,b:AccountStateBody){return this.transaction(r,async tx=>{
        if(!(await this.access(tx,r)).manage)throw new ForbiddenException();
        const old=await tx.user.findFirst({where:{id,schoolId:r.actor.schoolId,role:{in:['TEACHER','PARENT','STUDENT','ASSISTANT']}},select:{id:true,active:true,securityVersion:true,role:true}});if(!old)throw new NotFoundException();
        if(old.securityVersion!==b.version||old.active===b.active)throw new JournalError('JOURNAL_STALE');
        const [result]=await tx.$queryRaw<{version:number}[]>`SELECT set_academic_account_state(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.active}) AS version`;
        const grants=await tx.journalGrant.findMany({where:{schoolId:r.actor.schoolId,userId:id,revokedAt:null,expiresAt:{gt:new Date()}},select:{id:true}});
        if(grants.length)await tx.journalGrant.updateMany({where:{schoolId:r.actor.schoolId,id:{in:grants.map(x=>x.id)},revokedAt:null},data:{revokedAt:new Date()}});
        await this.record(tx,r,'ACADEMIC_ACCOUNT_STATE_CHANGED',id,{active:b.active,version:result.version,grantsRevoked:grants.map(x=>x.id)},old,b.reason);return{id,active:b.active,version:result.version};
    },false,id)}
    async export(r: AuthRequest, q: JournalQuery) {
        if(this.exports.has(r.actor.id)||this.exports.size>=2)throw new HttpException('Busy',429);
        this.exports.add(r.actor.id);
        try{
        // Export the authorized roster in bounded pages; discard a changed roster or scope.
        await this.read(r,async tx=>{if(!(await this.access(tx,r)).export)throw new ForbiddenException()});
        const result = await this.grid(r, {...q,page:1}),signature=JSON.stringify([result.columns,result.assessments,result.access,result.total]);
        for(let page=2;result.hasNext;page++){if(page>200)throw new JournalError('JOURNAL_LIMIT',400);const part=await this.grid(r,{...q,page});if(JSON.stringify([part.columns,part.assessments,part.access,part.total])!==signature||part.students.some(p=>result.students.some(s=>s.id===p.id)))throw new JournalError('JOURNAL_STALE');result.students.push(...part.students);result.marks.push(...part.marks);result.attendance.push(...part.attendance);result.averages.push(...part.averages);result.hasNext=part.hasNext;}
        const rows: string[][] = [
            ['oquvchi_raqami','familyasi','ismi','otasining_ismi',...result.columns.map(x=>x.date+' · '+x.ordinal+'-dars'),'Joriy','Nazorat','Imtihon','Chorak balli'],
            ...result.students.map(p=>{
                const summary=result.averages.find(a=>a.studentId===p.id);
                const cells=result.columns.map(c=>{
                    const at=result.attendance.find(a=>a.studentId===p.id&&a.lessonId===(c.id||c.key));
                    if(at?.attendance==='ABSENT')return 'A';
                    if(at?.attendance==='EXCUSED')return 'S';
                    return result.marks.filter(m=>m.lessonId===c.id&&m.studentId===p.id&&m.status==='SCORED').map(m=>String(m.score)).join(' / ');
                });
                const groups=['CURRENT','CONTROL','FINAL'].map(k=>{
                    const value=summary?.components?.[k]?.average;
                    return value==null?'':String(Math.round(value));
                });
                return [p.studentNo,p.lastName,p.firstName,p.middleName,...cells,...groups,summary?.value==null?'':String(summary.value)];
            })
        ];
        const bytes = await zipParts(workbookParts([{ name: 'Jurnal', xml: worksheet(rows, [24, 25, 24, 28, ...result.columns.map(() => 20),14,14,14,14], 4 * 1024 * 1024) }]));
        await this.transaction(r, async (tx) => { const a = await this.access(tx, r);if(!a.export)throw new ForbiddenException(); await this.canScope(tx, r, a, q.scopeId!, q.termId!); await this.record(tx, r, 'JOURNAL_EXPORTED', q.scopeId!, { termId: q.termId, page: q.page, students: result.students.length, columns: result.columns.length }); });
        return bytes;
        }catch(error){if(error instanceof RangeError)throw new JournalError('JOURNAL_LIMIT',400);throw error}finally{this.exports.delete(r.actor.id)}
    }
}
@Controller('journal')
@Authenticated()
export class JournalController {
    constructor(private readonly service: JournalService) { }
    @Get('catalog')
    catalog(
    @Req()
    r: AuthRequest,
    @Query()
    q: JournalQuery) { return this.service.catalog(r, q); }
    @Get('grid')
    grid(
    @Req()
    r: AuthRequest,
    @Query()
    q: JournalQuery) { return this.service.grid(r, q); }
    @Post('lessons/open')
    open(
    @Req()
    r: AuthRequest,
    @Body()
    b: OpenJournal) { return this.service.open(r, b); }
    @Post('marks/quick')
    quickMark(@Req() r: AuthRequest, @Body() b: QuickMark) { return this.service.quickMark(r, b); }
    @Get('lessons/:id')
    detail(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Query()
    q: JournalQuery) { return this.service.detail(r, id, q); }
    @Post('lessons/:id/save')
    save(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: SaveJournal) { return this.service.save(r, id, b); }
    @Post('lessons/:id/assessments')
    assessment(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: AssessmentBody) { return this.service.assessment(r, id, b); }
    @Post('lessons/:id/cancel')
    cancel(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: CancelJournal) { return this.service.cancel(r, id, b); }
    @Get('lessons/:id/history')
    history(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Query()
    q: JournalQuery) { return this.service.history(r, id, q); }
    @Get('policies')
    policies(
    @Req()
    r: AuthRequest,
    @Query()
    q: JournalQuery) { return this.service.policies(r, q); }
    @Get('policies/guide')
    async policyGuide(@Req() r: AuthRequest, @Res() res: Response) {
        const file = await this.service.policyGuide(r);
        res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="baholash-siyosati.pdf"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
        res.send(file);
    }
    @Post('policies')
    @Director()
    policy(
    @Req()
    r: AuthRequest,
    @Body()
    b: PolicyBody) { return this.service.policy(r, b); }
    @Get('results')
    results(
    @Req()
    r: AuthRequest,
    @Query()
    q: JournalQuery) { return this.service.results(r, q); }
    @Get('review')
    review(
    @Req()
    r: AuthRequest,
    @Query()
    q: JournalQuery) { return this.service.review(r, q); }
    @Post('terms/:id')
    term(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: TermJournalBody) { return this.service.termAction(r, id, b); }
    @Post('lessons/:id/grants')
    grant(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: GrantBody) { return this.service.grant(r, id, b); }
    @Post('grants/:id/revoke')
    revoke(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ReasonBody) { return this.service.revoke(r, id, b); }
    @Get('mine')
    mine(
    @Req()
    r: AuthRequest,
    @Query()
    q: JournalQuery) { return this.service.mine(r, q); }
    @Get('accounts')
    @Director()
    accounts(
    @Req()
    r: AuthRequest,
    @Query()
    q: JournalQuery) { return this.service.accounts(r, q); }
    @Post('accounts')
    @Director()
    account(
    @Req()
    r: AuthRequest,
    @Body()
    b: AccountBody) { return this.service.account(r, b); }
    @Post('accounts/:id/state') @Director()
    accountState(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:AccountStateBody){return this.service.accountState(r,id,b)}
    @Post('permissions/:id')
    @Director()
    permission(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: PermissionBody) { return this.service.permission(r, id, b); }
    @Post('export')
    async export(
    @Req()
    r: AuthRequest,
    @Body()
    q: JournalQuery,
    @Res()
    res: Response) { const bytes = await this.service.export(r, q); res.setHeader('Content-Type', XLSX_MIME); res.setHeader('Content-Disposition', 'attachment; filename="elektron-jurnal.xlsx"'); res.send(bytes); }
}
