import { hasScopedFinance } from "./finance-page-permissions";
import {employeeGrant} from "./delegated-access";
import {journalSettings,defaultJournalSettings} from './journal-policy';
import {schoolClock} from './school-clock';
import { Body, Controller, ForbiddenException, Get, HttpException, Injectable, NotFoundException, Post, Query, Req, Res } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { Database } from './database';
import { Authenticated, AuthRequest } from './security';
import { JournalService } from './journal';
import { audit } from './audit';
import { dateOnly, schoolToday } from './student-rules';
import { calculate, ResultSource, stamp } from './journal-rules';
import { ReportExport, ReportQuery, ReportSection, reportSections } from './reports-dto';
import { ReportColumn, ReportData, ReportMetric, ReportRow, ReportTable, reportTitles } from './report-types';
import { workbookParts, worksheet, XLSX_MIME } from './xlsx-workbook';
import { zipParts } from './teacher-xlsx';
import { receiptPdf } from './finance-pdf';
export class ReportError extends HttpException {
    constructor(message: string, status: number) { super({ message }, status); }
}
type Tx = Prisma.TransactionClient;
export type ReportAccess = {
    academic: boolean;
    academicExport:boolean;
    finance: boolean;
    financeExport: boolean;
    staffId: string | null;
    classIds?: string[];
    studentIds?: string[];
    detailIds?: boolean;
};
type Access = ReportAccess;
const limit = (rows: unknown[], max = 10000) => { if (rows.length > max)
    throw new ReportError('Hisobot hajmi katta. Sana oralig‘i yoki filtrlarni toraytiring.', 413); };
const bad = () => new ReportError('Hisobot davri yoki filtrlarini tekshiring.', 400);
const uuid = (s: string) => Prisma.sql `${s}::uuid`;
const ids = (values: string[]) => Prisma.join((values.length ? values : ['00000000-0000-4000-8000-000000000000']).map(uuid));
const fullName = (p: {
    lastName: string;
    firstName: string;
    middleName: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(' ');
const percent = (a: number, b: number) => b ? Math.round(a / b * 1000) / 10 : null;
const amount = (v: Prisma.Decimal | number | string | null) => new Prisma.Decimal(v ?? 0).toFixed(2);
const statusNames: Record<string, string> = { READY: 'Qabulga tayyor', ACTIVE: 'Faol', PAUSED: 'Vaqtincha to‘xtagan', WITHDRAWN: 'Ketgan', GRADUATED: 'Bitirgan' };
const PAGE = 50;
@Injectable()
export class ReportsService {
    private readonly jobs = new Set<string>();
    constructor(private readonly db: Database, private readonly journal: JournalService) { }
    // Reuses the existing session recheck and User/Session/School lock order.
    // No cached authorization: revocation is checked on every read and export.
    async read<T>(r: AuthRequest, work: (tx: Tx, a: Access) => Promise<T>) {
        return this.journal.read(r, async (tx) => {
            const a = await this.access(tx, r);
            return work(tx, hasScopedFinance(r) ? { ...a, finance: false, financeExport: false } : a);
        });
    }
    async access(tx: Tx, r: AuthRequest): Promise<Access> {
        const g=await employeeGrant(tx,r,'reports');if(g?.scope==='ALL'){const f=r.permissions?.find(x=>x.module==='finance');return {academic:true,academicExport:g.export,finance:!!f?.read,financeExport:!!f?.read&&!!f.export,staffId:null}}
        if (r.actor.role === 'DIRECTOR')
            return { academic: true, academicExport:true, finance: true, financeExport: true, staffId: null };
        if (r.actor.role === 'ACCOUNTANT')
            return { academic: false, academicExport:false, finance: true, financeExport: true, staffId: null };
        if (r.actor.role === 'ASSISTANT') {
            if(await tx.staffProfile.count({where:{schoolId:r.actor.schoolId,userId:r.actor.id,staffType:'OIBDO',active:true,employmentStatus:'ACTIVE',startDate:{lte:dateOnly(schoolToday())},OR:[{endDate:null},{endDate:{gte:dateOnly(schoolToday())}}]}}))return {academic:true,academicExport:true,finance:false,financeExport:false,staffId:null};
            const [j, f] = await Promise.all([tx.journalPermission.findFirst({ where: { schoolId: r.actor.schoolId, userId: r.actor.id }, select: { canRead: true,canExport:true } }), tx.financePermission.findFirst({ where: { schoolId: r.actor.schoolId, userId: r.actor.id }, select: { canRead: true, canExport: true } })]);
            if (j?.canRead || f?.canRead)
                return { academic: !!j?.canRead, academicExport:!!j?.canRead&&!!j?.canExport, finance: !!f?.canRead, financeExport: !!f?.canRead && !!f.canExport, staffId: null };
        }
        if (r.actor.role === 'TEACHER') {
            const p = await tx.staffProfile.findFirst({ where: { schoolId: r.actor.schoolId, userId: r.actor.id, active: true, kind: 'TEACHER' }, select: { id: true } });
            if (p)
                return { academic: true, academicExport:true, finance: false, financeExport: false, staffId: p.id };
        }
        throw new ForbiddenException();
    }
    available(a: Access) { return reportSections.filter(s => s === 'overview' || (s === 'finance' ? a.finance : a.academic)); }
    async choices(tx: Tx, r: AuthRequest, a: Access, q: ReportQuery) {
        const sid = r.actor.schoolId;
        const years = await tx.academicYear.findMany({ where: { schoolId: sid }, select: { id: true, name: true, status: true, startDate: true, endDate: true }, orderBy: { startDate: 'desc' }, take: 101 });
        limit(years, 100);
        const year = years.find(y => y.id === q.academicYearId) || (!q.academicYearId ? (years.find(y => y.status === 'ACTIVE') || years[0]) : undefined);
        if (q.academicYearId && !year)
            throw new NotFoundException();
        if (!year)
            return { years, year: null, terms: [], classes: [], groups: [], subjects: [], teachers: [] };
        const terms = await tx.term.findMany({ where: { schoolId: sid, academicYearId: year.id }, select: { id: true, name: true, startDate: true, endDate: true, status: true, order:true }, orderBy: { order: 'asc' }, take: 101 });
        limit(terms, 100);
        const teacher = a.staffId ? Prisma.sql `AND t."teacherId"=${a.staffId}::uuid` : Prisma.empty;
        // The catalog itself is scoped; hidden class, subject and teacher names
        // are never sent to the browser and then merely hidden there.
        const courses = a.staffId ? await tx.$queryRaw<{
            classId: string;
            subjectId: string;
            groupId: string | null;
            teacherId: string | null;
        }[]>(Prisma.sql `
      WITH t AS (
       SELECT p."classId",p."subjectId",NULL::uuid AS "groupId",p."teacherId" FROM "ClassTeachingPlan" p
       JOIN "SchoolClass" c ON c."id"=p."classId" AND c."schoolId"=p."schoolId"
       WHERE p."schoolId"=${sid} AND c."academicYearId"=${year.id}::uuid AND p."mode"='WHOLE_CLASS' AND p."startDate"<p."endDate"
       UNION SELECT p."classId",s."subjectId",g."id",a."teacherId" FROM "TeachingGroup" g
       JOIN "GroupScheme" s ON s."id"=g."schemeId" AND s."schoolId"=g."schoolId"
       JOIN "ClassTeachingPlan" p ON p."schemeId"=s."id" AND p."schoolId"=s."schoolId"
       LEFT JOIN "GroupTeacherAssignment" a ON a."groupId"=g."id" AND a."schoolId"=g."schoolId" AND a."startDate"<a."endDate"
       WHERE g."schoolId"=${sid} AND s."academicYearId"=${year.id}::uuid
       UNION SELECT p."classId",l."subjectId",l."groupId",l."teacherId" FROM "JournalLesson" l
       JOIN "JournalParticipant" p ON p."lessonId"=l."id" AND p."schoolId"=l."schoolId"
       WHERE l."schoolId"=${sid} AND l."academicYearId"=${year.id}::uuid
      ) SELECT DISTINCT * FROM t WHERE TRUE ${teacher} LIMIT 10001`) : [];
        limit(courses);
        const classes = await tx.schoolClass.findMany({ where: { schoolId: sid, academicYearId: year.id, ...(a.staffId ? { id: { in: courses.map(c => c.classId) } } : a.classIds ? {id:{in:a.classIds}} : {}) }, select: { id: true, code: true }, orderBy: [{ grade: 'asc' }, { code: 'asc' }], take: 1001 });
        limit(classes, 1000);
        const groups = a.academic ? await tx.teachingGroup.findMany({ where: { schoolId: sid, scheme: { academicYearId: year.id }, ...(a.staffId ? { id: { in: courses.flatMap(c => c.groupId ? [c.groupId] : []) } } : {}) }, select: { id: true, name: true, scheme: { select: { subjectId: true, plans: { select: { classId: true } } } } }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 1001 }) : [];
        limit(groups, 1000);
        const subjects = a.academic ? await tx.subject.findMany({ where: { schoolId: sid, ...(a.staffId ? { id: { in: courses.map(c => c.subjectId) } } : {}) }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 1001 }) : [];
        limit(subjects, 1000);
        const teachers = a.academic ? await tx.staffProfile.findMany({ where: { schoolId: sid, kind: 'TEACHER', ...(a.staffId ? { id: a.staffId } : {}) }, select: { id: true, lastName: true, firstName: true, middleName: true }, orderBy: [{ lastName: 'asc' }, { id: 'asc' }], take: 5001 }) : [];
        limit(teachers, 5000);
        return { years, year, terms, classes, groups: groups.map(g => ({ id: g.id, name: g.name, subjectId: g.scheme.subjectId, classIds: g.scheme.plans.map(p => p.classId) })), subjects, teachers: teachers.map(p => ({ id: p.id, name: fullName(p) })) };
    }
    async context(tx: Tx, r: AuthRequest, a: Access, q: ReportQuery) {
        if (!this.available(a).includes(q.section))
            throw new ForbiddenException();
        const c = await this.choices(tx, r, a, q);
        if(q.lessonState&&q.section!=='lessons')throw bad();
        if (!c.year)
            throw new ReportError('Avval o‘quv yilini yarating.', 400);
        const term = q.termId ? c.terms.find(t => t.id === q.termId) : undefined;
        if (q.termId && !term)
            throw new NotFoundException();
        for (const [value, list] of [[q.classId, c.classes], [q.groupId, c.groups], [q.subjectId, c.subjects], [q.teacherId, c.teachers]] as const)
            if (value && !list.some(x => x.id === value))
                throw new NotFoundException();
        if (!a.academic && (q.groupId || q.subjectId || q.teacherId))
            throw bad();
        if (q.section === 'finance' && (q.groupId || q.subjectId || q.teacherId))
            throw bad();
        const from = q.from || stamp(term?.startDate || c.year.startDate), to = q.to || stamp(term?.endDate || c.year.endDate);
        if (from > to || from < stamp(c.year.startDate) || to > stamp(c.year.endDate) || term && (from < stamp(term.startDate) || to > stamp(term.endDate)) || dateOnly(to).getTime() - dateOnly(from).getTime() > 370 * 86400000)
            throw bad();
        const group = c.groups.find(g => g.id === q.groupId);
        if (group && (q.classId && !group.classIds.includes(q.classId) || q.subjectId && group.subjectId !== q.subjectId))
            throw bad();
        const asOf = to < schoolToday() ? to : schoolToday();
        const filterLabels = [c.year.name, term?.name || 'Barcha choraklar', q.classId ? c.classes.find(x => x.id === q.classId)!.code : 'Barcha ruxsatli sinflar', group?.name, q.subjectId ? c.subjects.find(x => x.id === q.subjectId)!.name : null, q.teacherId ? c.teachers.find(x => x.id === q.teacherId)!.name : null].filter((x): x is string => !!x);
        return { ...c, year: c.year, from, to, asOf, filterLabels };
    }
    async catalog(r: AuthRequest, q: ReportQuery) {
        return this.read(r, async (tx, a) => {
            const c = await this.choices(tx, r, a, q);
            if (q.termId && !c.terms.some(t => t.id === q.termId))
                throw new NotFoundException();
            const school = await tx.school.findUniqueOrThrow({ where: { id: r.actor.schoolId }, select: { name: true, color: true, shortName: true } });
            return { ...c, school, sections: this.available(a).map(id => ({ id, title: reportTitles[id] })), financeExport: a.financeExport, staffId: a.staffId };
        });
    }
    courseFilter(q: ReportQuery, a: Access, alias = 'c') {
        // alias is an internal constant, never an HTTP value.
        const c = Prisma.raw(alias);
        return Prisma.sql `${a.classIds ? Prisma.sql`AND ${c}."classId" IN (${ids(a.classIds)})` : Prisma.empty}
      ${q.classId ? Prisma.sql `AND ${c}."classId"=${q.classId}::uuid` : Prisma.empty}
      ${q.subjectId ? Prisma.sql `AND ${c}."subjectId"=${q.subjectId}::uuid` : Prisma.empty}
      ${q.groupId ? Prisma.sql `AND ${c}."groupId"=${q.groupId}::uuid` : Prisma.empty}
      ${a.staffId || q.teacherId ? Prisma.sql `AND ${c}."teacherId"=${a.staffId || q.teacherId}::uuid` : Prisma.empty}`;
    }
    courses(r: AuthRequest, q: ReportQuery, a: Access, c: Context) {
        const sid = r.actor.schoolId;
        return Prisma.sql `WITH courses AS (
      SELECT p."id" AS "scopeId",NULL::uuid AS "groupId",p."classId",p."subjectId",p."teacherId",p."startDate",p."endDate"
      FROM "ClassTeachingPlan" p JOIN "SchoolClass" sc ON sc."id"=p."classId" AND sc."schoolId"=p."schoolId"
      WHERE p."schoolId"=${sid} AND sc."academicYearId"=${c.year.id}::uuid AND p."mode"='WHOLE_CLASS'
      UNION ALL SELECT g."id",g."id",p."classId",s."subjectId",a."teacherId",GREATEST(g."startDate",p."startDate",a."startDate"),LEAST(g."endDate",p."endDate",a."endDate")
      FROM "TeachingGroup" g JOIN "GroupScheme" s ON s."id"=g."schemeId" AND s."schoolId"=g."schoolId"
      JOIN "ClassTeachingPlan" p ON p."schemeId"=s."id" AND p."schoolId"=s."schoolId"
      LEFT JOIN "GroupTeacherAssignment" a ON a."groupId"=g."id" AND a."schoolId"=g."schoolId"
      WHERE g."schoolId"=${sid} AND s."academicYearId"=${c.year.id}::uuid
    ), permitted_courses AS (SELECT * FROM courses c WHERE c."startDate"<c."endDate" ${this.courseFilter(q, a)})`;
    }
    async population(tx: Tx, r: AuthRequest, q: ReportQuery, a: Access, c: Context) {
        const sid = r.actor.schoolId, unrestricted = !a.staffId && !q.groupId && !q.subjectId && !q.teacherId;
        return tx.$queryRaw<{
            id: string;
            studentNo: string;
            name: string;
            status: string;
            classCode: string;
            classId: string;
            start: string;
            end: string;
            active: boolean;
        }[]>(Prisma.sql `
      ${this.courses(r, q, a, c)}, eligible AS (
       SELECT e.* FROM "ClassEnrollment" e JOIN "SchoolClass" sc ON sc."id"=e."classId" AND sc."schoolId"=e."schoolId"
       WHERE e."schoolId"=${sid} AND sc."academicYearId"=${c.year.id}::uuid AND e."startDate"<e."endDate"
       AND e."startDate"<=${c.to}::date AND e."endDate">${c.from}::date
       ${a.classIds ? Prisma.sql`AND e."classId" IN (${ids(a.classIds)})` : Prisma.empty}
       ${a.studentIds ? Prisma.sql`AND e."studentId" IN (${ids(a.studentIds)})` : Prisma.empty}
       ${q.classId ? Prisma.sql `AND e."classId"=${q.classId}::uuid` : Prisma.empty}
       ${unrestricted ? Prisma.empty : Prisma.sql `AND (EXISTS(SELECT 1 FROM permitted_courses p WHERE p."classId"=e."classId"
        AND GREATEST(e."startDate",p."startDate",${c.from}::date)<LEAST(e."endDate",p."endDate",${c.to}::date+1)
        AND (p."groupId" IS NULL OR EXISTS(SELECT 1 FROM "GroupMember" m WHERE m."schoolId"=${sid} AND m."studentId"=e."studentId" AND m."groupId"=p."groupId"
        AND GREATEST(m."startDate",e."startDate",p."startDate",${c.from}::date)<LEAST(m."endDate",e."endDate",p."endDate",${c.to}::date+1))))
        OR EXISTS(SELECT 1 FROM "JournalParticipant" p JOIN "JournalLesson" l ON l."id"=p."lessonId" AND l."schoolId"=p."schoolId"
         WHERE p."schoolId"=${sid} AND p."studentId"=e."studentId" AND p."classId"=e."classId" AND l."academicYearId"=${c.year.id}::uuid
         AND l."date" BETWEEN ${c.from}::date AND ${c.to}::date ${q.subjectId ? Prisma.sql `AND l."subjectId"=${q.subjectId}::uuid` : Prisma.empty}
         ${q.groupId ? Prisma.sql `AND l."groupId"=${q.groupId}::uuid` : Prisma.empty}
         ${a.staffId || q.teacherId ? Prisma.sql `AND l."teacherId"=${a.staffId || q.teacherId}::uuid` : Prisma.empty}))`}
      ), chosen AS(SELECT DISTINCT ON(e."studentId") e.* FROM eligible e ORDER BY e."studentId",(e."startDate"<=${c.asOf}::date AND e."endDate">${c.asOf}::date) DESC,e."startDate" DESC,e."id")
      SELECT s."id",s."studentNo",concat_ws(' ',s."lastName",s."firstName",NULLIF(s."middleName",'')) AS name,s."status"::text,sc."code" AS "classCode",e."classId",
       e."startDate"::text AS start,e."endDate"::text AS end,(e."startDate"<=${c.asOf}::date AND e."endDate">${c.asOf}::date) AS active
      FROM chosen e JOIN "Student" s ON s."id"=e."studentId" AND s."schoolId"=${sid}
      JOIN "SchoolClass" sc ON sc."id"=e."classId" AND sc."schoolId"=${sid}
      ORDER BY s."lastName",s."firstName",s."id" LIMIT 10001`);
    }
    // A single occurrence per series/date, even when multiple classes participate.
    // Saved snapshots survive edits to a series; unsaved future dates remain plans.
    lessonCte(r: AuthRequest, q: ReportQuery, a: Access, c: {year:{id:string};from:string;to:string}) {
        return this.lessonSchoolCte(r.actor.schoolId,q,a,c);
    }
    lessonSchoolCte(sid:string,q:ReportQuery,a:Access,c:{year:{id:string};from:string;to:string}) {
        const f = (alias: string) => {
            const l = Prisma.raw(alias);
            return Prisma.sql `
      ${q.termId ? Prisma.sql `AND ${l}."termId"=${q.termId}::uuid` : Prisma.empty}
      ${q.subjectId ? Prisma.sql `AND ${l}."subjectId"=${q.subjectId}::uuid` : Prisma.empty}
      ${q.groupId ? Prisma.sql `AND ${l}."groupId"=${q.groupId}::uuid` : Prisma.empty}
      ${a.staffId || q.teacherId ? Prisma.sql `AND ${l}."teacherId"=${a.staffId || q.teacherId}::uuid` : Prisma.empty}`;
        };
        return Prisma.sql `WITH sources AS (
      SELECT s."id",s."seriesId",s."termId",s."teacherId",s."groupId",GREATEST(s."startDate",bs."startDate",COALESCE(term."startDate",s."startDate")) AS "startDate",LEAST(s."endDate",bs."endDate",COALESCE(term."endDate"+1,s."endDate"),COALESCE(g."endDate",s."endDate")) AS "endDate",b."weekday",b."ordinal",b."startMinute",b."endMinute",rm."name" AS "roomName",p."mode"::text AS "mode",p."classId",p."subjectId",p."startDate" AS "planStart",p."endDate" AS "planEnd",bs."academicYearId",COALESCE(g."name",sc."code") AS "scopeName",su."name" AS "subjectName",concat_ws(' ',t."lastName",t."firstName",NULLIF(t."middleName",'')) AS "teacherName"
      FROM "ScheduleLesson" s JOIN "BellSlot" b ON b."id"=s."slotId" AND b."schoolId"=s."schoolId"
      JOIN "BellSchedule" bs ON bs."id"=b."scheduleId" AND bs."schoolId"=b."schoolId"
      LEFT JOIN "TeachingGroup" g ON g."id"=s."groupId" AND g."schoolId"=s."schoolId"
      JOIN "ClassTeachingPlan" p ON (p."id"=s."planId" OR s."groupId" IS NOT NULL AND p."schemeId"=g."schemeId") AND p."schoolId"=s."schoolId"
      JOIN "SchoolClass" sc ON sc."id"=p."classId" AND sc."schoolId"=p."schoolId"
      JOIN "Subject" su ON su."id"=p."subjectId" AND su."schoolId"=p."schoolId"
      JOIN "StaffProfile" t ON t."id"=s."teacherId" AND t."schoolId"=s."schoolId"
      JOIN "Room" rm ON rm."id"=s."roomId" AND rm."schoolId"=s."schoolId"
      LEFT JOIN "Term" term ON term."id"=s."termId" AND term."schoolId"=s."schoolId"
      WHERE s."schoolId"=${sid} AND bs."academicYearId"=${c.year.id}::uuid AND s."startDate"<s."endDate"
      ${a.classIds ? Prisma.sql`AND p."classId" IN (${ids(a.classIds)})` : Prisma.empty}
      ${q.classId ? Prisma.sql `AND p."classId"=${q.classId}::uuid` : Prisma.empty}
    ), base_planned AS (
      SELECT DISTINCT ON(s."seriesId",d.date) NULL::uuid AS id,s."seriesId",s."termId",s."teacherId",s."groupId",s."subjectId",d.date::date AS date,s."ordinal",s."startMinute",s."endMinute",s."roomName",s."mode",s."scopeName",s."subjectName",s."teacherName",false AS cancelled,NULL::text AS topic
      FROM sources s CROSS JOIN LATERAL generate_series(GREATEST(s."startDate",s."planStart",${c.from}::date)::timestamp,LEAST(s."endDate"-1,s."planEnd"-1,${c.to}::date)::timestamp,interval '1 day') d(date)
      WHERE EXTRACT(ISODOW FROM d.date)=s."weekday" ${f('s')}
      AND NOT EXISTS(SELECT 1 FROM "LessonSubstitution" z WHERE z."schoolId"=${sid} AND z."sourceId"=s.id AND z.date=d.date::date AND z.status IN('CONFIRMED','COMPLETED'))
      AND NOT EXISTS(SELECT 1 FROM "JournalLesson" j WHERE j."schoolId"=${sid} AND j."seriesId"=s."seriesId" AND j."date"=d.date::date)
      ORDER BY s."seriesId",d.date,s."startDate" DESC,s."id"
    ), replacement AS (
      SELECT DISTINCT ON(z.id) NULL::uuid AS id,s."seriesId",s."termId",z."teacherId",s."groupId",z."subjectId",z."targetDate" AS date,z.ordinal,z."startMinute",z."endMinute",z."roomName",s.mode,z."scopeName",z."subjectName",z."teacherName",(z.decision='CANCEL') AS cancelled,NULL::text AS topic
      FROM "LessonSubstitution" z JOIN sources s ON s.id=z."sourceId"
      WHERE z."schoolId"=${sid} AND z.status IN('CONFIRMED','COMPLETED') AND z."targetDate" BETWEEN ${c.from}::date AND ${c.to}::date
      ${q.termId?Prisma.sql`AND s."termId"=${q.termId}::uuid`:Prisma.empty}
      ${q.subjectId?Prisma.sql`AND z."subjectId"=${q.subjectId}::uuid`:Prisma.empty}
      ${q.groupId?Prisma.sql`AND s."groupId"=${q.groupId}::uuid`:Prisma.empty}
      ${a.staffId||q.teacherId?Prisma.sql`AND z."teacherId"=${a.staffId||q.teacherId}::uuid`:Prisma.empty}
      AND NOT EXISTS(SELECT 1 FROM "JournalLesson" j WHERE j."schoolId"=${sid} AND j."seriesId"=s."seriesId" AND j.date=z."targetDate")
    ), planned AS(SELECT * FROM base_planned UNION ALL SELECT * FROM replacement), saved AS (
      SELECT l."id",l."seriesId",l."termId",l."teacherId",l."groupId",l."subjectId",l."date",l."ordinal",l."startMinute",l."endMinute",l."roomName",l."mode",l."scopeName",l."subjectName",l."teacherName",l."cancelled",l."topic"
      FROM "JournalLesson" l WHERE l."schoolId"=${sid} AND l."academicYearId"=${c.year.id}::uuid AND l."date" BETWEEN ${c.from}::date AND ${c.to}::date ${f('l')}
      ${a.classIds ? Prisma.sql`AND EXISTS(SELECT 1 FROM "JournalParticipant" p WHERE p."schoolId"=${sid} AND p."lessonId"=l.id AND p."classId" IN (${ids(a.classIds)}))` : Prisma.empty}
      ${q.classId ? Prisma.sql `AND EXISTS(SELECT 1 FROM "JournalParticipant" p WHERE p."schoolId"=${sid} AND p."lessonId"=l."id" AND p."classId"=${q.classId}::uuid)` : Prisma.empty}
    ) , combined_lessons AS(SELECT * FROM planned UNION ALL SELECT * FROM saved), lessons AS(SELECT l.* FROM combined_lessons l WHERE NOT EXISTS(SELECT 1 FROM "SchoolClosure" sc WHERE sc."schoolId"=${sid} AND sc."startDate"<=l.date AND sc."endDate">=l.date AND sc."cancelledAt" IS NULL))`;
    }
    table(key: string, title: string, columns: ReportColumn[], rows: ReportRow[], page: number, all: boolean, paginated = true): ReportTable {
        limit(rows);
        return { key, title, columns, rows: all || !paginated ? rows : rows.slice((page - 1) * PAGE, page * PAGE), total: rows.length, paginated };
    }
    async students(tx: Tx, r: AuthRequest, q: ReportQuery, a: Access, c: Context, all: boolean) {
        const people = await this.population(tx, r, q, a, c);
        limit(people);
        const groups = a.academic ? await tx.$queryRaw<ReportRow[]>(Prisma.sql `
      ${this.courses(r, q, a, c)} SELECT g."id",g."name",g."capacity",count(DISTINCT m."studentId")::int AS occupied,
      GREATEST(0,g."capacity"-count(DISTINCT m."studentId"))::int AS free
      FROM "TeachingGroup" g JOIN "GroupScheme" s ON s."id"=g."schemeId" AND s."schoolId"=g."schoolId"
      LEFT JOIN "GroupMember" m ON m."groupId"=g."id" AND m."schoolId"=g."schoolId" AND m."startDate"<=${c.asOf}::date AND m."endDate">${c.asOf}::date
      ${q.classId ? Prisma.sql `AND EXISTS(SELECT 1 FROM "ClassEnrollment" e WHERE e."id"=m."enrollmentId" AND e."schoolId"=m."schoolId" AND e."classId"=${q.classId}::uuid)` : Prisma.empty}
      WHERE g."schoolId"=${r.actor.schoolId} AND s."academicYearId"=${c.year.id}::uuid AND g."startDate"<=${c.asOf}::date AND g."endDate">${c.asOf}::date AND (g."deletedAt" IS NULL OR (g."deletedAt" AT TIME ZONE 'Asia/Tashkent')::date>${c.asOf}::date)
      ${a.classIds ? Prisma.sql`AND EXISTS(SELECT 1 FROM "ClassTeachingPlan" p WHERE p."schoolId"=${r.actor.schoolId} AND p."schemeId"=s.id AND p."classId" IN (${ids(a.classIds)}))` : Prisma.empty}
      ${q.groupId ? Prisma.sql `AND g."id"=${q.groupId}::uuid` : Prisma.empty}
      ${q.subjectId ? Prisma.sql `AND s."subjectId"=${q.subjectId}::uuid` : Prisma.empty}
      ${q.classId || q.teacherId || a.staffId ? Prisma.sql `AND EXISTS(SELECT 1 FROM permitted_courses p WHERE p."groupId"=g."id" AND p."startDate"<=${c.asOf}::date AND p."endDate">${c.asOf}::date)` : Prisma.empty}
      GROUP BY g."id" ORDER BY g."name",g."id" LIMIT 1001`) : [];
        limit(groups, 1000);
        // Capacity is for the entire group, even when the pupil filter selects one
        // of several classes. Never subtract a partial class count from full capacity.
        if (q.classId && groups.length) {
            const counts = await tx.groupMember.groupBy({ by: ['groupId'], where: { schoolId: r.actor.schoolId, groupId: { in: groups.map(g => String(g.id)) }, startDate: { lte: dateOnly(c.asOf) }, endDate: { gt: dateOnly(c.asOf) } }, _count: { studentId: true } });
            for (const g of groups) {
                const n = counts.find(x => x.groupId === g.id)?._count.studentId || 0;
                g.occupied = n;
                g.free = Math.max(0, Number(g.capacity) - n);
            }
        }
        const active = people.filter(p => p.active), byClass = new Map<string, number>();
        for (const p of active)
            byClass.set(p.classCode, (byClass.get(p.classCode) || 0) + 1);
        const metrics: ReportMetric[] = [{ label: 'Davrda qatnashgan o‘quvchilar', value: people.length, note: 'Har bir o‘quvchi bir marta', section: 'students' }, { label: 'Kesim sanasida sinfda', value: active.length, note: c.asOf + ' sanasidagi sinf biriktiruvi' }, { label: 'Faol guruhlar', value: groups.length, note: c.asOf + ' sanasida' }, { label: 'Guruhlarda bo‘sh o‘rin', value: groups.reduce((s, g) => s + Number(g.free), 0), note: 'Guruhlar sig‘imi bo‘yicha' }];
        const admissions = await tx.$queryRaw<{
            entered: number;
            left: number;
        }[]>(Prisma.sql `SELECT count(*) FILTER(WHERE first BETWEEN ${c.from}::date AND ${c.to}::date)::int AS entered,count(*) FILTER(WHERE last BETWEEN ${c.from}::date AND ${c.to}::date)::int AS left FROM (SELECT min(e."startDate") AS first,max(e."endDate") AS last FROM "ClassEnrollment" e JOIN "SchoolClass" sc ON sc."id"=e."classId" AND sc."schoolId"=e."schoolId" WHERE e."schoolId"=${r.actor.schoolId} AND e."studentId" IN(${ids(people.map(p => p.id))}) AND sc."academicYearId"=${c.year.id}::uuid AND e."startDate"<e."endDate" GROUP BY e."studentId") t`);
        metrics.push({ label: 'Yilda ilk biriktirilganlar', value: admissions[0]?.entered || 0, note: 'Ushbu o‘quv yilidagi ilk sinf sanasi davrga tushganlar' }, { label: 'Yildagi biriktiruvi tugaganlar', value: admissions[0]?.left || 0, note: 'Oxirgi sinf biriktiruvi tugagan sana davrga tushganlar' });
        return { metrics, tables: [this.table('students', 'O‘quvchilar ro‘yxati', [{ key: 'studentNo', label: 'Ichki raqam' }, { key: 'name', label: 'O‘quvchi' }, { key: 'classCode', label: 'Sinf' }, { key: 'state', label: 'Biriktiruv' }, { key: 'statusLabel', label: 'Hozirgi karta holati' }], people.map(p => ({ studentNo: p.studentNo, name: p.name, classCode: p.classCode, state: p.active ? 'Kesim sanasida sinfda' : 'Davrda qatnashgan', statusLabel: statusNames[p.status] || p.status })), q.page, all), this.table('groups', 'Guruhlar sig‘imi', [{ key: 'name', label: 'Guruh' }, { key: 'capacity', label: 'Sig‘im' }, { key: 'occupied', label: 'Biriktirilgan' }, { key: 'free', label: 'Bo‘sh' }], groups, q.page, all)], chart: { title: 'Kesim sanasida sinflar taqsimoti · eng ko‘p 12 ta', items: [...byClass].map(([name, value]) => ({ name, value })).sort((x, y) => y.value - x.value || x.name.localeCompare(y.name)).slice(0, 12) }, notes: ['O‘quvchilar soni guruhlar soniga ko‘paytirilmaydi. Karta holati hozirgi holat; sinf biriktiruvi kesim sanasiga tegishli.', 'Sig‘im hozir saqlangan guruh sig‘imi, biriktirilganlar esa kesim sanasiga tegishli. Bo‘sh o‘rinlar barcha guruhlar bo‘yicha yig‘indi, noyob o‘quvchilar soni emas.'] };
    }
    async attendance(tx: Tx, r: AuthRequest, q: ReportQuery, a: Access, c: Context, all: boolean) {
        const rows = await tx.$queryRaw<ReportRow[]>(Prisma.sql `${this.lessonCte(r, q, a, c)} SELECT p."studentId" AS id,s."studentNo",concat_ws(' ',s."lastName",s."firstName",NULLIF(s."middleName",'')) AS name,
      count(*) FILTER(WHERE p."attendance"='PRESENT')::int AS present,count(*) FILTER(WHERE p."attendance"='LATE')::int AS late,
      count(*) FILTER(WHERE p."attendance"='ABSENT')::int AS absent,count(*) FILTER(WHERE p."attendance"='EXCUSED')::int AS excused,
      count(*) FILTER(WHERE p."attendance"='UNKNOWN')::int AS unknown,count(*)::int AS total,
      count(*) FILTER(WHERE p."attendance"='EXCUSED' AND EXISTS(SELECT 1 FROM "StudentExcuse" e WHERE e."schoolId"=p."schoolId" AND e."studentId"=p."studentId" AND e.status IN('APPROVED','ENDED') AND e."cancelledAt" IS NULL AND e.reason='COMPETITION' AND e."startDate"<=l.date AND e."endDate">=l.date AND (e."endedOn" IS NULL OR e."endedOn">l.date OR e."endedOn"=l.date AND e."endedOrdinal">l.ordinal) AND (cardinality(e.ordinals)=0 OR l.ordinal=ANY(e.ordinals))))::int AS duty
      FROM lessons l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=${r.actor.schoolId}
      JOIN "Student" s ON s."id"=p."studentId" AND s."schoolId"=p."schoolId" WHERE NOT l.cancelled AND l.date<=${schoolToday()}::date AND NOT EXISTS(SELECT 1 FROM "AttendanceSeal" ats WHERE ats."lessonId"=l.id AND ats."schoolId"=p."schoolId" AND ats."finalizedAt" IS NULL)
      ${q.classId ? Prisma.sql `AND p."classId"=${q.classId}::uuid` : Prisma.empty}
      ${a.classIds ? Prisma.sql`AND p."classId" IN (${ids(a.classIds)})` : Prisma.empty}
      ${a.studentIds ? Prisma.sql`AND p."studentId" IN (${ids(a.studentIds)})` : Prisma.empty}
      GROUP BY p."studentId",s."id" ORDER BY s."lastName",s."firstName",s."id" LIMIT 10001`);
        limit(rows);
        const totals = { present: 0, late: 0, absent: 0, excused: 0, unknown: 0, duty:0 };
        for (const row of rows) {
            for (const key of Object.keys(totals) as (keyof typeof totals)[])
                totals[key] += Number(row[key]);
            row.rate = percent(Number(row.present) + Number(row.late), Number(row.total) - Number(row.unknown) - Number(row.duty));
        }
        const known = totals.present + totals.late + totals.absent + totals.excused - totals.duty;
        const metrics: ReportMetric[] = [{ label: 'Davomat', value: percent(totals.present + totals.late, known), kind: 'percent', note: '(Keldi + kechikdi) / belgilangan dars-o‘quvchi yozuvlari', section: 'attendance' }, { label: 'Sababsiz qoldirish', value: totals.absent, note: 'Dars-o‘quvchi yozuvlari' }, { label: 'Sababli qoldirish', value: totals.excused, note: 'Dars-o‘quvchi yozuvlari' }, { label: 'Kechikish', value: totals.late, note: 'Dars-o‘quvchi yozuvlari' }, { label: 'Belgilanmagan', value: totals.unknown, note: 'Davomat foizining maxrajiga kirmaydi' }];
        return { metrics, tables: [this.table('attendance', 'O‘quvchilar davomati', [{ key: 'studentNo', label: 'Ichki raqam' }, { key: 'name', label: 'O‘quvchi' }, { key: 'present', label: 'Keldi' }, { key: 'late', label: 'Kechikdi' }, { key: 'absent', label: 'Sababsiz' }, { key: 'excused', label: 'Sababli' }, { key: 'unknown', label: 'Belgilanmagan' }, { key: 'rate', label: 'Davomat', kind: 'percent' }], rows, q.page, all)], notes: ['Davomat ochilgan jurnal darslaridagi ro‘yxat asosida hisoblanadi. Ochilmagan darslar “Darslar va jurnal”da ko‘rsatiladi.', 'Kelajakdagi va bekor qilingan darslar hisoblanmaydi. Sababli qoldirish foiz maxrajida qoladi; maktab topshirig‘i va belgilanmagan yozuvlar kirmaydi.'], chart: { title: 'Davomat yozuvlari', items: [{ name: 'Keldi', value: totals.present }, { name: 'Kechikdi', value: totals.late }, { name: 'Sababsiz', value: totals.absent }, { name: 'Sababli', value: totals.excused }, { name: 'Belgilanmagan', value: totals.unknown }] } };
    }
    async lessons(tx: Tx, r: AuthRequest, q: ReportQuery, a: Access, c: Context, all: boolean) {
        const clock=schoolClock();
        const incomplete=q.lessonState?Prisma.sql`WHERE NOT cancelled AND (date<${clock.date}::date OR date=${clock.date}::date AND "endMinute"<=${clock.minute}) AND (id IS NULL OR btrim(COALESCE(topic,''))='')`:Prisma.empty;
        const [summary] = await tx.$queryRaw<{
            total: number;
            recorded: number;
            cancelled: number;
            unopened: number;
            missing: number;
        }[]>(Prisma.sql `${this.lessonCte(r, q, a, c)} SELECT count(*)::int AS total,
      count(*) FILTER(WHERE NOT cancelled AND date<=${schoolToday()}::date AND id IS NOT NULL AND trim(topic)<>'')::int AS recorded,
      count(*) FILTER(WHERE cancelled)::int AS cancelled,
      count(*) FILTER(WHERE NOT cancelled AND date<=${schoolToday()}::date AND id IS NULL)::int AS unopened,
      count(*) FILTER(WHERE NOT cancelled AND date<=${schoolToday()}::date AND id IS NOT NULL AND trim(topic)='')::int AS missing FROM lessons ${incomplete}`);
        const rows = await tx.$queryRaw<ReportRow[]>(Prisma.sql `${this.lessonCte(r, q, a, c)} SELECT l.id,l.date::text AS date,l.ordinal,l."scopeName" AS scope,l."subjectName" AS subject,l."teacherName" AS teacher,
      CASE WHEN l.cancelled THEN 'Bekor qilingan' WHEN l.date>${schoolToday()}::date THEN 'Kelajakdagi dars' WHEN l.id IS NULL THEN 'Jurnal ochilmagan' WHEN trim(l.topic)='' THEN 'Mavzu kiritilmagan' ELSE 'O‘tilgani qayd etilgan' END AS state,
      (SELECT count(*)::int FROM "JournalParticipant" p WHERE p."schoolId"=${r.actor.schoolId} AND p."lessonId"=l.id AND p."attendance"='UNKNOWN' ${q.classId ? Prisma.sql `AND p."classId"=${q.classId}::uuid` : Prisma.empty}) AS unknown
      FROM lessons l ${incomplete} ORDER BY l.date DESC,l.ordinal,l."seriesId" LIMIT ${all ? 10001 : PAGE} OFFSET ${all ? 0 : (q.page - 1) * PAGE}`);
        limit(rows);
        const metrics: ReportMetric[] = [{ label: 'Jadvaldagi darslar', value: summary.total, note: 'Har bir seriya/sana bir marta', section: 'lessons' }, { label: 'O‘tilgani qayd etilgan', value: summary.recorded, note: 'Jurnal ochilgan va mavzu kiritilgan' }, { label: 'Bekor qilingan', value: summary.cancelled, note: 'Tarixdagi bekor qilingan darslar' }, { label: 'Jurnal ochilmagan', value: summary.unopened, note: 'Bugungacha rejalashtirilgan darslar' }, { label: 'Mavzu kiritilmagan', value: summary.missing, note: 'Bugungacha ochilgan darslar' }];
        return { metrics, tables: [{ ...this.table('lessons', 'Darslar ro‘yxati', [{ key: 'date', label: 'Sana' }, { key: 'ordinal', label: 'Dars' }, { key: 'scope', label: 'Sinf / guruh' }, { key: 'subject', label: 'Fan' }, { key: 'teacher', label: 'O‘qituvchi' }, { key: 'state', label: 'Holati' }, { key: 'unknown', label: 'Davomati belgilanmagan' }], rows, 1, true), total: summary.total }], notes: ['“O‘tilgani qayd etilgan” belgisi jurnal va mavzu mavjudligini bildiradi; darsning amalda o‘tilganini mustaqil tasdiqlamaydi.', 'To‘ldirilmagan holati tanlansa, faqat vaqti tugagan, ochilmagan yoki mavzusi bo‘sh darslar ko‘rinadi. Daraja guruhi darsi bir nechta sinfga tegishli bo‘lsa ham umumiy hisobda bir marta sanaladi. Jadvaldan olib tashlangan, jurnali ochilmagan eski darslar bu ro‘yxatda tiklanmaydi.'] };
    }
    async grades(tx: Tx, r: AuthRequest, q: ReportQuery, a: Access, c: Context, all: boolean) {
        const sid = r.actor.schoolId;
        const terms = c.terms.filter(t => (!q.termId || t.id === q.termId) && stamp(t.startDate) <= c.to && stamp(t.endDate) >= c.from);
        const policies = await tx.gradingPolicy.findMany({ where: { schoolId: sid, academicYearId: c.year.id, ...(q.subjectId ? { OR:[{subjectId:q.subjectId},{subjectId:null}] } : {}) }, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], take: 10001 });
        limit(policies);
        const states = await tx.journalTermState.findMany({ where: { schoolId: sid, termId: { in: c.terms.map(t => t.id) } }, select: { termId: true, closedAt: true, results: true } });
        const raw = await tx.$queryRaw<(Omit<ResultSource, 'date' | 'updatedAt' | 'attemptAt'> & {
            studentId: string;
            subjectId: string;
            classId: string;
            termId: string;
            attendance: string;
            date: Date;
            updatedAt: Date;
            attemptAt: Date;
        })[]>(Prisma.sql `
      ${this.lessonCte(r, q, a, c)} SELECT m."id",m."studentId",l."subjectId",p."classId",l."termId",m."assessmentId",a."rootId",m."score",l.date,m."updatedAt",a."createdAt" AS "attemptAt",a."kind",a."name",p.attendance
      FROM lessons l JOIN "JournalMark" m ON m."lessonId"=l.id AND m."schoolId"=${sid}
      JOIN "JournalAssessment" a ON a."id"=m."assessmentId" AND a."lessonId"=l.id AND a."schoolId"=m."schoolId"
      JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."studentId"=m."studentId" AND p."schoolId"=m."schoolId"
      WHERE NOT l.cancelled AND l.date<=${schoolToday()}::date AND m."status"='SCORED' ${q.classId ? Prisma.sql `AND p."classId"=${q.classId}::uuid` : Prisma.empty}
      ${a.classIds ? Prisma.sql`AND p."classId" IN (${ids(a.classIds)})` : Prisma.empty}
      ${a.studentIds ? Prisma.sql`AND p."studentId" IN (${ids(a.studentIds)})` : Prisma.empty}
      ORDER BY l.date,a."createdAt",a."id",m."id" LIMIT 100001`);
        limit(raw, 100000);
        const byKey = new Map<string, typeof raw>();
        for (const row of raw) {
            const key = row.termId + ':' + row.studentId + ':' + row.subjectId;
            const bucket = byKey.get(key) || [];
            bucket.push(row);
            byKey.set(key, bucket);
        }
        const rows: ReportRow[] = [];
        // A roster pair is included even if it has no mark, so missing pupils do not
        // vanish from the report. Every joined interval must actually intersect.
        for (const term of terms) {
            const from = stamp(term.startDate) > c.from ? stamp(term.startDate) : c.from, to = stamp(term.endDate) < c.to ? stamp(term.endDate) : c.to;
            const pairs = await tx.$queryRaw<{
                studentId: string;
                subjectId: string;
                classId: string;
                name: string;
                studentNo: string;
                subject: string;
                classCode: string;
            }[]>(Prisma.sql `
        ${this.courses(r, q, a, c)}, pairs AS (
          SELECT DISTINCT e."studentId",p."subjectId",e."classId" FROM permitted_courses p
          JOIN "ClassEnrollment" e ON e."classId"=p."classId" AND e."schoolId"=${sid}
          WHERE GREATEST(p."startDate",e."startDate",${from}::date)<LEAST(p."endDate",e."endDate",${to}::date+1)
          AND (p."groupId" IS NULL OR EXISTS(SELECT 1 FROM "GroupMember" m WHERE m."schoolId"=${sid} AND m."groupId"=p."groupId" AND m."enrollmentId"=e."id"
            AND GREATEST(m."startDate",p."startDate",e."startDate",${from}::date)<LEAST(m."endDate",p."endDate",e."endDate",${to}::date+1)))
          UNION SELECT p."studentId",l."subjectId",p."classId" FROM "JournalParticipant" p JOIN "JournalLesson" l ON l."id"=p."lessonId" AND l."schoolId"=p."schoolId"
          WHERE l."schoolId"=${sid} AND l."termId"=${term.id}::uuid AND l."date" BETWEEN ${from}::date AND ${to}::date AND NOT l."cancelled"
          ${q.classId ? Prisma.sql `AND p."classId"=${q.classId}::uuid` : Prisma.empty}${q.groupId ? Prisma.sql `AND l."groupId"=${q.groupId}::uuid` : Prisma.empty}
          ${q.subjectId ? Prisma.sql `AND l."subjectId"=${q.subjectId}::uuid` : Prisma.empty}${a.staffId || q.teacherId ? Prisma.sql `AND l."teacherId"=${a.staffId || q.teacherId}::uuid` : Prisma.empty}
        ) SELECT DISTINCT ON(p."studentId",p."subjectId") p.*,s."studentNo",concat_ws(' ',s."lastName",s."firstName",NULLIF(s."middleName",'')) AS name,su."name" AS subject,sc."code" AS "classCode"
        FROM pairs p JOIN "Student" s ON s."id"=p."studentId" AND s."schoolId"=${sid} JOIN "Subject" su ON su."id"=p."subjectId" AND su."schoolId"=${sid}
        JOIN "SchoolClass" sc ON sc."id"=p."classId" AND sc."schoolId"=${sid}
        LEFT JOIN LATERAL(SELECT max(e."startDate") AS latest FROM "ClassEnrollment" e WHERE e."schoolId"=${sid} AND e."studentId"=p."studentId" AND e."classId"=p."classId" AND e."startDate"<=${stamp(term.endDate)}::date AND e."endDate">${stamp(term.startDate)}::date AND e."startDate"<e."endDate") ce ON TRUE
        WHERE TRUE
        ${a.classIds ? Prisma.sql`AND p."classId" IN (${ids(a.classIds)})` : Prisma.empty}
        ${a.studentIds ? Prisma.sql`AND p."studentId" IN (${ids(a.studentIds)})` : Prisma.empty}
        ORDER BY p."studentId",p."subjectId",ce.latest DESC NULLS LAST,p."classId" LIMIT 10001`);
            limit(pairs);
            const state = states.find(s => s.termId === term.id), frozen = (Array.isArray(state?.results) ? state.results : []) as unknown as {
                studentId: string;
                subjectId: string;
                status: string;
                value: number | null;
                sum: number;
                count: number;
                policy?: {
                    annualPrecision: string;
                    rounding: string;
                };
            }[];
            for (const p of pairs) {
                const values = byKey.get(term.id + ':' + p.studentId + ':' + p.subjectId) || [];
                const ps = policies.filter(x => x.subjectId === p.subjectId && x.effectiveFrom <= term.startDate), policy = policies.find(x=>!x.subjectId && x.effectiveFrom<=term.startDate) || ps.find(x => x.classId === p.classId) || ps.find(x => !x.classId) || null;
                const calc = calculate(values.filter(x=>x.kind==='FINAL'||!(journalSettings(policy?.settings)||defaultJournalSettings).blockAbsent||!['ABSENT','EXCUSED'].includes(x.attendance)).map(x => ({ ...x, date: stamp(x.date), updatedAt: x.updatedAt.toISOString(), attemptAt: x.attemptAt.toISOString() })), policy);
                const final = state?.closedAt ? frozen.find(x => x.studentId === p.studentId && x.subjectId === p.subjectId) : null;
                const perYear = c.terms.map(t => { const s = states.find(s => s.termId === t.id); return s?.closedAt && Array.isArray(s.results) ? (s.results as unknown as typeof frozen).find(x => x.studentId === p.studentId && x.subjectId === p.subjectId) : undefined; });
                const complete = perYear.length > 0 && perYear.every(x => x?.status === 'READY' && x.value !== null && Number.isFinite(x.value) && x.count > 0);
                const last = perYear.filter((x): x is NonNullable<typeof x> => !!x).at(-1), annual = complete && last?.policy ? this.journal.annual(perYear as NonNullable<typeof last>[], last.policy.annualPrecision, last.policy.rounding) : null;
                rows.push({ ...(a.detailIds ? {studentId:p.studentId,subjectId:p.subjectId,classId:p.classId,termId:term.id} : {}), studentNo: p.studentNo, name: p.name, classCode: p.classCode, subject: p.subject, term: term.name, dailyAverage: calc.components ? calc.components.CURRENT.average : calc.average, dailyCount: calc.components ? calc.components.CURRENT.count : calc.count, average: calc.average, count: calc.count, readiness: stamp(term.startDate) > schoolToday() ? 'Chorak boshlanmagan' : calc.status === 'READY' ? 'Yetarli' : calc.status === 'NO_POLICY' ? 'Siyosat belgilanmagan' : 'Baho yetarli emas', final: final?.status === 'READY' ? final.value : null, finalState: state?.closedAt ? 'Yakunlangan' : 'Joriy', annual, annualState: annual === null ? 'Yakunlanmagan' : 'Yakunlangan' });
            }
        }
        limit(rows);
        rows.sort((x, y) => String(x.name).localeCompare(String(y.name), 'uz') || String(x.subject).localeCompare(String(y.subject), 'uz') || String(x.term).localeCompare(String(y.term), 'uz'));
        const scored = rows.filter(x => x.average !== null), metrics: ReportMetric[] = [{ label: 'O‘quvchi / fan / chorak', value: rows.length, note: 'Bir o‘quvchi turli fan va choraklarda alohida yozuv' }, { label: 'Bahosi mavjud yozuvlar', value: scored.length, note: 'Tanlangan davrning joriy natijalari', section: 'grades' }, { label: 'Baho yoki siyosat yetishmaydi', value: rows.filter(x => x.readiness !== 'Yetarli' && x.readiness !== 'Chorak boshlanmagan').length, note: 'Amaldagi jurnal hisoblash qoidasiga ko‘ra' }, { label: 'Yakuniy natijasi bor', value: rows.filter(x => x.final !== null).length, note: 'Faqat yopilgan chorak nusxasidan' }];
        return { metrics, tables: [this.table('grades', 'Fanlar bo‘yicha natijalar', [{ key: 'studentNo', label: 'Ichki raqam' }, { key: 'name', label: 'O‘quvchi' }, { key: 'classCode', label: 'Sinf' }, { key: 'subject', label: 'Fan' }, { key: 'term', label: 'Chorak' }, { key: 'average', label: 'Davrdagi joriy o‘rtacha' }, { key: 'count', label: 'Baholar soni' }, { key: 'readiness', label: 'Yetarlilik' }, { key: 'final', label: 'Yakuniy chorak' }, { key: 'finalState', label: 'Chorak holati' }, { key: 'annual', label: 'Yillik' }, { key: 'annualState', label: 'Yillik holati' }], rows, q.page, all)], notes: ['Joriy o‘rtacha tanlangan sanalardagi baholardan, qayta topshirish va baholash siyosatiga ko‘ra hisoblanadi. Yakuniy chorak va yillik natija to‘liq choraklarni anglatadi.', 'O‘qituvchi joriy hisobda faqat o‘z darslaridagi baholarni ko‘radi. Yakuniy natija ruxsatli o‘quvchi va fan uchun yopilgan chorak nusxasidan olinadi.', 'Yillik natija barcha belgilangan choraklar yopilib, yetarli natija saqlangandagina ko‘rinadi. Bahosiz yozuv nol emas.'] };
    }
    async finance(tx: Tx, r: AuthRequest, q: ReportQuery, a: Access, c: Context, all: boolean) {
        if (!a.finance)
            throw new ForbiddenException();
        const sid = r.actor.schoolId;
        const rows = await tx.$queryRaw<ReportRow[]>(Prisma.sql `
      WITH eligible AS(SELECT DISTINCT e."studentId" FROM "ClassEnrollment" e JOIN "SchoolClass" sc ON sc."id"=e."classId" AND sc."schoolId"=e."schoolId"
        WHERE e."schoolId"=${sid} AND sc."academicYearId"=${c.year.id}::uuid AND e."startDate"<=${c.to}::date AND e."endDate">${c.from}::date AND e."startDate"<e."endDate" ${q.classId ? Prisma.sql `AND e."classId"=${q.classId}::uuid` : Prisma.empty}
        UNION SELECT c."studentId" FROM "FinanceContract" c WHERE c."schoolId"=${sid} AND c."academicYearId"=${c.year.id}::uuid ${q.classId ? Prisma.sql `AND FALSE` : Prisma.empty}
      ), ops AS(SELECT o."studentId",sum(o."cashDelta") FILTER(WHERE o."paidAt" BETWEEN ${c.from}::date AND ${c.to}::date) AS cash,
        sum(o."amount") FILTER(WHERE o."kind"='REFUND' AND o."paidAt" BETWEEN ${c.from}::date AND ${c.to}::date) AS refunds,
        sum(o."debtDelta") FILTER(WHERE o."paidAt"<=${c.asOf}::date) AS debt,sum(o."advanceDelta") FILTER(WHERE o."paidAt"<=${c.asOf}::date) AS advance
        FROM "FinanceOperation" o WHERE o."schoolId"=${sid} AND o."studentId" IN(SELECT "studentId" FROM eligible) GROUP BY o."studentId"
      ), invoice AS(SELECT i."studentId",sum(i.total+COALESCE(adj.delta,0)) FILTER(WHERE i.kind='MONTHLY' AND i.period BETWEEN date_trunc('month',${c.from}::date) AND date_trunc('month',${c.to}::date)) AS issued,
        sum(GREATEST(0,i.total+COALESCE(adj.delta,0)-COALESCE(al.paid,0))) FILTER(WHERE i."dueDate"<${c.asOf}::date AND EXISTS(SELECT 1 FROM "FinanceOperation" o WHERE o."schoolId"=${sid} AND o."invoiceId"=i.id AND o."kind" IN('INVOICE','OPENING') AND o."paidAt"<=${c.asOf}::date)) AS overdue
        FROM "FinanceInvoice" i LEFT JOIN LATERAL(SELECT sum(o."invoiceDelta") AS delta FROM "FinanceOperation" o WHERE o."schoolId"=i."schoolId" AND o."invoiceId"=i.id AND o."kind" IN('ADJUSTMENT','CANCEL_INVOICE') AND o."paidAt"<=${c.asOf}::date) adj ON TRUE
        LEFT JOIN LATERAL(SELECT sum(al.amount) AS paid FROM "FinanceAllocation" al JOIN "FinanceOperation" o ON o."id"=al."operationId" AND o."schoolId"=al."schoolId" WHERE al."schoolId"=i."schoolId" AND al."invoiceId"=i.id AND o."paidAt"<=${c.asOf}::date) al ON TRUE
        WHERE i."schoolId"=${sid} AND EXISTS(SELECT 1 FROM "FinanceOperation" posted WHERE posted."schoolId"=i."schoolId" AND posted."invoiceId"=i.id AND posted."kind" IN('INVOICE','OPENING') AND posted."paidAt"<=${c.asOf}::date) AND i."studentId" IN(SELECT "studentId" FROM eligible) GROUP BY i."studentId"
      ) SELECT s.id,s."studentNo",concat_ws(' ',s."lastName",s."firstName",NULLIF(s."middleName",'')) AS name,
        COALESCE(o.cash,0)::text AS cash,COALESCE(o.refunds,0)::text AS refunds,COALESCE(o.debt,0)::text AS debt,COALESCE(o.advance,0)::text AS advance,COALESCE(i.issued,0)::text AS issued,COALESCE(i.overdue,0)::text AS overdue
      FROM eligible e JOIN "Student" s ON s.id=e."studentId" AND s."schoolId"=${sid} LEFT JOIN ops o ON o."studentId"=s.id LEFT JOIN invoice i ON i."studentId"=s.id
      ORDER BY s."lastName",s."firstName",s.id LIMIT 10001`);
        limit(rows);
        const total = (key: string) => rows.reduce((s, x) => s.plus(String(x[key] || 0)), new Prisma.Decimal(0)).toFixed(2);
        // Invoice snapshots contain the discount actually used when issued. Active
        // discount definitions are not retrospectively applied to old invoices.
        const [discountRow] = await tx.$queryRaw<{
            discount: Prisma.Decimal;
        }[]>(Prisma.sql `SELECT COALESCE(sum((line->>'discount')::numeric),0) AS discount
      FROM "FinanceInvoice" i CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(i.lines)='array' THEN i.lines ELSE '[]'::jsonb END) line
      WHERE i."schoolId"=${sid} AND i.kind='MONTHLY' AND i."studentId" IN(${ids(rows.map(x => String(x.id)))})
      AND i.period BETWEEN date_trunc('month',${c.from}::date) AND date_trunc('month',${c.to}::date)
      AND line->>'discount' ~ '^[0-9]+([.][0-9]+)?$'
      AND EXISTS(SELECT 1 FROM "FinanceOperation" o WHERE o."schoolId"=i."schoolId" AND o."invoiceId"=i.id AND o.kind='INVOICE' AND o."paidAt"<=${c.asOf}::date)
      AND NOT EXISTS(SELECT 1 FROM "FinanceOperation" o WHERE o."schoolId"=i."schoolId" AND o."invoiceId"=i.id AND o.kind='CANCEL_INVOICE' AND o."paidAt"<=${c.asOf}::date)`);
        const discount = new Prisma.Decimal(discountRow?.discount ?? 0);
        const metrics: ReportMetric[] = [{ label: 'Chiqarilgan hisoblar', value: total('issued'), kind: 'money', note: 'Tanlangan oylar bo‘yicha hisoblar', section: 'finance' }, { label: 'Davrdagi sof tushum', value: total('cash'), kind: 'money', note: 'To‘lovlar − qaytarish va bekor qilish; foyda emas' }, { label: 'Qarz', value: total('debt'), kind: 'money', note: c.asOf + ' sanasidagi qoldiq' }, { label: 'Avans', value: total('advance'), kind: 'money', note: c.asOf + ' sanasidagi taqsimlanmagan pul' }, { label: 'Muddati o‘tgan qarz', value: total('overdue'), kind: 'money', note: c.asOf + ' sanasigacha muddati o‘tgan hisoblar' }, { label: 'Pul qaytarishlar', value: total('refunds'), kind: 'money', note: 'Faqat amalda bajarilgani qayd etilganlar' }, { label: 'Hisoblardagi chegirma', value: discount.toFixed(2), kind: 'money', note: 'Hisob chiqarilganda saqlangan chegirma' }];
        return { metrics, tables: [this.table('finance', 'O‘quvchilar moliyaviy holati', [{ key: 'studentNo', label: 'Ichki raqam' }, { key: 'name', label: 'O‘quvchi' }, ...(['issued', 'cash', 'refunds', 'debt', 'advance', 'overdue'] as const).map((key, i) => ({ key, label: ['Chiqarilgan hisob', 'Sof tushum', 'Qaytarish', 'Qarz', 'Avans', 'Muddati o‘tgan'][i], kind: 'money' as const }))], rows, q.page, all)], notes: ['Sof tushum tanlangan aniq sanalardagi pul harakatidir. Qarz va avans kesim sanasigacha bo‘lgan barcha moliyaviy yozuvlardan olinadi. Xarajatlar hisobi yo‘q: foyda ko‘rsatilmaydi.', 'Hisob va chegirma ko‘rsatkichlari sana oralig‘i tegishli bo‘lgan to‘liq hisob oylarini qamraydi. Keyingi tuzatishlar tarixiy kesim sanasigacha olinadi.', 'O‘quv yili va sinf filtri shu davrda tegishli sinfda bo‘lgan o‘quvchilarni tanlaydi; ular bo‘yicha qarz oldingi davrlardan ham kelishi mumkin.'] };
    }
    async build(tx: Tx, r: AuthRequest, q: ReportQuery, a: Access, all = false): Promise<ReportData> {
        const c = await this.context(tx, r, a, q);
        const base = { section: q.section, title: reportTitles[q.section], page: q.page, generatedAt: new Date().toISOString(), from: c.from, to: c.to, asOf: c.asOf, filterLabels: c.filterLabels, canExport: q.section === 'finance' ? a.financeExport : q.section === 'overview' ? (!a.academic||a.academicExport)&&(!a.finance||a.financeExport) : a.academicExport };
        if (q.section === 'overview') {
            const metrics: ReportMetric[] = [], notes = ['Kartani bosib tegishli batafsil hisobotni oching. Natijalar faqat sizga ruxsat berilgan qamrovga tegishli.'];
            let chart: ReportData['chart'];
            if (a.academic) {
                const s = await this.students(tx, r, q, a, c, false), at = await this.attendance(tx, r, q, a, c, false), l = await this.lessons(tx, r, q, a, c, false);
                const [g] = await tx.$queryRaw<{
                    count: number;
                }[]>(Prisma.sql `${this.lessonCte(r, q, a, c)} SELECT count(DISTINCT (m."studentId",l."subjectId",l."termId"))::int AS count FROM lessons l JOIN "JournalMark" m ON m."lessonId"=l.id AND m."schoolId"=${r.actor.schoolId} WHERE NOT l.cancelled AND l.date<=${schoolToday()}::date AND m.status='SCORED' ${q.classId ? Prisma.sql `AND EXISTS(SELECT 1 FROM "JournalParticipant" p WHERE p."schoolId"=m."schoolId" AND p."lessonId"=l.id AND p."studentId"=m."studentId" AND p."classId"=${q.classId}::uuid)` : Prisma.empty}`);
                metrics.push(s.metrics[0], at.metrics[0], { label: 'Bahosi mavjud yozuvlar', value: g?.count || 0, note: 'O‘quvchi / fan / chorak bo‘yicha; yetarlilik alohida tekshiriladi', section: 'grades' }, l.metrics[3]);
                chart = s.chart;
                notes.push('Baholar ko‘rsatkichi o‘quvchi / fan / chorak yozuvlari sonidir. Davomat faqat belgilangan yozuvlar asosida hisoblanadi.');
            }
            if (a.finance && !q.groupId && !q.subjectId && !q.teacherId) {
                const f = await this.finance(tx, r, q, a, c, false);
                metrics.push(f.metrics[1], f.metrics[2]);
                if (!a.financeExport)
                    base.canExport = false;
            }
            return { ...base, metrics, tables: [], chart, notes };
        }
        const details = q.section === 'students' ? await this.students(tx, r, q, a, c, all) : q.section === 'attendance' ? await this.attendance(tx, r, q, a, c, all) : q.section === 'grades' ? await this.grades(tx, r, q, a, c, all) : q.section === 'lessons' ? await this.lessons(tx, r, q, a, c, all) : await this.finance(tx, r, q, a, c, all);
        return { ...base, ...details };
    }
    async data(r: AuthRequest, q: ReportQuery) { return this.read(r, (tx, a) => this.build(tx, r, q, a)); }
    async export(r: AuthRequest, q: ReportExport) {
        if (this.jobs.has(r.actor.id) || this.jobs.size >= 3)
            throw new ReportError('Eksport bajarilmoqda. Biroz kuting.', 429);
        this.jobs.add(r.actor.id);
        try {
            return await this.read(r, async (tx, a) => {
                if ((q.section === 'finance' || q.section === 'overview' && a.finance) && !a.financeExport || q.section!=='finance'&&a.academic&&!a.academicExport)
                    throw new ForbiddenException();
                const report = await this.build(tx, r, { ...q, page: 1 }, a, true);
                if (!report.canExport)
                    throw new ForbiddenException();
                const count = report.tables.reduce((s, t) => s + t.total, 0);
                if (count > (q.format === 'pdf' ? 1000 : 5000))
                    throw new ReportError('Eksport hajmi katta. Excel uchun 5 000, PDF uchun 1 000 qatorgacha. Filtrlarni toraytiring.', 413);
                const meta = [['Hisobot', report.title], ['Davr', report.from + ' — ' + report.to], ['Qoldiq / sig‘im kesimi', report.asOf], ['Filtrlar', report.filterLabels.join(' · ')], ['Tayyorlangan vaqt', new Date(report.generatedAt).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })], ...report.metrics.map(m => [m.label, display(m.value, m.kind), m.note]), ...report.notes.map(n => ['Izoh', n])];
                let bytes: Buffer;
                try {
                    if (q.format === 'xlsx')
                        bytes = await zipParts(workbookParts([{ name: 'Hisobot haqida', xml: worksheet(meta, [35, 60, 65], 4 * 1024 * 1024) }, ...report.tables.map((t, i) => ({ name: 'Jadval ' + (i + 1), xml: worksheet([t.columns.map(c => c.label), ...t.rows.map(row => t.columns.map(c => display(row[c.key], c.kind)))], t.columns.map(() => 26), 8 * 1024 * 1024) }))]));
                    else
                        bytes = await receiptPdf([report.title, ...meta.slice(1).map(row => row.join(' · ')), ...report.tables.flatMap(t => [t.title, t.columns.map(c => c.label).join(' | '), ...t.rows.map(row => t.columns.map(c => c.label + ': ' + display(row[c.key], c.kind)).join(' · '))])], { footer: 'Maktab hisoboti', maxLines: 1100, maxWrapped: 12000 });
                }
                catch (e) {
                    if (e instanceof RangeError)
                        throw new ReportError('Eksport hajmi katta. Filtrlarni toraytiring.', 413);
                    throw e;
                }
                if (bytes.length > 12 * 1024 * 1024)
                    throw new ReportError('Eksport hajmi katta. Filtrlarni toraytiring.', 413);
                await audit(tx, { actorId: r.actor.id, actorName: r.actor.name, actorRole: r.actor.role, action: 'REPORT_EXPORTED', entityId: 'reports-' + q.section, after: { section: q.section, format: q.format, academicYearId: q.academicYearId || null, termId: q.termId || null, classId: q.classId || null, groupId: q.groupId || null, subjectId: q.subjectId || null, teacherId: q.teacherId || null, from: report.from, to: report.to, rows: count } });
                return bytes;
            });
        }
        finally {
            this.jobs.delete(r.actor.id);
        }
    }
}
function display(v: unknown, kind?: string) { return v === null || v === undefined ? '—' : kind === 'percent' ? String(v) + '%' : kind === 'money' ? amount(String(v)) + ' UZS' : String(v); }
type Context = Awaited<ReturnType<ReportsService['context']>>;
@Controller('reports')
@Authenticated()
export class ReportsController {
    constructor(private readonly service: ReportsService) { }
    @Get('catalog')
    catalog(
    @Req()
    r: AuthRequest,
    @Query()
    q: ReportQuery) { return this.service.catalog(r, q); }
    @Get('data')
    data(
    @Req()
    r: AuthRequest,
    @Query()
    q: ReportQuery) { return this.service.data(r, q); }
    @Post('export')
    async export(
    @Req()
    r: AuthRequest,
    @Body()
    q: ReportExport,
    @Res()
    res: Response) {
        const bytes = await this.service.export(r, q);
        res.setHeader('Content-Type', q.format === 'pdf' ? 'application/pdf' : XLSX_MIME);
        res.setHeader('Content-Disposition', `attachment; filename="report-${q.section}.${q.format}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(bytes);
    }
}
