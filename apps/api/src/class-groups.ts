import { Body, Controller, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, Res, HttpException, HttpCode } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { Response } from 'express';
import { Database } from './database';
import { AcademicService } from './academic';
import { GroupService } from './groups';
import { AuthRequest, Director } from './security';
import { config } from './config';
import {digest} from './crypto';
import { SettingsError } from './settings-rules';
import { dateOnly, nextDate, schoolToday } from './student-rules';
import { teacherFor, checkInternalTeacher } from './group-rules';
import { balancedSizes, distribute, DistributionStudent } from './class-group-distribution';
import { ClassGroupBulk, ClassGroupConfirm, ClassGroupHistory, ClassGroupOperation, ClassGroupPatch, ClassGroupSubjectPatch } from './class-group-dto';
import { workbookParts, worksheet, XLSX_MIME } from './xlsx-workbook';
import { zipParts } from './teacher-xlsx';
const day = (d: Date) => d.toISOString().slice(0, 10);
const maxDate = (...d: Date[]) => new Date(Math.max(...d.map(v => v.getTime())));
const minDate = (...d: Date[]) => new Date(Math.min(...d.map(v => v.getTime())));
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const pupilSelect = { id: true, studentNo: true, lastName: true, firstName: true, middleName: true, status: true, version: true } as const;
const groupSelect = { id: true, code: true, name: true, level: true, capacity: true, version: true, startDate: true, endDate: true, teachers: { select: { id: true, teacherId: true, startDate: true, endDate: true, teacher: { select: { id: true, lastName: true, firstName: true } } } } } as const;
const key = Buffer.from(hkdfSync('sha256', config.encryptionKey, Buffer.alloc(0), 'maktabcrm:class-groups:v1', 32));
type Tx = Prisma.TransactionClient;
type Ticket = {
    actor: string;
    session: string;
    expires: number;
    seed: string;
    fingerprint: string;
    bulk?: ClassGroupBulk;
    schemeId?: string;
    operation?: ClassGroupOperation;
};
function seal(value: Ticket) { const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(Buffer.from('class-group-preview:v1')); const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]); return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url'); }
function open(value: string, req: AuthRequest): Ticket { try {
    const b = Buffer.from(value, 'base64url'), cipher = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
    cipher.setAAD(Buffer.from('class-group-preview:v1'));
    cipher.setAuthTag(b.subarray(12, 28));
    const t = JSON.parse(Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]).toString()) as Ticket;
    if (t.actor !== req.actor.id || t.session !== req.sessionId)
        throw Error();
    if (t.expires < Date.now())
        throw new SettingsError('Tasdiqlash muddati tugadi. Natijani qayta tekshiring.', 410);
    return t;
}
catch (e) {
    if (e instanceof SettingsError)
        throw e;
    throw new SettingsError('Tasdiqlash ma’lumoti yaroqsiz.', 403);
} }
@Injectable()
export class ClassGroupService {
    constructor(private readonly db: Database, private readonly academic: AcademicService, private readonly groups: GroupService) { }
    private ticket(req: AuthRequest, data: Omit<Ticket, 'actor' | 'session' | 'expires'>) { return seal({ ...data, actor: req.actor.id, session: req.sessionId, expires: Date.now() + 10 * 60000 }); }
    // Only usable, current/future groups reserve this setting. Empty schemes
    // and ended teaching plans are retained as history, not counted as groups.
    private subjectUsage(tx: Tx, sid: string) {
        const today = dateOnly(schoolToday());
        return tx.$queryRaw<{
            subjectId: string;
            activeGroups: number;
        }[]> `
          SELECT s."subjectId",COUNT(g.id)::int "activeGroups"
          FROM "TeachingGroup" g JOIN "GroupScheme" s ON s.id=g."schemeId" AND s."schoolId"=g."schoolId"
          JOIN "AcademicYear" y ON y.id=s."academicYearId" AND y."schoolId"=s."schoolId"
          WHERE s."schoolId"=${sid} AND s.mode='INTERNAL_GROUP' AND s.active AND s."deletedAt" IS NULL
            AND y.status IN ('ACTIVE','DRAFT') AND g.active AND g."deletedAt" IS NULL
            AND g."endDate">GREATEST(g."startDate",${today}::date)
            AND EXISTS(SELECT 1 FROM "ClassTeachingPlan" p WHERE p."schoolId"=s."schoolId" AND p."schemeId"=s.id
              AND p."endDate">GREATEST(p."startDate",${today}::date) AND p."startDate"<g."endDate" AND p."endDate">g."startDate")
          GROUP BY s."subjectId"`;
    }
    async meta(req: AuthRequest, yearId: string) {
        const sid = req.actor.schoolId, year = await this.academic.year(this.db, sid, yearId), today = dateOnly(schoolToday()), at = maxDate(year.startDate, minDate(today, year.endDate));
        const [classes, subjects, terms, plans, usage] = await Promise.all([
            this.db.schoolClass.findMany({ take: 1001, where: { schoolId: sid, academicYearId: yearId, active: true }, orderBy: [{ grade: 'asc' }, { label: 'asc' }], select: { id: true, code: true, grade: true, label: true, capacity: true, version: true, _count: { select: { enrollments: { where: { startDate: { lte: at }, endDate: { gt: at }, student: { status: { in: ['ACTIVE', 'PROBATION'] } } } } } } } }),
            this.db.subject.findMany({ take: 201, where: { schoolId: sid, active: true }, orderBy: { name: 'asc' }, select: { id: true, code: true, name: true, splitGroups: true, version: true } }),
            this.db.term.findMany({ where: { schoolId: sid, academicYearId: yearId }, orderBy: { order: 'asc' }, select: { id: true, name: true, order: true, startDate: true, endDate: true, status: true } }),
            this.db.classTeachingPlan.findMany({ take: 20001, where: { schoolId: sid, schoolClass: { academicYearId: yearId }, startDate: { lt: nextDate(year.endDate) }, endDate: { gt: year.startDate } }, select: { id: true, version: true, classId: true, subjectId: true, startDate: true, endDate: true, mode: true, teacher: { select: { lastName: true, firstName: true } }, scheme: { select: { id: true, active: true, deletedAt: true, startDate: true, endDate: true, groups: { where: { active: true, deletedAt: null }, select: { ...groupSelect, _count: { select: { members: { where: { startDate: { lte: at }, endDate: { gt: at } } } } } } } } } } }),
            this.subjectUsage(this.db, sid)
        ]);
        if (classes.length > 1000 || subjects.length > 200 || plans.length > 20000)
            throw new SettingsError('Ro‘yxat hajmi chegaradan oshdi.', 409);
        const historical=year.endDate<today || !['ACTIVE','DRAFT'].includes(year.status);
        const cells = plans.filter(p => p.startDate < p.endDate && (historical || p.endDate > at)).map(p => {
            const point=maxDate(p.startDate,minDate(at,new Date(p.endDate.getTime()-86400000)));
            const count = classes.find(c => c.id === p.classId)?._count.enrollments ?? 0, g = (p.scheme?.groups ?? []).filter(g => g.startDate < p.endDate && g.endDate > (historical?p.startDate:maxDate(p.startDate,at))), assigned = g.reduce((s, v) => s + v._count.members, 0), unassigned = Math.max(0, count - assigned), missing = g.some(v => !v.teachers.some(t => t.startDate <= point && t.endDate > point));
            return { planId: p.id, version: p.version, classId: p.classId, subjectId: p.subjectId, schemeId: p.mode === 'INTERNAL_GROUP' && p.scheme?.active && !p.scheme.deletedAt ? p.scheme.id : null, sourceState: p.scheme?.deletedAt ? 'DELETED' : p.scheme && !p.scheme.active ? 'INACTIVE' : 'ACTIVE', teacherName: p.teacher ? p.teacher.lastName + ' ' + p.teacher.firstName : null, mode: p.mode, startDate: day(p.startDate), endDate: day(new Date(p.endDate.getTime() - 86400000)), groups: g.length, assigned, unassigned, missingTeacher: missing, teachers: g.flatMap(v => v.teachers.filter(t => t.startDate <= point && t.endDate > point).map(t => t.teacher.lastName + ' ' + t.teacher.firstName.slice(0, 1) + '.')) };
        });
        return { year, terms, subjects: subjects.map(s => ({ ...s, activeGroups: usage.find(u => u.subjectId === s.id)?.activeGroups ?? 0 })), classes: classes.map(({ _count, ...c }) => ({ ...c, pupils: _count.enrollments })), cells };
    }
    subject(req: AuthRequest, id: string, b: ClassGroupSubjectPatch) {
        return this.academic.write(req, async (tx) => {
            const sid = req.actor.schoolId, s = await tx.subject.findFirst({ where: { id, schoolId: sid, active: true }, select: { id: true, version: true, splitGroups: true } });
            if (!s)
                throw new NotFoundException();
            this.academic.version(s, b.version);
            if (!b.splitGroups) {
                const count = (await this.subjectUsage(tx, sid)).find(u => u.subjectId === id)?.activeGroups ?? 0;
                if (count)
                    throw new SettingsError(`Bu fanda ${count} ta amaldagi guruh bor. Faqat jadvaldan yashirish uchun “Ko‘rinadigan fanlar” tanlovidan foydalaning.`, 409);
            }
            const result = await tx.subject.update({ where: { id, version: b.version }, data: { splitGroups: b.splitGroups, version: { increment: 1 } }, select: { id: true, version: true, splitGroups: true } });
            return this.academic.record(tx, req, 'SUBJECT_GROUP_MODE_CHANGED', result, s);
        });
    }
    private async bulkPlan(tx: Tx, req: AuthRequest, b: ClassGroupBulk, seed: string) {
        if (b.classIds.length * b.subjectIds.length > 200)
            throw new SettingsError('Bir amalda 200 tagacha sinf va fan juftligi tanlanadi.', 400);
        const sid = req.actor.schoolId, year = await this.academic.year(tx, sid, b.yearId);
        this.academic.editable(year.status);
        let start = year.startDate, end = nextDate(year.endDate);
        if (b.termId) {
            const term = await tx.term.findFirst({ where: { id: b.termId, schoolId: sid, academicYearId: year.id } });
            if (!term || ['CLOSED', 'ARCHIVED'].includes(term.status))
                throw new SettingsError('Faol yoki rejalashtirilgan chorakni tanlang.', 409);
            start = term.startDate;
            end = nextDate(term.endDate);
        }
        if (end <= dateOnly(schoolToday()))
            throw new SettingsError('Tugagan davrda guruh yaratib bo‘lmaydi.', 409);
        const classes = await tx.schoolClass.findMany({ where: { id: { in: b.classIds }, schoolId: sid, academicYearId: year.id, active: true }, orderBy: [{ grade: 'asc' }, { label: 'asc' }], select: { id: true, code: true, capacity: true, version: true } }), subjects = await tx.subject.findMany({ where: { id: { in: b.subjectIds }, schoolId: sid, active: true, splitGroups: true }, orderBy: { id: 'asc' }, select: { id: true, code: true, name: true, version: true } });
        if (classes.length !== b.classIds.length || subjects.length !== b.subjectIds.length)
            throw new SettingsError('Faol sinf va guruhlarga bo‘linadigan fanlarni tanlang.', 409);
        if (classes.some(c => c.capacity < b.count))
            throw new SettingsError('Sinf sig‘imi guruhlar sonidan kam.', 409);
        const reservations = await tx.classTeachingPlan.findMany({ where: { schoolId: sid, classId: { in: b.classIds }, subjectId: { in: b.subjectIds }, startDate: { lt: end }, endDate: { gt: start }, NOT: { startDate: { equals: tx.classTeachingPlan.fields.endDate } } }, orderBy: { id: 'asc' }, select: { id: true, classId: true, subjectId: true, startDate: true, endDate: true, version: true } });
        const at = maxDate(start, dateOnly(schoolToday()));
        // Past reservations stay untouched. A replacement begins today, so the
        // database exclusion constraint continues to protect the old period.
        if (reservations.some(p => p.endDate > at))
            throw new SettingsError('Tanlangan sinf va fanda shu davr uchun reja mavjud. Davrni yoki tanlovni o‘zgartiring.', 409);
        const enrollments = await tx.classEnrollment.findMany({ where: { schoolId: sid, classId: { in: b.classIds }, startDate: { lte: at }, endDate: { gt: at }, student: { status: { in: ['ACTIVE', 'PROBATION'] } } }, orderBy: { id: 'asc' }, select: { id: true, classId: true, startDate: true, endDate: true, student: { select: pupilSelect } } });
        if (enrollments.length * b.subjectIds.length > 50000)
            throw new SettingsError('Bir amaldagi o‘quvchi biriktirishlari chegaradan oshdi.', 409);
        const scopes = classes.flatMap(c => subjects.map(s => { const sizes = balancedSizes(c.capacity, b.count), students = enrollments.filter(e => e.classId === c.id).map(e => ({ ...e.student, groupId: null }) as DistributionStudent), allocation = distribute(students, sizes.map((capacity, i) => ({ id: String(i), capacity })), b.method, seed, false); const adjusted = reservations.some(p => p.classId === c.id && p.subjectId === s.id); return { startDate: day(adjusted ? at : start), endDate: day(new Date(end.getTime() - 86400000)), adjusted, classId: c.id, classCode: c.code, subjectId: s.id, subjectCode: s.code, subjectName: s.name, capacities: sizes, students: students.length, allocation: [...allocation] }; }));
        return { scopes, start, end, at, enrollments, fingerprint: hash({ year, classes, subjects, start, end, at, enrollments, reservations }) };
    }
    bulkPreview(req: AuthRequest, b: ClassGroupBulk) { return this.academic.write(req, async (tx) => { const seed = randomBytes(16).toString('hex'), p = await this.bulkPlan(tx, req, b, seed); return { token: this.ticket(req, { seed, fingerprint: p.fingerprint, bulk: b }), schemes: p.scopes.length, groups: p.scopes.length * b.count, pupils: b.method === 'NONE' ? 0 : p.scopes.reduce((n, s) => n + s.students, 0), scopes: p.scopes.map(({ allocation, ...s }) => s) }; }, 30000); }
    confirm(req: AuthRequest, b: ClassGroupConfirm) {
        const t = open(b.token, req), receipt = hash(b.token);
        return this.academic.write(req, async (tx) => {
            if (await tx.auditEvent.findFirst({ where: { actorId: req.actor.id, entityId: receipt, action: 'CLASS_GROUP_CONFIRMED' }, select: { id: true } }))
                return { saved: true, replayed: true };
            if (t.bulk) {
                const p = await this.bulkPlan(tx, req, t.bulk, t.seed);
                if (p.fingerprint !== t.fingerprint)
                    throw new SettingsError('Ma’lumot o‘zgargan. Natijani qayta tekshiring.', 409);
                for (const scope of p.scopes) {
                    let code = (scope.subjectCode + '-' + scope.classCode).toUpperCase().slice(0, 32);
                    if (await tx.groupScheme.count({ where: { schoolId: req.actor.schoolId, academicYearId: t.bulk.yearId, code } }))
                        code = code.slice(0, 25) + '-' + randomBytes(3).toString('hex').toUpperCase();
                    const scheme = await tx.groupScheme.create({ data: { schoolId: req.actor.schoolId, academicYearId: t.bulk.yearId, subjectId: scope.subjectId, mode: 'INTERNAL_GROUP', workspaceManaged: true, code, name: (scope.subjectName + ' · ' + scope.classCode).slice(0, 100), startDate: dateOnly(scope.startDate), endDate: p.end }, select: { id: true } });
                    const plan = await tx.classTeachingPlan.create({ data: { schoolId: req.actor.schoolId, classId: scope.classId, subjectId: scope.subjectId, schemeId: scheme.id, mode: 'INTERNAL_GROUP', startDate: dateOnly(scope.startDate), endDate: p.end }, select: { id: true } }), groupIds = scope.capacities.map(() => randomUUID());
                    await tx.teachingGroup.createMany({ data: scope.capacities.map((capacity, i) => ({ id: groupIds[i], schoolId: req.actor.schoolId, schemeId: scheme.id, code: code + '-' + (i + 1), name: (scope.subjectName + ' · ' + scope.classCode + ' · ' + (i + 1) + '-guruh').slice(0, 100), capacity, startDate: dateOnly(scope.startDate), endDate: p.end })) });
                    const rows = scope.allocation.filter(([, g]) => g !== null).map(([studentId, g]) => { const e = p.enrollments.find(e => e.student.id === studentId && e.classId === scope.classId)!; return { schoolId: req.actor.schoolId, schemeId: scheme.id, groupId: groupIds[Number(g)], planId: plan.id, studentId, enrollmentId: e.id, startDate: maxDate(p.at, e.startDate), endDate: minDate(e.endDate, p.end) }; });
                    if (rows.length)
                        await tx.groupMember.createMany({ data: rows });
                    await this.groups.record(tx, req, 'CLASS_GROUP_CREATED', scheme.id, { groups: groupIds, students: rows.length, method: t.bulk.method, date: day(p.at), startDate:scope.startDate, endDate:scope.endDate, manual: false });
                }
            }
            else if (t.schemeId && t.operation) {
                const p = await this.operationPlan(tx, req, t.schemeId, t.operation, t.seed);
                if (p.fingerprint !== t.fingerprint)
                    throw new SettingsError('Guruh yoki ro‘yxat o‘zgargan. Natijani qayta tekshiring.', 409);
                await this.saveOperation(tx, req, t.schemeId, t.operation, p);
            }
            else
                throw new SettingsError('Tasdiq yaroqsiz.', 400);
            await this.groups.record(tx, req, 'CLASS_GROUP_CONFIRMED', receipt, { saved: true });
            return { saved: true };
        }, 30000);
    }
    private async state(tx: Tx, sid: string, id: string, date?: string, editable = false) {
        const scheme = await tx.groupScheme.findFirst({ where: { id, schoolId: sid, mode: 'INTERNAL_GROUP', active: true, deletedAt: null }, select: { id: true, subjectId: true, academicYearId: true, name: true, workspaceManaged: true, version: true, startDate: true, endDate: true, academicYear: { select: { status: true, name: true, startDate: true, endDate: true } }, subject: { select: { name: true, code: true, active: true } }, plans: { orderBy: { startDate: 'asc' }, select: { id: true, classId: true, startDate: true, endDate: true, version: true, schoolClass: { select: { id: true, code: true, capacity: true, active: true, version: true } } } }, groups: { where: { active: true, deletedAt: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: groupSelect } } });
        if (!scheme || !scheme.plans.length || new Set(scheme.plans.map(p=>p.classId)).size!==1)
            throw new NotFoundException();
        if (editable) {
            this.academic.editable(scheme.academicYear.status);
            if (!scheme.subject.active || !scheme.plans[0].schoolClass.active)
                throw new SettingsError('Sinf yoki fan faol emas.', 409);
        }
        const requested = date ? dateOnly(date) : maxDate(scheme.startDate, minDate(dateOnly(schoolToday()), new Date(scheme.endDate.getTime() - 86400000)));
        const plans=scheme.plans.filter(p=>p.startDate<p.endDate);
        const plan=plans.find(p=>p.startDate<=requested&&p.endDate>requested)??plans.find(p=>p.startDate>requested)??plans.at(-1);
        if(!plan)throw new SettingsError('Sxemada amaldagi yoki tarixiy fan davri yo‘q.',409);
        const at=date?requested:maxDate(plan.startDate,minDate(requested,new Date(plan.endDate.getTime()-86400000)));
        if (at < plan.startDate || at >= plan.endDate)
            throw new SettingsError('Amal sanasi guruh davrida bo‘lsin.', 409);
        if (editable && at > maxDate(scheme.startDate, dateOnly(schoolToday())))
            throw new SettingsError('Kelajakdagi ko‘chirishga ruxsat yo‘q.', 409);
        const [enrollments, members, events] = await Promise.all([
            tx.classEnrollment.findMany({ where: { schoolId: sid, classId: plan.classId, startDate: { lte: at }, endDate: { gt: at }, student: editable || at >= dateOnly(schoolToday()) ? { status: { in: ['ACTIVE', 'PROBATION'] } } : {} }, orderBy: { id: 'asc' }, select: { id: true, startDate: true, endDate: true, student: { select: pupilSelect } } }),
            tx.groupMember.findMany({ where: { schoolId: sid, schemeId: id, startDate: { lte: at }, endDate: { gt: at } }, orderBy: { id: 'asc' }, select: { id: true, studentId: true, groupId: true, startDate: true, endDate: true, enrollmentId: true } }),
            tx.$queryRaw<{
                studentId: string;
                manual: boolean;
                toGroupId: string | null;
            }[]> `SELECT DISTINCT ON("studentId") "studentId",manual,"toGroupId" FROM "ClassGroupEvent" WHERE "schoolId"=${sid} AND "schemeId"=${id}::uuid AND date<=${at} ORDER BY "studentId",date DESC,sequence DESC`
        ]);
        if (enrollments.length > 500)
            throw new SettingsError('Sinf ro‘yxati chegaradan oshdi.', 409);
        const students = enrollments.map(e => ({ ...e.student, groupId: members.find(m => m.studentId === e.student.id)?.groupId ?? null, pinned: events.find(v => v.studentId === e.student.id)?.manual ?? false }));
        const groups = scheme.groups.filter(g => g.startDate <= at && g.endDate > at);
        return { scheme, plan, at, enrollments, members, students, groups };
    }
    async board(req: AuthRequest, id: string) { return this.db.$transaction(async (tx) => { const s = await this.state(tx, req.actor.schoolId, id), teachers = await tx.staffProfile.findMany({ where: { schoolId: req.actor.schoolId, active: true, kind: 'TEACHER', startDate: { lte: s.at }, OR: [{ endDate: null }, { endDate: { gte: new Date(s.plan.endDate.getTime() - 86400000) } }], subjects: { some: { schoolId: req.actor.schoolId, subjectId: s.scheme.subjectId, active: true, subject: { active: true } } } }, orderBy: { lastName: 'asc' }, select: { id: true, firstName: true, lastName: true } }); return { id: s.scheme.id, name: s.scheme.name, year: s.scheme.academicYear.name, periodName: s.scheme.startDate.getTime() === s.scheme.academicYear.startDate.getTime() && s.scheme.endDate.getTime() === nextDate(s.scheme.academicYear.endDate).getTime() ? 'Butun yil' : day(s.scheme.startDate) + ' — ' + day(new Date(s.scheme.endDate.getTime() - 86400000)), readonly: !['ACTIVE', 'DRAFT'].includes(s.scheme.academicYear.status) || s.scheme.endDate <= dateOnly(schoolToday()) || s.plan.endDate <= dateOnly(schoolToday()) || s.plan.startDate>maxDate(s.scheme.startDate,dateOnly(schoolToday())), subject: s.scheme.subject, class: s.plan.schoolClass, startDate: day(s.scheme.startDate), endDate: day(new Date(s.scheme.endDate.getTime() - 86400000)), date: day(s.at), groups: s.groups.map(g => ({ id: g.id, name: g.name, code: g.code, level: g.level, capacity: g.capacity, version: g.version, teacherId: g.teachers.find(t => t.startDate <= s.at && t.endDate > s.at)?.teacherId ?? null })), students: s.students.map(({ version, pinned, ...v }) => ({ ...v, manual: pinned })), teachers }; }); }
    private async operationPlan(tx: Tx, req: AuthRequest, id: string, b: ClassGroupOperation, seed: string) {
        const s = await this.state(tx, req.actor.schoolId, id, b.date, true);
        if ((!s.groups.length && b.kind !== 'ADD') || s.groups.length > 4)
            throw new SettingsError('Amaldagi 1–4 ta guruh bo‘lishi kerak.', 409);
        if (b.kind !== 'ADD' && (b.teacherId || b.level))
            throw new SettingsError('O‘qituvchi va izoh faqat yangi guruh uchun.', 400);
        if (b.kind !== 'MOVE' && (b.studentId || b.targetGroupId || b.removal))
            throw new SettingsError('Ko‘chirish maydonlari bu amalga tegishli emas.', 400);
        if (b.kind === 'ADD' && !['MINIMAL', 'ALPHABETICAL', 'RANDOM', 'NONE'].includes(b.method) || b.kind === 'REDISTRIBUTE' && !['ALPHABETICAL', 'RANDOM', 'GRADES'].includes(b.method) || b.kind === 'FILL' && b.method !== 'FILL')
            throw new SettingsError('Taqsimlash usuli noto‘g‘ri.', 400);
        const caps = s.groups.map(g => ({ id: g.id, capacity: g.capacity }));
        let newId: string | null = null;
        if (b.kind === 'ADD') {
            if (s.groups.length >= 4)
                throw new SettingsError('4 tagacha guruh yaratish mumkin.', 409);
            newId = 'NEW';
            const sizes = balancedSizes(s.plan.schoolClass.capacity, s.groups.length + 1);
            if (sizes.some(v => v < 1))
                throw new SettingsError('Yangi guruh uchun sig‘im yetarli emas.', 409);
            caps.forEach((g, i) => g.capacity = sizes[i]);
            caps.push({ id: newId, capacity: sizes.at(-1)! });
            if (b.method === 'NONE' && caps.some(g => s.students.filter(p => p.groupId === g.id).length > g.capacity)) {
                caps.slice(0, -1).forEach(g => g.capacity = Math.max(1, s.students.filter(p => p.groupId === g.id).length));
                caps.at(-1)!.capacity = s.plan.schoolClass.capacity - caps.slice(0, -1).reduce((n, g) => n + g.capacity, 0);
                if (caps.at(-1)!.capacity < 1)
                    throw new SettingsError('Bo‘sh guruh uchun joy yo‘q. Taqsimlash usulini tanlang.', 409);
            }
            if (b.teacherId) {
                await teacherFor(tx, req.actor.schoolId, b.teacherId, s.scheme.subjectId, s.at, s.plan.endDate);
                await checkInternalTeacher(tx, req.actor.schoolId, { id, mode: 'INTERNAL_GROUP' }, b.teacherId, s.at, s.plan.endDate);
            }
        }
        let students: DistributionStudent[] = s.students;
        if (b.method === 'GRADES') {
            const means = await tx.$queryRaw<{
                studentId: string;
                average: number;
            }[]> `SELECT m."studentId",AVG(m.score)::float8 average FROM "JournalMark" m JOIN "JournalLesson" l ON l.id=m."lessonId" AND l."schoolId"=m."schoolId" WHERE m."schoolId"=${req.actor.schoolId} AND l."academicYearId"=${s.scheme.academicYearId}::uuid AND l."subjectId"=${s.scheme.subjectId}::uuid AND NOT l.cancelled AND l.date<=${s.at} AND m.status='SCORED' GROUP BY m."studentId"`;
            students = students.map(v => ({ ...v, average: means.find(m => m.studentId === v.id)?.average ?? null }));
        }
        let placements: Map<string, string | null>;
        if (b.kind === 'MOVE') {
            const pupil = students.find(v => v.id === b.studentId);
            if (!pupil || b.targetGroupId && !caps.some(g => g.id === b.targetGroupId))
                throw new NotFoundException();
            placements = new Map(students.map(v => [v.id, v.groupId]));
            placements.set(pupil.id, b.targetGroupId ?? null);
            if (caps.some(g => [...placements.values()].filter(v => v === g.id).length > g.capacity))
                throw new SettingsError('Maqsad guruh to‘lgan. Sig‘imni o‘zgartiring yoki boshqa guruhni tanlang.', 409);
        }
        else
            placements = distribute(students, caps, b.method, seed, b.keepManual);
        const changes = students.filter(v => v.groupId !== placements.get(v.id)).map(v => ({ studentId: v.id, studentNo: v.studentNo, name: v.lastName + ' ' + v.firstName, fromGroupId: v.groupId, toGroupId: placements.get(v.id) ?? null }));
        if (s.at < dateOnly(schoolToday()) && changes.length) {
            const ids = changes.map(c => c.studentId);
            const [blocked] = await tx.$queryRaw<{
                n: number;
            }[]> `SELECT count(*)::int n FROM "JournalParticipant" p JOIN "JournalLesson" l ON l.id=p."lessonId" AND l."schoolId"=p."schoolId" WHERE p."schoolId"=${req.actor.schoolId} AND p."studentId"=ANY(${ids}::uuid[]) AND l."subjectId"=${s.scheme.subjectId}::uuid AND l.date>=${s.at} AND NOT l.cancelled`;
            if (blocked.n)
                throw new SettingsError('Tanlangan sanadan keyin dars yozuvlari bor. Bugungi sanani tanlang; eski jurnal saqlanadi.', 409);
        }
        if (caps.reduce((n, g) => n + g.capacity, 0) > s.plan.schoolClass.capacity)
            throw new SettingsError('Guruhlar sig‘imi sinf sig‘imidan oshgan.', 409);
        return { ...s, caps, newId, changes, placements, fingerprint: hash({ scheme: s.scheme, enrollments: s.enrollments, members: s.members, students, caps, changes }) };
    }
    preview(req: AuthRequest, id: string, b: ClassGroupOperation) { return this.academic.write(req, async (tx) => { const seed = randomBytes(16).toString('hex'), p = await this.operationPlan(tx, req, id, b, seed); return { token: this.ticket(req, { seed, fingerprint: p.fingerprint, schemeId: id, operation: b }), changes: p.changes, groups: p.caps.map((g, i) => ({ ...g, name: (i + 1) + '-guruh', before: p.students.filter(s => s.groupId === g.id).length, after: [...p.placements.values()].filter(v => v === g.id).length, oldCapacity: p.groups.find(v => v.id === g.id)?.capacity ?? null })), date: b.date }; }); }
    private async saveOperation(tx: Tx, req: AuthRequest, id: string, b: ClassGroupOperation, p: Awaited<ReturnType<ClassGroupService['operationPlan']>>) {
        if (!p.scheme.workspaceManaged) {
            await tx.groupScheme.update({ where: { id }, data: { workspaceManaged: true, version: { increment: 1 } } });
            await this.groups.record(tx, req, 'CLASS_GROUP_ADOPTED', id, { managed: true });
        }
        const changed = new Set(p.changes.map(v => v.studentId));
        for (const m of p.members.filter(m => changed.has(m.studentId)))
            await tx.groupMember.update({ where: { id: m.id }, data: { endDate: p.at } });
        const decreases = p.caps.filter(g => g.id !== 'NEW' && g.capacity < p.groups.find(v => v.id === g.id)!.capacity), increases = p.caps.filter(g => g.id !== 'NEW' && g.capacity > p.groups.find(v => v.id === g.id)!.capacity);
        if (b.date < schoolToday() && (decreases.length || increases.length))
            throw new SettingsError('Sig‘imni qayta hisoblash uchun bugungi sanani tanlang.', 409);
        for (const g of [...decreases, ...increases])
            await tx.teachingGroup.update({ where: { id: g.id }, data: { capacity: g.capacity, version: { increment: 1 } } });
        let newId: string | null = null;
        if (p.newId) {
            newId = randomUUID();
            const n = p.groups.length + 1, base = p.scheme.subject.code.toUpperCase().slice(0, 16) + '-' + p.plan.schoolClass.code.slice(0, 12) + '-' + n;
            await tx.teachingGroup.create({ data: { id: newId, schoolId: req.actor.schoolId, schemeId: id, code: base + '-' + randomBytes(2).toString('hex').toUpperCase(), name: (p.scheme.subject.name + ' · ' + p.plan.schoolClass.code + ' · ' + n + '-guruh').slice(0, 100), level: b.level ?? '', capacity: p.caps.at(-1)!.capacity, startDate: p.at, endDate: p.plan.endDate } });
            if (b.teacherId)
                await tx.groupTeacherAssignment.create({ data: { schoolId: req.actor.schoolId, groupId: newId, teacherId: b.teacherId, startDate: p.at, endDate: p.plan.endDate } });
        }
        const rows = p.changes.filter(c => c.toGroupId).map(c => { const e = p.enrollments.find(e => e.student.id === c.studentId)!, g = p.groups.find(g => g.id === c.toGroupId); return { schoolId: req.actor.schoolId, schemeId: id, groupId: c.toGroupId === 'NEW' ? newId! : c.toGroupId!, planId: p.plan.id, studentId: c.studentId, enrollmentId: e.id, startDate: p.at, endDate: minDate(e.endDate, p.plan.endDate, g?.endDate ?? p.plan.endDate) }; });
        if (rows.length)
            await tx.groupMember.createMany({ data: rows });
        await this.groups.record(tx, req, b.kind === 'ADD' ? 'CLASS_GROUP_ADDED' : b.kind === 'MOVE' ? 'CLASS_GROUP_MOVED' : 'CLASS_GROUP_REBALANCED', id, { date: b.date, method: b.method, manual: b.kind === 'MOVE', kind: b.removal ?? 'UNASSIGNED', students: p.changes.map(c => c.studentId), capacities: p.caps, newGroupId: newId });
    }
    patch(req: AuthRequest, id: string, groupId: string, b: ClassGroupPatch) {
        return this.academic.write(req, async (tx) => {
            const p = await this.state(tx, req.actor.schoolId, id, undefined, true), g = p.groups.find(v => v.id === groupId);
            if (!g)
                throw new NotFoundException();
            this.academic.version(g, b.version);
            if (!p.scheme.workspaceManaged) {
                await tx.groupScheme.update({ where: { id }, data: { workspaceManaged: true, version: { increment: 1 } } });
                await this.groups.record(tx, req, 'CLASS_GROUP_ADOPTED', id, { managed: true });
            }
            if (b.capacity !== undefined && (p.groups.reduce((n, v) => n + (v.id === groupId ? b.capacity! : v.capacity), 0) > p.plan.schoolClass.capacity || p.students.filter(v => v.groupId === groupId).length > b.capacity))
                throw new SettingsError('Sig‘im o‘quvchilar sonidan kam yoki sinf sig‘imidan ortiq.', 409);
            if (b.teacherId !== undefined) {
                const old = g.teachers.find(v => v.startDate <= p.at && v.endDate > p.at);
                if (b.teacherId !== old?.teacherId) {
                    if (b.teacherId) {
                        await teacherFor(tx, req.actor.schoolId, b.teacherId, p.scheme.subjectId, p.at, g.endDate);
                        await checkInternalTeacher(tx, req.actor.schoolId, { id, mode: 'INTERNAL_GROUP' }, b.teacherId, p.at, g.endDate, groupId);
                    }
                    if (old)
                        await tx.groupTeacherAssignment.update({ where: { id: old.id }, data: { endDate: p.at } });
                    if (b.teacherId)
                        await tx.groupTeacherAssignment.create({ data: { schoolId: req.actor.schoolId, groupId, teacherId: b.teacherId, startDate: p.at, endDate: g.endDate } });
                }
            }
            await tx.teachingGroup.update({ where: { id: groupId }, data: { ...(b.capacity !== undefined ? { capacity: b.capacity } : {}), ...(b.level !== undefined ? { level: b.level } : {}), version: { increment: 1 } } });
            await this.groups.record(tx, req, 'CLASS_GROUP_CHANGED', id, { groupId, ...b });
            return { saved: true };
        });
    }
    private async historyRows(tx: Tx, sid: string, id: string, b: ClassGroupHistory, exporting = false) {
        const scheme=await this.groups.scheme(tx,sid,id,false,true); if(scheme.mode!=='INTERNAL_GROUP')throw new NotFoundException();
        if (b.from && b.to && b.from > b.to)
            throw new SettingsError('Sana oralig‘i noto‘g‘ri.', 400);
        const pupils = b.q?.trim() ? await tx.student.findMany({ where: { schoolId: sid, OR: ['lastName', 'firstName', 'middleName', 'studentNo'].map(k => ({ [k]: { contains: b.q!.trim(), mode: 'insensitive' } })) }, select: { id: true }, take: 501 }) : null;
        if (pupils && pupils.length > 500)
            throw new SettingsError('Qidiruvni aniqlashtiring.', 409);
        const where: Prisma.ClassGroupEventWhereInput = { schoolId: sid, schemeId: id, ...(pupils ? { studentId: { in: pupils.map(v => v.id) } } : {}), ...(b.kind ? { kind: b.kind } : {}), ...(b.groupId ? { OR: [{ fromGroupId: b.groupId }, { toGroupId: b.groupId }] } : {}), ...(b.from || b.to ? { date: { ...(b.from ? { gte: dateOnly(b.from) } : {}), ...(b.to ? { lte: dateOnly(b.to) } : {}) } } : {}) };
        const total = await tx.classGroupEvent.count({ where });
        if (exporting && total > 5000)
            throw new SettingsError('Eksport 5000 yozuvdan oshmasin. Filtrni aniqlashtiring.', 409);
        const events = await tx.classGroupEvent.findMany({ where, orderBy: [{ date: 'desc' }, { sequence: 'desc' }], skip: exporting ? 0 : ((b.page ?? 1) - 1) * 25, take: exporting ? 5000 : 25, select: { id: true, date: true, studentId: true, fromGroupId: true, toGroupId: true, kind: true, manual: true, actorName: true } }), students = await tx.student.findMany({ where: { schoolId: sid, id: { in: events.map(v => v.studentId) } }, select: { id: true, studentNo: true, lastName: true, firstName: true } }), groups = await tx.teachingGroup.findMany({ where: { schoolId: sid, schemeId: id }, select: { id: true, name: true } });
        return { total, page: b.page ?? 1, items: events.map(e => ({ ...e, date: day(e.date), student: students.find(s => s.id === e.studentId), from: groups.find(g => g.id === e.fromGroupId)?.name ?? null, to: groups.find(g => g.id === e.toGroupId)?.name ?? null })) };
    }
    history(req: AuthRequest, id: string, b: ClassGroupHistory) { return this.db.$transaction(tx => this.historyRows(tx, req.actor.schoolId, id, b)); }
    private activeExports = new Set<string>();
    async exportHistory(req: AuthRequest, id: string, b: ClassGroupHistory) { if (this.activeExports.has(req.actor.id) || this.activeExports.size >= 2)
        throw new HttpException('Busy', 429); this.activeExports.add(req.actor.id);const limitKey=digest('limit:class-group-history:'+req.actor.id); try {
        const [limit]=await this.db.$queryRaw<{hits:number}[]>`INSERT INTO "RateLimit"(key,hits,"expiresAt") VALUES(${limitKey},1,NOW()+INTERVAL '15 minutes') ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN 1 ELSE "RateLimit".hits+1 END,"expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN NOW()+INTERVAL '15 minutes' ELSE "RateLimit"."expiresAt" END RETURNING hits`;
        if(limit.hits>10)throw new HttpException('Limited',429);
        return await this.academic.write(req, async (tx) => { const data = await this.historyRows(tx, req.actor.schoolId, id, b, true); await this.groups.record(tx, req, 'CLASS_GROUP_HISTORY_EXPORTED', id, { rows: data.total }); const xml = worksheet([['Sana', 'Kod', 'O‘quvchi', 'Amal', 'Oldingi guruh', 'Yangi guruh', 'Kim'], ...data.items.map(e => [e.date, e.student?.studentNo ?? '', (e.student?.lastName ?? '') + ' ' + (e.student?.firstName ?? ''), e.kind, e.from ?? '', e.to ?? '', e.actorName])], [16, 20, 30, 22, 35, 35, 25], 4 * 1024 * 1024); return await zipParts(workbookParts([{ name: 'Tarix', xml }])); });
    }
    finally {
        this.activeExports.delete(req.actor.id);
    } }
}
@Controller('class-groups')
@Director()
export class ClassGroupController {
    constructor(private readonly service: ClassGroupService) { }
    @Get('years/:id')
    meta(
    @Req()
    req: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string) { return this.service.meta(req, id); }
    @Patch('subjects/:id')
    subject(
    @Req()
    req: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ClassGroupSubjectPatch) { return this.service.subject(req, id, b); }
    @Post('bulk/preview')
    bulk(
    @Req()
    req: AuthRequest,
    @Body()
    b: ClassGroupBulk) { return this.service.bulkPreview(req, b); }
    @Post('confirm')
    confirm(
    @Req()
    req: AuthRequest,
    @Body()
    b: ClassGroupConfirm) { return this.service.confirm(req, b); }
    @Get('schemes/:id')
    board(
    @Req()
    req: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string) { return this.service.board(req, id); }
    @Post('schemes/:id/preview')
    preview(
    @Req()
    req: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ClassGroupOperation) { return this.service.preview(req, id, b); }
    @Patch('schemes/:id/groups/:groupId')
    patch(
    @Req()
    req: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Param('groupId', new ParseUUIDPipe())
    groupId: string,
    @Body()
    b: ClassGroupPatch) { return this.service.patch(req, id, groupId, b); }
    @Post('schemes/:id/history')
    history(
    @Req()
    req: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ClassGroupHistory) { return this.service.history(req, id, b); }
    @Post('schemes/:id/history/export')
    @HttpCode(200)
    async export(
    @Req()
    req: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ClassGroupHistory,
    @Res()
    res: Response) { const bytes = await this.service.exportHistory(req, id, b); res.once('finish', () => bytes.fill(0)); res.once('close', () => bytes.fill(0)); res.type(XLSX_MIME).setHeader('Content-Disposition', 'attachment; filename="guruh-azolik-tarixi.xlsx"'); res.setHeader('Cache-Control', 'private, no-store'); res.send(bytes); }
}
