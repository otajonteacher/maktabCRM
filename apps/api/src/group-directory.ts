import { Body, Controller, ForbiddenException, Get, HttpCode, HttpException, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { Database } from './database';
import { JournalService } from './journal';
import { AcademicService } from './academic';
import { GroupService } from './groups';
import { AuthRequest, Authenticated } from './security';
import { dateOnly, schoolToday } from './student-rules';
import { checkInternalTeacher, teacherFor,groupPeak } from './group-rules';
import { SettingsError } from './settings-rules';
import { DirectoryChange, DirectoryExport, DirectoryHistory, DirectoryLoad, DirectoryQuery } from './group-directory-dto';
import { workbookParts, worksheet, XLSX_MIME } from './xlsx-workbook';
import { zipParts } from './teacher-xlsx';
import {scheduleDbError} from './schedule-rules';
import { digest } from './crypto';
import {sortedGroupClasses,compareDirectoryGroups} from './group-directory-order';
type Tx = Prisma.TransactionClient;
type Person = {
    id: string;
    firstName: string;
    lastName: string;
};
type Pupil = Person & {
    studentNo: string;
    middleName: string;
    status: string;
    classId: string;
    classCode: string;
};
type Row = {
    id: string;
    schemeId: string;
    code: string;
    name: string;
    level: string;
    type: string;
    subject: {
        id: string;
        name: string;
    };
    classes: {
        id: string;
        code: string;
        grade: number;
        capacity: number;
    }[];
    teacher: Person | null;
    students: Pupil[];
    count: number;
    capacity: number;
    room: {
        id: string;
        code: string;
        name: string;
    } | null;
    roomId: string | null;
    startDate: string;
    endDate: string;
    at: string;
    active: boolean;
    version: number;
    full: boolean;
    canEdit: boolean;
    canDelete:boolean;
    cancelledAt:string|null;
};
type Snapshot = {
    access: {
        manage: boolean;
        staffId: string | null;
    };
    year: {
        id: string;
        name: string;
        status: string;
    } | null;
    rows: Row[];
    low: number;
    high: number;
    loadVersion: number;
    unassigned: number;
};
const day = (v: Date) => v.toISOString().slice(0, 10);
const name = (v: {
    firstName: string;
    lastName: string;
}) => v.lastName + ' ' + v.firstName;
const person = { id: true, firstName: true, lastName: true } as const;
const deputyWhere = () => ({ active: true, employmentStatus: 'ACTIVE', staffType: { in: ['MMIBDO', 'OIBDO'] }, startDate: { lte: dateOnly(schoolToday()) }, OR: [{ endDate: null }, { endDate: { gte: dateOnly(schoolToday()) } }] });
@Injectable()
export class GroupDirectoryService {
    private exports = new Set<string>();
    constructor(private db: Database, private journal: JournalService, private academic: AcademicService, private groups: GroupService) { }
    async access(tx: Tx, r: AuthRequest) {
        if (r.technicalAdmin) return { manage: false, staffId: null };
        if (r.actor.role === 'DIRECTOR')
            return { manage: true, staffId: null as string | null };
        if (r.actor.role === 'ASSISTANT' && await tx.staffProfile.count({ where: { schoolId: r.actor.schoolId, userId: r.actor.id, ...deputyWhere() } }))
            return { manage: true, staffId: null as string | null };
        if (r.actor.role === 'TEACHER') {
            const p = await tx.staffProfile.findFirst({ where: { schoolId: r.actor.schoolId, userId: r.actor.id, active: true, kind: 'TEACHER', employmentStatus: { not: 'LEFT' }, startDate: { lte: dateOnly(schoolToday()) }, OR: [{ endDate: null }, { endDate: { gte: dateOnly(schoolToday()) } }] }, select: { id: true } });
            if (p)
                return { manage: false, staffId: p.id };
        }
        throw new ForbiddenException();
    }
    accessInfo(r: AuthRequest) { return this.run(r, tx => this.access(tx, r)); }
    private async run<T>(r: AuthRequest, work: (tx: Tx) => Promise<T>, read = true):Promise<T> { try{return await this.journal.transaction(r, work, read)}catch(error){const known=scheduleDbError(error);if(known)throw known;throw error} }
    private async snapshot(tx: Tx, r: AuthRequest, q: DirectoryQuery, onlyId?: string): Promise<Snapshot> {
        const access = await this.access(tx, r), sid = r.actor.schoolId, today = dateOnly(schoolToday());
        const year = await tx.academicYear.findFirst({ where: { schoolId: sid, ...q.yearId ? { id: q.yearId } : { status: 'ACTIVE' } }, select: { id: true, name: true, status: true } });
        if (q.yearId && !year)
            throw new NotFoundException();
        if (!year)
            return { access, year: null, rows: [], low: 2, high: 5, loadVersion: 0, unassigned: 0 };
        const settings = await tx.school.findUniqueOrThrow({ where: { id: sid }, select: { groupLoadLow: true, groupLoadHigh: true, groupLoadVersion: true } });
        const raw = await tx.teachingGroup.findMany({
            where: { schoolId: sid, deletedAt: null, ...onlyId ? { id: onlyId } : {}, scheme: { schoolId: sid, academicYearId: year.id, deletedAt: null }, ...access.staffId ? { teachers: { some: { schoolId: sid, teacherId: access.staffId } } } : {} },
            take: 5001, orderBy: [{ code: 'asc' }, { id: 'asc' }], select: {
                cancelledAt:true, id: true, schemeId: true, code: true, name: true, level: true, capacity: true, version: true, roomId: true, room: { select: { id: true, code: true, name: true } }, active: true, startDate: true, endDate: true,
                scheme: { select: { levelManaged:true, active: true, mode: true, subject: { select: { id: true, name: true } }, plans: { where: { schoolId: sid }, select: { id: true, startDate: true, endDate: true, schoolClass: { select: { id: true, code: true, grade: true, capacity: true } } } } } },
                teachers: { where: { schoolId: sid }, select: { teacherId: true, startDate: true, endDate: true, teacher: { select: person } } }
            }
        });
        if (raw.length > 5000)
            throw new SettingsError('Bir yildagi guruhlar soni 5000 dan oshdi. Qamrovni qisqartiring.', 413);
        const mapped = raw.map(g => { const at = new Date(Math.max(g.startDate.getTime(), Math.min(today.getTime(), g.endDate.getTime() - 86400000))), teacher = g.teachers.find(t => t.startDate <= at && t.endDate > at), plans = g.scheme.plans.filter(p => p.startDate <= at && p.endDate > at), active = g.active && g.scheme.active && g.endDate > today && g.startDate < g.endDate && ['ACTIVE', 'DRAFT'].includes(year.status); return { g, at, teacher, plans, active }; }).filter(x => x.g.startDate < x.g.endDate && (!access.staffId || x.teacher?.teacherId === access.staffId));
        if (onlyId && !mapped.length)
            throw new NotFoundException();
        const ids = mapped.map(x => x.g.id);
        const members = ids.length ? await tx.groupMember.findMany({ where: { schoolId: sid, groupId: { in: ids }, startDate: { lt: new Date('2100-01-01') } }, take: 50001, select: { groupId: true, startDate: true, endDate: true, student: { select: { ...person, studentNo: true, middleName: true, status: true } }, enrollment: { select: { classId: true, schoolClass: { select: { code: true } } } } } }) : [];
        if (members.length > 50000)
            throw new SettingsError('Ro‘yxat hajmi chegaradan oshdi.', 413);
        const byGroup = new Map<string, typeof members>();
        for (const m of members) {
            const list = byGroup.get(m.groupId) ?? [];
            list.push(m);
            byGroup.set(m.groupId, list);
        }
        const rows = mapped.map(({ g, at, teacher, plans, active }) => {
            const students = (byGroup.get(g.id) ?? []).filter(m => m.startDate <= at && m.endDate > at && (active ? ['ACTIVE', 'PROBATION'].includes(m.student.status) : true)).map(m => ({ ...m.student, classId: m.enrollment.classId, classCode: m.enrollment.schoolClass.code })).sort((a, b) => name(a).localeCompare(name(b), 'uz'));
            return { capacityManaged:g.scheme.levelManaged, cancelledAt:g.cancelledAt?.toISOString()??null, id: g.id, schemeId: g.schemeId, code: g.code, name: g.name, level: g.level, type: g.scheme.mode, subject: g.scheme.subject, classes: sortedGroupClasses((plans.length?plans:g.scheme.plans).map(p => p.schoolClass)), teacher: teacher?.teacher ?? null, students, count: students.length, capacity: g.capacity, room: g.room, roomId: g.roomId, startDate: day(g.startDate), endDate: day(new Date(g.endDate.getTime() - 86400000)), at: day(at), active, version: g.version, full: g.capacity>0 && students.length >= g.capacity, canDelete:access.manage&&active&&g.teachers.length===0&&!(byGroup.get(g.id)?.length),canEdit: access.manage && active && g.startDate <= today };
        }).sort(compareDirectoryGroups);
        let unassigned = 0;
        if (access.manage) {
            const schemeIds = [...new Set(rows.filter(g => g.active).map(g => g.schemeId))];
            if (schemeIds.length) {
                const candidates = await tx.$queryRaw<{
                    id: string;
                }[]>(Prisma.sql `SELECT DISTINCT e."studentId" AS id FROM "ClassTeachingPlan" p JOIN "ClassEnrollment" e ON e."classId"=p."classId" AND e."schoolId"=p."schoolId" JOIN "Student" s ON s.id=e."studentId" AND s."schoolId"=p."schoolId" WHERE p."schoolId"=${sid} AND p."schemeId" IN (${Prisma.join(schemeIds.map(id => Prisma.sql `${id}::uuid`))}) AND p."startDate"<=${today}::date AND p."endDate">${today}::date AND e."startDate"<=${today}::date AND e."endDate">${today}::date AND s.status IN('ACTIVE','PROBATION') AND NOT EXISTS(SELECT 1 FROM "GroupMember" m WHERE m."schoolId"=p."schoolId" AND m."schemeId"=p."schemeId" AND m."studentId"=s.id AND m."startDate"<=${today}::date AND m."endDate">${today}::date) LIMIT 50001`);
                if (candidates.length > 50000)
                    throw new SettingsError('Qamrov hajmi chegaradan oshdi.', 413);
                unassigned = candidates.length;
            }
        }
        return { access, year, rows, low: settings.groupLoadLow, high: settings.groupLoadHigh, loadVersion: settings.groupLoadVersion, unassigned };
    }
    private filter(rows: Row[], q: DirectoryQuery, low = 2, high = 5) {
        const term = q.q?.trim().toLocaleLowerCase('uz');
        let filtered = rows.filter(g => (q.status === 'ALL' || g.active === (q.status !== 'ARCHIVED')) && (!q.subjectId || g.subject.id === q.subjectId) && (!q.classId || g.classes.some(c => c.id === q.classId)) && (!q.grade || g.classes.some(c => c.grade === q.grade)) && (!q.teacherId || g.teacher?.id === q.teacherId) && (!q.type || g.type === q.type) && (q.quick !== 'MISSING' || !g.teacher) && (q.quick !== 'FULL' || g.full));
        if (term)
            filtered = filtered.filter(g => (q.view === 'TEACHER' ? [g.teacher && name(g.teacher)] : q.view === 'STUDENT' ? g.students.map(s => name(s) + ' ' + s.middleName + ' ' + s.studentNo) : [g.code, g.name, g.subject.name, g.teacher && name(g.teacher), ...g.students.map(s => name(s) + ' ' + s.middleName + ' ' + s.studentNo)]).some(v => v?.toLocaleLowerCase('uz').includes(term)));
        if (q.view === 'STUDENT' && !term)
            return [];
        if (q.view === 'TEACHER' && q.load) {
            const counts = new Map<string, number>();
            for (const g of filtered)
                if (g.teacher)
                    counts.set(g.teacher.id, (counts.get(g.teacher.id) ?? 0) + 1);
            filtered = filtered.filter(g => { const count = g.teacher ? counts.get(g.teacher.id) ?? 0 : 0; return !!g.teacher && (count < low ? 'LOW' : count >= high ? 'HIGH' : 'NORMAL') === q.load; });
        }
        return filtered;
    }
    meta(r: AuthRequest) { return this.run(r, async (tx) => { const access = await this.access(tx, r), sid = r.actor.schoolId; const visible = access.staffId ? await tx.$queryRaw<{
        id: string;
    }[]> `SELECT DISTINCT g.id FROM "TeachingGroup" g JOIN "GroupTeacherAssignment" a ON a."groupId"=g.id AND a."schoolId"=g."schoolId" WHERE g."schoolId"=${sid} AND g."deletedAt" IS NULL AND a."teacherId"=${access.staffId}::uuid AND g."startDate"<g."endDate" AND a."startDate"<=GREATEST(g."startDate",LEAST((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date,g."endDate"-1)) AND a."endDate">GREATEST(g."startDate",LEAST((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date,g."endDate"-1)) LIMIT 5001` : null; if (visible && visible.length > 5000)
        throw new SettingsError('Guruhlar soni chegaradan oshdi.', 413); const own = visible ? { id: { in: visible.map(v => v.id) } } : {}; const years = await tx.academicYear.findMany({ where: { schoolId: sid, ...access.staffId ? { groupSchemes: { some: { groups: { some: own } } } } : {} }, orderBy: { startDate: 'desc' }, take: 100, select: { id: true, name: true, status: true } }); const s = await tx.school.findUniqueOrThrow({ where: { id: sid }, select: { groupLoadLow: true, groupLoadHigh: true, groupLoadVersion: true } }); const subjects = await tx.subject.findMany({ where: { schoolId: sid, ...access.staffId ? { groupSchemes: { some: { groups: { some: own } } } } : { active: true } }, take: 201, select: { id: true, name: true }, orderBy: { name: 'asc' } }); const classes = await tx.schoolClass.findMany({ where: { schoolId: sid, ...access.staffId ? { teachingPlans: { some: { scheme: { groups: { some: own } } } } } : {} }, take: 1001, select: { id: true, code: true, grade: true, academicYearId: true }, orderBy: [{ grade: 'asc' }, { label: 'asc' }] }); const teachers = await tx.staffProfile.findMany({ where: { schoolId: sid, active: true, kind: 'TEACHER', ...access.staffId ? { id: access.staffId } : {} }, take: 1001, select: { ...person, subjects: { where: { active: true, schoolId: sid }, select: { subjectId: true } } }, orderBy: { lastName: 'asc' } }); const rooms = access.manage ? await tx.room.findMany({ where: { schoolId: sid, active: true, state: 'ACTIVE' }, take: 501, select: { id: true, code: true, capacity: true } }) : []; if (subjects.length > 200 || classes.length > 1000 || teachers.length > 1000 || rooms.length > 500)
        throw new SettingsError('Katalog hajmi chegaradan oshdi.', 413); return { access, years, subjects, classes, teachers, rooms, load: { low: s.groupLoadLow, high: s.groupLoadHigh, version: s.groupLoadVersion } }; }); }
    list(r: AuthRequest, q: DirectoryQuery) {
        return this.run(r, async (tx) => {
            const snap = await this.snapshot(tx, r, q), filtered = this.filter(snap.rows, q, snap.low, snap.high), publicGroup = ({ students, ...g }: typeof snap.rows[number]) => g;
            let items: unknown[] = filtered.map(publicGroup);
            const term = q.q?.trim().toLocaleLowerCase('uz');
            if (q.view === 'TEACHER') {
                const by = new Map<string, {
                    teacher: NonNullable<typeof snap.rows[number]['teacher']>;
                    groups: ReturnType<typeof publicGroup>[];
                    students: Set<string>;
                }>();
                for (const g of filtered) {
                    if (!g.teacher)
                        continue;
                    if (term && !name(g.teacher).toLocaleLowerCase('uz').includes(term))
                        continue;
                    const v = by.get(g.teacher.id) ?? { teacher: g.teacher, groups: [], students: new Set<string>() };
                    v.groups.push(publicGroup(g));
                    g.students.forEach(s => v.students.add(s.id));
                    by.set(g.teacher.id, v);
                }
                items = [...by.values()].map(v => ({ ...v, students: v.students.size, seats: v.groups.reduce((n, g) => n + g.count, 0), load: v.groups.length < snap.low ? 'LOW' : v.groups.length >= snap.high ? 'HIGH' : 'NORMAL' })).filter(v => !q.load || q.load === v.load);
            }
            if (q.view === 'STUDENT') {
                items = [];
                if (term) {
                    const by = new Map<string, {
                        student: typeof snap.rows[number]['students'][number];
                        groups: ReturnType<typeof publicGroup>[];
                    }>();
                    for (const g of filtered)
                        for (const s of g.students) {
                            if (![name(s), s.middleName, s.studentNo].join(' ').toLocaleLowerCase('uz').includes(term))
                                continue;
                            const v = by.get(s.id) ?? { student: s, groups: [] };
                            v.groups.push(publicGroup(g));
                            by.set(s.id, v);
                        }
                    items = [...by.values()];
                }
            }
            return { year: snap.year, access: snap.access, items: items.slice((q.page - 1) * (q.limit??25), q.page * (q.limit??25)), total: items.length, page: q.page, limit:q.limit??25, stats: { active: snap.rows.filter(g => g.active).length, missing: snap.rows.filter(g => g.active && !g.teacher).length, full: snap.rows.filter(g => g.active && g.full).length, unassigned: snap.unassigned }, missing: q.view === 'TEACHER' ? snap.rows.filter(g => g.active && !g.teacher).slice(0, 25).map(publicGroup) : [], missingTotal: snap.rows.filter(g => g.active && !g.teacher).length, load: { low: snap.low, high: snap.high, version: snap.loadVersion } };
        });
    }
    detail(r: AuthRequest, id: string, q: DirectoryQuery) { return this.run(r, async (tx) => { await this.access(tx,r);const g = await tx.teachingGroup.findFirst({ where: { id, schoolId: r.actor.schoolId, deletedAt: null }, select: { scheme: { select: { academicYearId: true } } } }); if (!g)
        throw new NotFoundException(); const s = await this.snapshot(tx, r, { ...q, yearId: g.scheme.academicYearId }, id); return { ...s.rows[0], access: s.access }; }); }
    schedule(r: AuthRequest, id: string) { return this.run(r, async (tx) => { await this.access(tx,r);const g = await tx.teachingGroup.findFirst({ where: { id, schoolId: r.actor.schoolId }, select: { scheme: { select: { academicYearId: true } } } }); if (!g)
        throw new NotFoundException(); const snapshot = await this.snapshot(tx, r, { yearId: g.scheme.academicYearId } as DirectoryQuery, id); const rows = await tx.scheduleLesson.findMany({ where: { schoolId: r.actor.schoolId, groupId: id, ...snapshot.access.staffId ? { teacherId: snapshot.access.staffId } : {} }, take: 1001, orderBy: [{ startDate: 'desc' }, { id: 'asc' }], select: { id: true, startDate: true, endDate: true, termId: true, slot: { select: { weekday: true, ordinal: true, startMinute: true, endMinute: true } }, teacher: { select: person }, room: { select: { code: true } } } }); if (rows.length > 1000)
        throw new SettingsError('Jadval hajmi chegaradan oshdi.', 413); return { items: rows, group: snapshot.rows[0].name, yearId: g.scheme.academicYearId }; }); }
    board(r: AuthRequest, id: string) { return this.run(r, async (tx) => { await this.access(tx,r);const g = await tx.teachingGroup.findFirst({ where: { id, schoolId: r.actor.schoolId }, select: { schemeId: true, scheme: { select: { academicYearId: true } } } }); if (!g)
        throw new NotFoundException(); const scope = await this.snapshot(tx, r, { yearId: g.scheme.academicYearId, status: 'ALL' } as DirectoryQuery); if (!scope.rows.some(row => row.id === id))
        throw new NotFoundException(); return { groups: scope.rows.filter(row => row.schemeId === g.schemeId), access: scope.access }; }); }
    change(r: AuthRequest, b: DirectoryChange) {
        return this.run(r, async (tx) => {
            if (!(await this.access(tx, r)).manage)
                throw new ForbiddenException();
            if(b.capacity===null)throw new SettingsError('Sig‘im son bo‘lishi kerak.',400);
            if (b.archive !== true && b.teacherId === undefined && b.capacity === undefined && b.roomId === undefined)
                throw new SettingsError('O‘zgartirish tanlanmadi.', 400);
            if (b.capacity !== undefined && b.groups.length !== 1)
                throw new SettingsError('Sig‘im bitta guruh uchun o‘zgartiriladi.', 400);
            const sid = r.actor.schoolId, today = dateOnly(schoolToday());
            for (const input of [...b.groups].sort((a, b) => a.id.localeCompare(b.id))) {
                const g = await tx.teachingGroup.findFirst({ where: { id: input.id, schoolId: sid, deletedAt: null }, include: { scheme: { include: { academicYear: true } } } });
                if (!g||g.scheme.deletedAt)
                    throw new NotFoundException();
                this.academic.version(g, input.version);
                if(b.capacity!==undefined&&g.scheme.levelManaged)throw new SettingsError('Daraja guruhi sig‘imi avtomatik hisoblanadi. Daraja sahifasida o‘rinlarni taqsimlang.',409);
                if(b.archive&&g.scheme.levelManaged&&g.scheme.endDate>today)throw new SettingsError('Davri tugamagan daraja guruhini alohida arxivlab bo‘lmaydi. Xato guruh uchun bekor qilish oynasidan foydalaning; tarixli guruh davri tugagach arxivlanadi.',409);
                if (!g.active || !g.scheme.active)
                    throw new SettingsError('Arxiv guruhini tahrirlash mumkin emas.', 409);
                if (b.archive !== true)
                    this.academic.editable(g.scheme.academicYear.status);
                const at = new Date(Math.max(today.getTime(), g.startDate.getTime()));
                if(b.archive){const excluded=b.groups.map(g=>g.id);const [minimum]=await tx.$queryRaw<{blocked:boolean}[]>`SELECT public.group_deletion_leaves_one(${g.schemeId}::uuid,${sid},${g.startDate}::date,${g.endDate}::date,${excluded}::uuid[]) AS blocked`;if(minimum.blocked)throw new SettingsError('Sinf guruhidan bittasini qoldirib bo‘lmaydi. Ikkala guruh foydalanilmagan bo‘lsa, o‘chirish oynasidan foydalaning.',409);}
                if (b.archive) {
                    if (await tx.groupMember.count({ where: { schoolId: sid, groupId: g.id, startDate: { lt: g.endDate }, endDate: { gt: today } } }) || await tx.scheduleLesson.count({ where: { schoolId: sid, groupId: g.id, endDate: { gt: today } } }))
                        throw new SettingsError('Guruhda amaldagi a’zolik yoki kelgusi dars bor. Avval davrni yakunlang.', 409);
                }
                else if (at >= g.endDate)
                    throw new SettingsError('Guruh davri tugagan.', 409);
                if(b.capacity!==undefined&&await groupPeak(tx,g.id,g.scheme.workspaceManaged?at:g.startDate,g.endDate)>b.capacity)throw new SettingsError('Sig‘im saqlangan yoki kelgusi a’zolik sonidan kam bo‘lmasin.',409);
            if (b.capacity !== undefined && g.scheme.mode === 'INTERNAL_GROUP') {
                    const plans = await tx.classTeachingPlan.findMany({ where: { schoolId: sid, schemeId: g.schemeId, startDate: { lt: g.endDate }, endDate: { gt: at } }, select: { schoolClass: { select: { capacity: true } } } });
                    const total = await tx.teachingGroup.aggregate({ where: { schoolId: sid, schemeId: g.schemeId, id: { not: g.id }, active: true, deletedAt: null, endDate: { gt: at }, startDate: { lt: g.endDate } }, _sum: { capacity: true } });
                    if (!plans.length || plans.some(p => (total._sum.capacity ?? 0) + b.capacity! > p.schoolClass.capacity))
                        throw new SettingsError('Guruhlar sig‘imi sinf sig‘imidan oshmasin.', 409);
                }
                if (b.roomId) {
                    const room = await tx.room.findFirst({ where: { id: b.roomId, schoolId: sid, active: true, state: 'ACTIVE' }, select: { capacity: true } });
                    if (!room || room.capacity < (b.capacity ?? g.capacity))
                        throw new SettingsError('Xona faol bo‘lsin va sig‘imi guruhga yetsin.', 409);
                }
                if (b.capacity !== undefined && g.roomId && b.roomId === undefined) {
                    const room = await tx.room.findFirst({ where: { id: g.roomId, schoolId: sid }, select: { capacity: true } });
                    if (room && room.capacity < b.capacity)
                        throw new SettingsError('Biriktirilgan xona sig‘imi yetmaydi.', 409);
                }
                if (b.teacherId !== undefined || b.archive) {
                    const assignments = await tx.groupTeacherAssignment.findMany({ where: { schoolId: sid, groupId: g.id, endDate: { gt: at }, startDate: { lt: g.endDate } } });
                    if (!b.archive && b.teacherId) {
                        await teacherFor(tx, sid, b.teacherId, g.scheme.subjectId, at, g.endDate);
                        await checkInternalTeacher(tx, sid, g.scheme, b.teacherId, at, g.endDate, g.id);
                    }
                    for (const t of assignments)
                        await tx.groupTeacherAssignment.update({ where: { id: t.id }, data: { endDate: t.startDate > at ? t.startDate : at } });
                    if (!b.archive && b.teacherId)
                        await tx.groupTeacherAssignment.create({ data: { schoolId: sid, groupId: g.id, teacherId: b.teacherId, startDate: at, endDate: g.endDate } });
                }
                await tx.teachingGroup.update({ where: { id: g.id }, data: { ...b.capacity !== undefined ? { capacity: b.capacity } : {}, ...b.roomId !== undefined ? { roomId: b.roomId } : {}, ...b.archive ? { active: false } : {}, version: { increment: 1 } } });
                await this.groups.record(tx, r, 'GROUP_DIRECTORY_CHANGED', g.id, { capacity: b.capacity ?? g.capacity, roomId: b.roomId === undefined ? g.roomId : b.roomId, ...b.teacherId !== undefined ? { teacherId: b.teacherId } : {}, archived: !!b.archive, date: day(at) }, { capacity: g.capacity, roomId: g.roomId, active: g.active }, b.reason);
            }
            return { saved: b.groups.length };
        }, false);
    }
    history(r: AuthRequest, id: string, q: DirectoryHistory) {
        return this.run(r, async (tx) => {
            await this.access(tx,r);const g = await tx.teachingGroup.findFirst({ where: { id, schoolId: r.actor.schoolId }, select: { scheme: { select: { academicYearId: true } } } });
            if (!g)
                throw new NotFoundException();
            const s = await this.snapshot(tx, r, { yearId: g.scheme.academicYearId } as DirectoryQuery, id), row = s.rows[0], where: Prisma.ClassGroupEventWhereInput = { schoolId: r.actor.schoolId, schemeId: row.schemeId, OR: [{ fromGroupId: id }, { toGroupId: id }] };
            const events = await tx.classGroupEvent.findMany({ where, take: 5001, orderBy: [{ date: 'desc' }, { sequence: 'desc' }], select: { id: true, date: true, kind: true, studentId: true, fromGroupId: true, toGroupId: true, actorName: true } });
            if (events.length > 5000)
                throw new SettingsError('Tarixni qisqaroq qamrovda ko‘ring.', 413);
            const pupilIds = [...new Set(events.map(e => e.studentId))], pupils = await tx.student.findMany({ where: { schoolId: r.actor.schoolId, id: { in: pupilIds } }, select: { ...person, studentNo: true } }), groups = await tx.teachingGroup.findMany({ where: { schoolId: r.actor.schoolId, schemeId: row.schemeId }, select: { id: true, name: true } });
            let items = events.map(e => ({ id: e.id, date: day(e.date), kind: e.kind, student: pupils.find(p => p.id === e.studentId), from: groups.find(g => g.id === e.fromGroupId)?.name ?? null, to: groups.find(g => g.id === e.toGroupId)?.name ?? null, actorName: e.actorName }));
            if (!items.length && row.type === 'LEVEL_GROUP') {
                const memberships = await tx.groupMember.findMany({ where: { schoolId: r.actor.schoolId, groupId: id }, take: 5001, orderBy: { startDate: 'desc' }, select: { id: true, startDate: true, endDate: true, student: { select: { ...person, studentNo: true } } } });
                if (memberships.length > 5000)
                    throw new SettingsError('Tarix hajmi chegaradan oshdi.', 413);
                items = memberships.flatMap(m => [{ id: m.id, date: day(m.startDate), kind: 'ASSIGNED', student: m.student, from: null, to: row.name, actorName: 'Tizim' }, ...m.endDate <= dateOnly(schoolToday()) ? [{ id: m.id + '-end', date: day(m.endDate), kind: 'REMOVED', student: m.student, from: row.name, to: null, actorName: 'Tizim' }] : []]);
            }
            if (s.access.staffId) {
                const assignments = await tx.groupTeacherAssignment.findMany({ where: { schoolId: r.actor.schoolId, groupId: id, teacherId: s.access.staffId }, select: { startDate: true, endDate: true } });
                items = items.filter(e => assignments.some(a => day(a.startDate) <= e.date && day(a.endDate) > e.date));
            }
            const term = q.q?.trim().toLocaleLowerCase('uz');
            if (term)
                items = items.filter(e => e.student && [name(e.student), e.student.studentNo].join(' ').toLocaleLowerCase('uz').includes(term));
            return { items: items.slice((q.page - 1) * 25, q.page * 25), total: items.length };
        });
    }
    load(r: AuthRequest, b: DirectoryLoad) { return this.run(r, async (tx) => { await this.access(tx, r); if (r.actor.role !== 'DIRECTOR')
        throw new ForbiddenException(); if (b.high <= b.low)
        throw new SettingsError('Yuqori yuklama chegarasi pastki chegaradan katta bo‘lsin.', 400); const old = await tx.school.findUniqueOrThrow({ where: { id: r.actor.schoolId }, select: { groupLoadVersion: true } }); if (old.groupLoadVersion !== b.version)
        throw new SettingsError('Sozlama yangilangan. Qayta oching.', 409); await tx.school.update({ where: { id: r.actor.schoolId }, data: { groupLoadLow: b.low, groupLoadHigh: b.high, groupLoadVersion: { increment: 1 } } }); await this.groups.record(tx, r, 'GROUP_LOAD_SETTINGS_CHANGED', r.actor.schoolId, { low: b.low, high: b.high }); return { saved: true }; }, false); }
    async export(r: AuthRequest, b: DirectoryExport) {
        if (this.exports.has(r.actor.id) || this.exports.size >= 2)
            throw new HttpException('Busy', 429);
        this.exports.add(r.actor.id);
        try {
            return await this.run(r, async (tx) => {
                await this.access(tx, r);
                const key = digest('limit:group-directory-export:' + r.actor.id), [limit] = await tx.$queryRaw<{
                    hits: number;
                }[]> `INSERT INTO "RateLimit"(key,hits,"expiresAt") VALUES(${key},1,NOW()+INTERVAL '15 minutes') ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN 1 ELSE "RateLimit".hits+1 END,"expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN NOW()+INTERVAL '15 minutes' ELSE "RateLimit"."expiresAt" END RETURNING hits`;
                if (limit.hits > 10)
                    throw new HttpException('Limited', 429);
                const s = await this.snapshot(tx, r, b);
                let rows = this.filter(s.rows, b, s.low, s.high);
                if (b.groupIds) {
                    rows = s.rows.filter(g => b.groupIds!.includes(g.id));
                    if (rows.length !== b.groupIds.length)
                        throw new NotFoundException();
                }
                if (rows.length > 100 || rows.reduce((n, g) => n + g.count, 0) > 5000)
                    throw new SettingsError('Eksport uchun 100 tagacha guruh, 5000 tagacha a’zolik tanlang.', 413);
                await this.groups.record(tx, r, b.format === 'PRINT' ? 'GROUP_DIRECTORY_PRINTED' : 'GROUP_DIRECTORY_EXPORTED', r.actor.schoolId, { groupIds: rows.map(g => g.id), rows: rows.reduce((n, g) => n + g.count, 0) });
                if (b.format === 'PRINT')
                    return { groups: rows.map(g => ({ id: g.id, code: g.code, name: g.name, subject: g.subject, teacher: g.teacher, classes: g.classes, startDate: g.startDate, endDate: g.endDate, students: g.students.map(({ status, classId, ...s }) => s) })) };
                const values = [['Guruh kodi', 'Guruh', 'Fan', 'Sinf', 'O‘quvchi kodi', 'Familiya', 'Ism', 'Otasining ismi', 'O‘qituvchi', 'Xona'], ...rows.flatMap(g => g.students.map(s => [g.code, g.name, g.subject.name, s.classCode, s.studentNo, s.lastName, s.firstName, s.middleName, g.teacher ? name(g.teacher) : '', g.room?.code ?? '']))];
                const parts = workbookParts([{ name: 'Guruhlar', xml: worksheet(values, [24, 30, 24, 12, 18, 24, 24, 24, 28, 15], 8 * 1024 * 1024) }]);
                try {
                    return await zipParts(parts);
                }
                finally {
                    for (const k of Object.keys(parts))
                        delete parts[k];
                }
            }, false);
        }
        finally {
            this.exports.delete(r.actor.id);
        }
    }
}
@Controller('group-directory')
@Authenticated()
export class GroupDirectoryController {
    constructor(private service: GroupDirectoryService) { }
    @Get('access')
    access(
    @Req()
    r: AuthRequest) { return this.service.accessInfo(r); }
    @Get('meta')
    meta(
    @Req()
    r: AuthRequest) { return this.service.meta(r); }
    @Post('search')
    @HttpCode(200)
    search(
    @Req()
    r: AuthRequest, 
    @Body()
    b: DirectoryQuery) { return this.service.list(r, b); }
    @Post('change')
    @HttpCode(200)
    change(
    @Req()
    r: AuthRequest, 
    @Body()
    b: DirectoryChange) { return this.service.change(r, b); }
    @Post('load-settings')
    @HttpCode(200)
    load(
    @Req()
    r: AuthRequest, 
    @Body()
    b: DirectoryLoad) { return this.service.load(r, b); }
    @Post('export')
    @HttpCode(200)
    async export(
    @Req()
    r: AuthRequest, 
    @Body()
    b: DirectoryExport, 
    @Res()
    res: Response) { const out = await this.service.export(r, b); if (Buffer.isBuffer(out)) {
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Content-Type', XLSX_MIME);
        res.setHeader('Content-Disposition', 'attachment; filename="guruhlar.xlsx"');
        res.send(out);
    }
    else
        res.json(out); }
    @Post(':id/schedule')
    @HttpCode(200)
    schedule(
    @Req()
    r: AuthRequest, 
    @Param('id', new ParseUUIDPipe())
    id: string, 
    @Body()
    b: DirectoryHistory) { return this.service.schedule(r, id); }
    @Post(':id/board')
    @HttpCode(200)
    board(
    @Req()
    r: AuthRequest, 
    @Param('id', new ParseUUIDPipe())
    id: string, 
    @Body()
    b: DirectoryHistory) { return this.service.board(r, id); }
    @Post(':id/detail')
    @HttpCode(200)
    detail(
    @Req()
    r: AuthRequest, 
    @Param('id', new ParseUUIDPipe())
    id: string, 
    @Body()
    b: DirectoryQuery) { return this.service.detail(r, id, b); }
    @Post(':id/history')
    @HttpCode(200)
    history(
    @Req()
    r: AuthRequest, 
    @Param('id', new ParseUUIDPipe())
    id: string, 
    @Body()
    b: DirectoryHistory) { return this.service.history(r, id, b); }
}
