import { defer, finalize, switchMap } from 'rxjs';
import { Body, Controller, Get, Post, Patch, Param, ParseUUIDPipe, Req, Query, Res, UploadedFile, UseInterceptors, ForbiddenException, NotFoundException, Injectable, HttpCode, HttpException, NestInterceptor, ExecutionContext, CallHandler, OnModuleDestroy } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { Prisma } from '@prisma/client';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { AuthRequest, Authenticated } from './security';
import { Database } from './database';
import { equalSeats, seatTargets, schemePool } from './level-budget';
import { JournalService } from './journal';
import { GroupDirectoryService } from './group-directory';
import { GroupService } from './groups';
import { AcademicService } from './academic';
import { SettingsError } from './settings-rules';
import { dateOnly, nextDate, schoolToday } from './student-rules';
import { config } from './config';
import { LevelCreate, LevelAllocate, LevelConfirm, LevelEdit, LevelAddGroup, LevelSubject, LevelName } from './level-group-dto';
import { parseInWorker, zipParts, templateParts, XLSX_LIMIT } from './teacher-xlsx';
import { workbookParts, worksheet, XLSX_MIME } from './xlsx-workbook';
import { ImportUploadSlots } from './import-upload';
type Tx = Prisma.TransactionClient;
const day = (v: Date) => v.toISOString().slice(0, 10);
const min = (...v: Date[]) => new Date(Math.min(...v.map(x => x.getTime())));
const max = (...v: Date[]) => new Date(Math.max(...v.map(x => x.getTime())));
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const person = { id: true, studentNo: true, lastName: true, firstName: true, middleName: true, status: true, version: true } as const;
const key = Buffer.from(hkdfSync('sha256', config.encryptionKey, Buffer.alloc(0), 'maktabcrm:level-preview:v1', 32));
function seal(id: string, value: unknown) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(id)); const bytes = Buffer.concat([c.update(JSON.stringify(value)), c.final()]); return Buffer.concat([iv, c.getAuthTag(), bytes]).toString('base64url'); }
function open(id: string, value: string) { const b = Buffer.from(value, 'base64url'), c = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); c.setAAD(Buffer.from(id)); c.setAuthTag(b.subarray(12, 28)); return JSON.parse(Buffer.concat([c.update(b.subarray(28)), c.final()]).toString()); }
type TestRow = {
    row: number;
    studentNo: string;
    level: string;
    score: string;
};
type Instruction = {
    create?: LevelCreate;
    schemeId?: string;
    allocation?: LevelAllocate;
    rows?: TestRow[];
};
const error = (message: string) => new SettingsError(message, 409);
function checkLevels(levels: LevelName[]) { let previous = -1; const names = new Set<string>(); for (const l of levels) {
    const name = l.name.trim().normalize('NFC');
    if (!name || names.has(name.toLocaleLowerCase('uz')) || l.minimum !== previous + 1 || l.maximum < l.minimum)
        throw error('Daraja nomlari takrorlanmasin. Ball oraliqlari 0 dan 100 gacha uzluksiz, ustma-ust tushmasdan bo‘lsin.');
    names.add(name.toLocaleLowerCase('uz'));
    previous = l.maximum;
} if (previous !== 100)
    throw error('Oxirgi daraja balli 100 bilan tugasin.'); }
@Injectable()
export class LevelGroupService implements OnModuleDestroy {
    private timer: ReturnType<typeof setInterval>;
    private exporting = new Set<string>();
    constructor(private db: Database, private journal: JournalService, private directory: GroupDirectoryService, private groups: GroupService, private academic: AcademicService, private slots: ImportUploadSlots) { this.timer = setInterval(() => void this.db.levelGroupPreview.updateMany({ where: { expiresAt: { lte: new Date() }, encryptedPayload: { not: null } }, data: { encryptedPayload: null } }).catch(() => { }), 60000); this.timer.unref(); }
    onModuleDestroy() { clearInterval(this.timer); }
    reserve(r: AuthRequest) { return this.run(r, async () => { await this.slots.reserve(r, 'group'); }); }
    release(r: AuthRequest) { this.slots.release(r); }
    private run<T>(r: AuthRequest, f: (tx: Tx) => Promise<T>, read = true) { return this.journal.transaction(r, async (tx) => { if (!(await this.directory.access(tx, r)).manage)
        throw new ForbiddenException(); return f(tx); }, read); }
    private async source(tx: Tx, r: AuthRequest, id: string, date?: string, editable = false) {
        const sid = r.actor.schoolId, s = await tx.groupScheme.findFirst({ where: { id, schoolId: sid, mode: 'LEVEL_GROUP', deletedAt: null }, include: { academicYear: true, subject: { select: { id: true, code: true, name: true, active: true } }, levels: { where:{active:true}, orderBy: { ordinal: 'asc' } }, plans: { orderBy: { id: 'asc' }, include: { schoolClass: { select: { id: true, code: true, grade: true, active: true } } } }, groups: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { teachers: { orderBy: { id: 'asc' }, select: { id: true, teacherId: true, startDate: true, endDate: true, teacher: { select: { id: true, firstName: true, lastName: true } } } } } } } });
        if (!s)
            throw new NotFoundException();
        const at = date ? dateOnly(date) : max(s.startDate, min(dateOnly(schoolToday()), new Date(s.endDate.getTime() - 86400000)));
        if (editable) {
            this.academic.editable(s.academicYear.status);
            if (!s.active || !s.levelManaged || !s.subject.active || at < s.startDate || at >= s.endDate || at > max(s.startDate, dateOnly(schoolToday())))
                throw error('Faol sxema va uning davridagi bugungi yoki oldingi sanani tanlang.');
        }
        const plans = s.plans.filter(p => p.startDate <= at && p.endDate > at), classIds = plans.map(p => p.classId);
        const [enrollments, members] = await Promise.all([
            tx.classEnrollment.findMany({ where: { schoolId: sid, classId: { in: classIds }, startDate: { lte: at }, endDate: { gt: at }, student: { status: { in: ['ACTIVE', 'PROBATION'] } } }, orderBy: { id: 'asc' }, take: 5001, select: { id: true, classId: true, startDate: true, endDate: true, student: { select: person }, schoolClass: { select: { code: true } } } }),
            tx.groupMember.findMany({ where: { schoolId: sid, schemeId: id, endDate: { gt: at } }, orderBy: { id: 'asc' }, take: 10001, select: { id: true, studentId: true, groupId: true, startDate: true, endDate: true, enrollmentId: true } })
        ]);
        if (enrollments.length > 5000 || members.length > 10000)
            throw error('Sxema hajmi chegaradan oshdi. Bosqichlar oralig‘ini qisqartiring.');
        const groups = s.groups.filter(g => g.active && !g.deletedAt && !g.cancelledAt && g.startDate <= at && g.endDate > at);
        const students = enrollments.map(e => { const m = members.find(m => m.studentId === e.student.id && m.startDate <= at); const { version, ...p } = e.student; return { ...p, classId: e.classId, classCode: e.schoolClass.code, groupId: m?.groupId ?? null, levelId: groups.find(g => g.id === m?.groupId)?.levelId ?? null }; }).sort((a, b) => (a.lastName + ' ' + a.firstName).localeCompare(b.lastName + ' ' + b.firstName, 'uz'));
        return { s, at, plans, enrollments, members, groups, students };
    }
    years(r:AuthRequest){return this.run(r,async tx=>({items:await tx.academicYear.findMany({where:{schoolId:r.actor.schoolId},orderBy:{startDate:'desc'},take:100,select:{id:true,name:true,status:true,startDate:true,endDate:true,version:true}}),nextCursor:null}));}
    meta(r: AuthRequest, yearId: string) {
        return this.run(r, async (tx) => {
            const year = await this.academic.year(tx, r.actor.schoolId, yearId), sid = r.actor.schoolId, at = max(year.startDate, min(dateOnly(schoolToday()), year.endDate));
            const [subjects, classes, terms, schemes] = await Promise.all([
                tx.subject.findMany({ where: { schoolId: sid, active: true }, orderBy: { name: 'asc' }, take: 201, select: { id: true, code: true, name: true, levelGroups: true, version: true } }),
                tx.schoolClass.findMany({ where: { schoolId: sid, academicYearId: year.id, active: true }, orderBy: [{ grade: 'asc' }, { label: 'asc' }], take: 501, select: { id: true, code: true, grade: true, _count: { select: { enrollments: { where: { startDate: { lte: at }, endDate: { gt: at }, student: { status: { in: ['ACTIVE', 'PROBATION'] } } } } } } } }),
                tx.term.findMany({ where: { schoolId: sid, academicYearId: year.id }, orderBy: { order: 'asc' }, select: { id: true, name: true, startDate: true, endDate: true, status: true, order: true } }),
                tx.groupScheme.findMany({ where: { schoolId: sid, academicYearId: year.id, mode: 'LEVEL_GROUP', active: true, deletedAt: null, endDate: { gt: at } }, orderBy: { code: 'asc' }, take: 101, select: { id: true } })
            ]);
            if (subjects.length > 200 || classes.length > 500 || schemes.length > 100)
                throw error('Katalog hajmi chegaradan oshdi.');
            const cards = [];
            let assigned = 0, unassigned = 0, totalGroups = 0, recommendationCount = 0, recommendationScheme: string | null = null;
            const currentTerm = terms.find(t => t.startDate <= at && t.endDate >= at), days = currentTerm ? Math.max(0, Math.ceil((+currentTerm.endDate - +at) / 86400000)) : null;
            for (const { id } of schemes) {
                const b = await this.source(tx, r, id);
                const count = b.students.filter(p => p.groupId).length;
                if (b.s.levelManaged && days !== null && days <= 7) {
                    const desired = await this.desired(tx, r, b.s.subjectId, b.students, b.s.levels, 'GRADES', currentTerm!.startDate, b.at);
                    const n = b.students.filter(p => { const current = b.s.levels.find(l => l.id === p.levelId), next = b.s.levels.find(l => l.id === desired.get(p.id)); return !!current && !!next && next.ordinal > current.ordinal; }).length;
                    recommendationCount += n;
                    if (n && !recommendationScheme)
                        recommendationScheme = b.s.id;
                }
                assigned += count;
                unassigned += b.students.length - count;
                totalGroups += b.groups.length;
                cards.push({ id, code: b.s.code, name: b.s.name, subject: b.s.subject, gradeFrom: b.s.gradeFrom ?? Math.min(...b.s.plans.map(p => p.schoolClass.grade)), gradeTo: b.s.gradeTo ?? Math.max(...b.s.plans.map(p => p.schoolClass.grade)), classes: b.plans.length, classCodes:b.plans.map(p=>p.schoolClass.code), period: this.period(b.s), managed: b.s.levelManaged, version: b.s.version, assigned: count, total: b.students.length, groups: b.groups.length, levels: b.s.levels.map(l => ({ id: l.id, name: l.name, ordinal: l.ordinal, count: b.students.filter(p => p.levelId === l.id).length, groups: b.groups.filter(g => g.levelId === l.id).length })) });
            }
            return { year, subjects, recommendations: recommendationCount ? { count: recommendationCount, days, schemeId: recommendationScheme } : null, classes: classes.map(c => ({ ...c, pupils: c._count.enrollments })), terms, cards, stats: { schemes: cards.length, groups: totalGroups, assigned, unassigned } };
        });
    }
    private codeBase(subject:string,classes:{code:string;grade:number}[],tail=''){
        const sorted=[...new Map(classes.map(c=>[c.code,c])).values()].sort((a,b)=>a.grade-b.grade||a.code.localeCompare(b.code,'uz',{numeric:true}));
        const joined=sorted.map(c=>c.code).join('_'),grades=sorted.map(c=>c.grade),range=Math.min(...grades)+'-'+Math.max(...grades);
        const scope=(joined.length<=12?joined:range)||'DARAJA';
        return subject.toUpperCase().slice(0,Math.max(1,32-scope.length-tail.length-1))+'-'+scope+tail;
    }
    private async unusedGroupCode(tx:Tx,sid:string,base:string){
        const reserved=await tx.teachingGroup.findMany({where:{schoolId:sid,OR:[{code:base},{code:{startsWith:base+'-'}}]},select:{code:true},take:10001});
        if(reserved.length>10000)throw error('Guruh kodi chegaradan oshdi. Boshqa fan kodi bilan sxema yarating.');
        const used=new Set(reserved.map(g=>g.code));let code=base,n=2;while(used.has(code))code=base+'-'+n++;
        return code;
    }
    private async unusedSchemeCode(tx:Tx,yearId:string,base:string){
        const reserved=await tx.groupScheme.findMany({where:{academicYearId:yearId,OR:[{code:base},{code:{startsWith:base+'-'}}]},select:{code:true},take:10001});
        if(reserved.length>10000)throw error('Sxema kodi chegaradan oshdi.');
        const used=new Set(reserved.map(s=>s.code));let code=base,n=2;while(used.has(code))code=base+'-'+n++;
        return code;
    }
    private period(s: {
        startDate: Date;
        endDate: Date;
        academicYear: {
            startDate: Date;
            endDate: Date;
        };
    }) { return +s.startDate === +s.academicYear.startDate && +s.endDate === +nextDate(s.academicYear.endDate) ? 'Butun yil' : day(s.startDate) + ' — ' + day(new Date(+s.endDate - 86400000)); }
    subject(r: AuthRequest, id: string, b: LevelSubject) { return this.run(r, async (tx) => { const s = await tx.subject.findFirst({ where: { id, schoolId: r.actor.schoolId, active: true } }); if (!s)
        throw new NotFoundException(); this.academic.version(s, b.version); if (!b.levelGroups && await tx.groupScheme.count({ where: { schoolId: r.actor.schoolId, subjectId: id, mode: 'LEVEL_GROUP', active: true, deletedAt: null, endDate: { gt: dateOnly(schoolToday()) }, groups: { some: { active: true, deletedAt: null } } } }))
        throw error('Fanning faol daraja guruhlari bor. Avval sxemalarni yakunlang.'); await tx.subject.update({ where: { id }, data: { levelGroups: b.levelGroups, version: { increment: 1 } } }); await this.groups.record(tx, r, 'GROUP_DIRECTORY_CHANGED', id, { levelGroups: b.levelGroups }); return { saved: true, version:s.version+1 }; }, false); }
    board(r: AuthRequest, id: string) { return this.run(r, async (tx) => { const b = await this.source(tx, r, id), teachers = await tx.staffProfile.findMany({ where: { schoolId: r.actor.schoolId, active: true, kind: 'TEACHER', subjects: { some: { subjectId: b.s.subjectId, active: true } }, startDate: { lte: b.at }, OR: [{ endDate: null }, { endDate: { gte: new Date(+b.s.endDate - 86400000) } }] }, orderBy: { lastName: 'asc' }, take: 501, select: { id: true, lastName: true, firstName: true } }); return { id, name: b.s.name, code: b.s.code, year: b.s.academicYear.name, subject: b.s.subject, version: b.s.version, gradeFrom: b.s.gradeFrom, gradeTo: b.s.gradeTo, capacity: b.s.levelCapacity, managed: b.s.levelManaged, readonly: !b.s.active || !b.s.levelManaged || !['ACTIVE', 'DRAFT'].includes(b.s.academicYear.status) || b.s.endDate <= dateOnly(schoolToday()), date: day(b.at), period: this.period(b.s), classes: b.plans.map(p => p.schoolClass).sort((a, b) => a.grade - b.grade || a.code.localeCompare(b.code, 'uz', { numeric: true })), budgetManaged:b.s.levelBudgetManaged, pool:b.students.length, levels: b.s.levels.map(({ id, ordinal, name, minimum, maximum, version, seats }) => ({ id, ordinal, name, minimum, maximum, version, seats })), groups: b.groups.map(g => ({ id: g.id, code: g.code, name: g.name, levelId: g.levelId, capacity: g.capacity, roomId: g.roomId, version: g.version, teacher: g.teachers.find(t => t.startDate <= b.at && t.endDate > b.at)?.teacher ?? null })), students: b.students, teachers }; }); }
    private async createPlan(tx: Tx, r: AuthRequest, b: LevelCreate) {
        checkLevels(b.levels);
        if(!Array.isArray(b.classIds)||!b.classIds.length||b.classIds.length>100||new Set(b.classIds).size!==b.classIds.length)throw error('Kamida bitta sinfni alohida tanlang.');
        if (b.gradeFrom > b.gradeTo)
            throw error('Boshlang‘ich bosqich oxirgi bosqichdan katta bo‘lmasin.');
        const sid = r.actor.schoolId, year = await this.academic.year(tx, sid, b.yearId);
        this.academic.editable(year.status);
        if (year.status !== 'ACTIVE')
            throw error('Daraja sxemasi faol o‘quv yilida yaratiladi.');
        const subject = await tx.subject.findFirst({ where: { id: b.subjectId, schoolId: sid, active: true, levelGroups: true } });
        if (!subject)
            throw error('Daraja bo‘yicha bo‘linadigan faol fanni tanlang.');
        let start = year.startDate, end = nextDate(year.endDate);
        if (b.termId) {
            const t = await tx.term.findFirst({ where: { id: b.termId, schoolId: sid, academicYearId: year.id, status: { in: ['PLANNED', 'OPEN'] } } });
            if (!t)
                throw error('Faol yoki rejalashtirilgan chorakni tanlang.');
            start = t.startDate;
            end = nextDate(t.endDate);
        }
        const at = max(start, dateOnly(schoolToday()));
        if (at >= end)
            throw error('Davr tugagan.');
        const classes = await tx.schoolClass.findMany({ where: { schoolId: sid, academicYearId: year.id, active: true, id:{in:b.classIds}, grade: { gte: b.gradeFrom, lte: b.gradeTo } }, orderBy: [{ grade: 'asc' }, { label: 'asc' }], take: 101, select: { id: true, code: true, grade: true, version: true } });
        if (classes.length !== b.classIds.length)
            throw error('Tanlangan sinflar shu maktab, faol yil va bosqich oralig‘iga tegishli bo‘lsin.');
        const reservations = await tx.classTeachingPlan.findMany({ where: { schoolId: sid, classId: { in: classes.map(c => c.id) }, subjectId: subject.id, startDate: { lt: end }, endDate: { gt: start }, NOT: { startDate: { equals: tx.classTeachingPlan.fields.endDate } } }, orderBy: { id: 'asc' } });
        if (reservations.some(p => p.endDate > at))
            throw error('Tanlangan sinf va fanda shu davrga boshqa o‘qitish tartibi mavjud. Avval mavjud rejani yakunlang.');
        if (reservations.length)
            start = at;
        const enrollments = await tx.classEnrollment.findMany({ where: { schoolId: sid, classId: { in: classes.map(c => c.id) }, startDate: { lte: at }, endDate: { gt: at }, student: { status: { in: ['ACTIVE', 'PROBATION'] } } }, take: 5001, orderBy: { id: 'asc' }, select: { id: true, classId: true, startDate: true, endDate: true, student: { select: person } } });
        if (enrollments.length > 5000)
            throw error('5000 tagacha o‘quvchi tanlang.');
        const desired = await this.desired(tx, r, subject.id, enrollments.map(e => e.student), b.levels.map((l, i) => ({ ...l, id: String(i), ordinal: i + 1 })), b.method, year.startDate, at);
        const counts = b.levels.map((_, i) => [...desired.values()].filter(x => x === String(i)).length);
        const automatic=['GRADES','PREVIOUS'].includes(b.method), defaults=equalSeats(enrollments.length,b.levels.length);
        const quotas=b.levels.map((l,i)=>automatic?counts[i]:l.seats??Math.min(defaults[i],b.capacity));
        if(quotas.some((n,i)=>!Number.isInteger(n)||n<counts[i]||n<0)||quotas.reduce((a,n)=>a+n,0)>enrollments.length)throw error('Darajalarga ajratilgan o‘rinlar yig‘indisi tanlangan sinflardagi o‘quvchilar sonidan oshmasin.');
        const groupCounts=quotas.map(n=>Math.max(1,Math.ceil(n/b.capacity))), capacities=quotas.map((n,i)=>equalSeats(n,groupCounts[i]));
        if(groupCounts.reduce((a,n)=>a+n,0)>200)throw error('Sxemada 200 tagacha guruh bo‘lsin.');
        return {year,subject,classes,start,end,at,enrollments,desired,counts,quotas,capacities,groupCounts,fingerprint:hash({year,subject,classes,start,end,at,enrollments,reservations,desired:[...desired],quotas,capacities})};
    }
    private async desired(tx: Tx, r: AuthRequest, subjectId: string, students: {
        id: string;
        studentNo: string;
    }[], levels: {
        id: string;
        ordinal: number;
        name: string;
        minimum: number;
        maximum: number;
    }[], method: string, yearStart: Date, at: Date, rows?: TestRow[]) {
        const result = new Map<string, string>();
        if (method === 'GRADES') {
            const marks = await tx.journalMark.findMany({ where: { schoolId: r.actor.schoolId, studentId: { in: students.map(s => s.id) }, status: 'SCORED', score: { not: null } }, take: 100001, select: { studentId: true, score: true, lessonId: true } });
            if (marks.length > 100000)
                throw error('Baho yozuvlari chegaradan oshdi.');
            const lessons = await tx.journalLesson.findMany({ where: { schoolId: r.actor.schoolId, subjectId, date: { gte: yearStart, lte: at }, cancelled: false }, select: { id: true }, take: 20001 });
            if (lessons.length > 20000)
                throw error('Dars yozuvlari chegaradan oshdi.');
            const ids = new Set(lessons.map(l => l.id));
            const sums = new Map<string, {
                sum: number;
                n: number;
            }>();
            for (const m of marks)
                if (ids.has(m.lessonId) && m.score !== null) {
                    const a = sums.get(m.studentId) ?? { sum: 0, n: 0 };
                    a.sum += m.score;
                    a.n++;
                    sums.set(m.studentId, a);
                }
            for (const [id, v] of sums) {
                const score = Math.round(v.sum / v.n), l = levels.find(l => score >= l.minimum && score <= l.maximum);
                if (l)
                    result.set(id, l.id);
            }
        }
        else if (method === 'PREVIOUS') {
            const previousYear=await tx.academicYear.findFirst({where:{schoolId:r.actor.schoolId,endDate:{lt:yearStart}},orderBy:{endDate:'desc'},select:{id:true}});if(!previousYear)return result;
            const old = await tx.groupMember.findMany({ where: { schoolId: r.actor.schoolId, studentId: { in: students.map(s => s.id) }, startDate: { lt: yearStart }, NOT: { startDate: { equals: tx.groupMember.fields.endDate } }, group: { scheme: { subjectId, mode: 'LEVEL_GROUP', academicYearId:previousYear.id } } }, orderBy: [{ endDate: 'desc' }, { id: 'asc' }], take: 20001, select: { studentId: true, group: { select: { level: true, groupLevel: { select: { ordinal: true, name: true } } } } } });
            if (old.length > 20000)
                throw error('Oldingi yil yozuvlari chegaradan oshdi.');
            const seen = new Set<string>();
            for (const m of old) {
                if (seen.has(m.studentId))
                    continue;
                seen.add(m.studentId);
                const l = levels.find(l => l.name.toLocaleLowerCase('uz') === (m.group.groupLevel?.name ?? m.group.level).toLocaleLowerCase('uz')) ?? levels.find(l => l.ordinal === m.group.groupLevel?.ordinal);
                if (l)
                    result.set(m.studentId, l.id);
            }
        }
        else if (method === 'TEST' && rows) {
            for (const row of rows) {
                const s = students.find(s => s.studentNo.toLocaleUpperCase('uz') === row.studentNo.toLocaleUpperCase('uz'));
                if (!s)
                    continue;
                const l = this.rowLevel(row, levels);
                if (l)
                    result.set(s.id, l.id);
            }
        }
        return result;
    }
    private rowLevel(row: TestRow, levels: {
        id: string;
        ordinal: number;
        name: string;
        minimum: number;
        maximum: number;
    }[]) { const byName = row.level ? levels.find(l => l.name.toLocaleLowerCase('uz') === row.level.toLocaleLowerCase('uz') || String(l.ordinal) === row.level) : null; const score = row.score !== '' && /^\d{1,3}(?:[.,]\d{1,2})?$/.test(row.score) ? Number(row.score.replace(',', '.')) : NaN; const byScore = Number.isFinite(score) && score >= 0 && score <= 100 ? levels.find(l => Math.round(score) >= l.minimum && Math.round(score) <= l.maximum) : null; if (row.level && !byName || row.score !== '' && !byScore || byName && byScore && byName.id !== byScore.id)
        return null; return byName ?? byScore; }
    private async allocationPlan(tx: Tx, r: AuthRequest, id: string, b: LevelAllocate, rows?: TestRow[]) {
        const state=await this.source(tx,r,id,b.date,true),{s,at,students}=state;
        if(b.method==='MANUAL'||b.method==='TEST'&&!rows)throw error('Taqsimlash usulini yoki tekshirilgan test faylini tanlang.');
        if(b.quotas&&b.method!=='BUDGET')throw error('O‘rinlarni alohida taqsimlash oynasidan foydalaning.');
        const desired=await this.desired(tx,r,s.subjectId,students,s.levels,b.method,s.academicYear.startDate,at,rows);
        const wanted=new Map(students.map(p=>[p.id,p.levelId]));
        for(const [id,level]of desired)wanted.set(id,level);
        if(b.method==='MOVE'){
            if(!b.studentId||!wanted.has(b.studentId))throw error('O‘quvchi tanlangan sinflarga tegishli emas.');
            const g=b.groupId?state.groups.find(g=>g.id===b.groupId):null;
            if(b.groupId&&!g||g&&b.levelId&&g.levelId!==b.levelId)throw error('Maqsad guruh yoki daraja mos emas.');
            const level=g?.levelId??b.levelId??null;
            if(level&&!s.levels.some(l=>l.id===level))throw error('Daraja topilmadi.');
            wanted.set(b.studentId,level);
        }
        const pool=await schemePool(tx,r.actor.schoolId,id);
        const count=(l:string)=>[...wanted.values()].filter(v=>v===l).length;
        const currentCounts=new Map(s.levels.map(l=>[l.id,students.filter(p=>p.levelId===l.id).length]));
        const oldQuotas=s.levels.map(l=>({id:l.id,minimum:currentCounts.get(l.id)!,maximum:s.levelBudgetManaged?l.seats:state.groups.filter(g=>g.levelId===l.id).reduce((n,g)=>n+g.capacity,0)}));
        let quotas=seatTargets(Math.min(pool,oldQuotas.reduce((n,l)=>n+l.maximum,0)),oldQuotas);
        if(['TEST','GRADES','PREVIOUS'].includes(b.method))quotas=new Map(s.levels.map(l=>[l.id,count(l.id)]));
        if(b.method==='BUDGET'){
            if(!b.quotas||b.quotas.length!==s.levels.length||new Set(b.quotas.map(v=>v.levelId)).size!==s.levels.length||b.quotas.some(v=>!s.levels.some(l=>l.id===v.levelId)))throw error('Har bir faol daraja uchun o‘rin sonini kiriting.');
            quotas=new Map(b.quotas.map(v=>[v.levelId,v.seats]));
        }
        if([...quotas.values()].reduce((a,n)=>a+n,0)>pool)throw error('Darajalar o‘rinlari tanlangan sinflardagi o‘quvchilar sonidan oshdi.');
        for(const l of s.levels)if((quotas.get(l.id)??0)<count(l.id))throw error('Darajada bo‘sh o‘rin yetmaydi. Avval “O‘rinlarni taqsimlash”dan daraja uchun o‘rin ajrating.');
        if(b.method==='ADD_GROUP'&&!s.levels.some(l=>l.id===b.levelId))throw error('Daraja topilmadi.');
        const newGroups:{id:string;levelId:string;capacity:number;name:string;code:string}[]=[],capacities:{id:string;name:string;before:number;capacity:number}[]=[],placements=new Map<string,string|null>(students.map(p=>[p.id,null]));
        for(const l of s.levels){
            const gs=state.groups.filter(g=>g.levelId===l.id).map(g=>({id:g.id,code:g.code,name:g.name,capacity:g.capacity}));
            const quota=quotas.get(l.id)??0;
            let n=gs.length;
            if(b.method==='ADD_GROUP'&&l.id===b.levelId){n++;if(quota<n)throw error('Ichki guruhlar uchun o‘rin yetmaydi. Avval darajaga ko‘proq o‘rin ajrating.');}
            if(['TEST','GRADES','PREVIOUS','BUDGET'].includes(b.method))n=Math.max(n,Math.ceil(quota/s.levelCapacity));
            n=Math.max(1,n);
            for(let i=gs.length;i<n;i++){
                const number=s.groups.filter(g=>g.levelId===l.id).length+(i-gs.length)+1;
                const g={id:'NEW-'+l.ordinal+'-'+i,levelId:l.id,capacity:0,name:l.name+' · '+number+'-guruh',code:this.codeBase(s.subject.code,state.plans.map(p=>p.schoolClass),'-D'+l.ordinal+'-G'+number)};
                newGroups.push(g);
            }
            const all=[...gs,...newGroups.filter(g=>g.levelId===l.id)];
            const balanced=equalSeats(quota,all.length);
            // Manual moves preserve capacity and everyone else's position. Other
            // operations keep as many existing memberships as balanced seats allow.
            const preserve=s.levelBudgetManaged&&(b.method==='MOVE'||b.method==='ADD_GROUP'&&l.id!==b.levelId||b.method==='BUDGET'&&quota===l.seats);
            const caps=all.map((g,i)=>preserve?g.capacity:balanced[i]);
            all.forEach((g,i)=>capacities.push({id:g.id,name:g.name,before:state.groups.find(x=>x.id===g.id)?.capacity??0,capacity:caps[i]}));
            const pupils=students.filter(p=>wanted.get(p.id)===l.id),taken=new Map(all.map(g=>[g.id,0]));
            const forced=b.method==='MOVE'&&b.groupId?pupils.find(p=>p.id===b.studentId):null;
            if(forced){const index=all.findIndex(g=>g.id===b.groupId);if(index<0||caps[index]<1)throw error('Maqsad guruh to‘lgan.');placements.set(forced.id,b.groupId!);taken.set(b.groupId!,1);}
            for(const p of pupils){if(placements.get(p.id))continue;const index=all.findIndex(g=>g.id===p.groupId);if(index>=0&&taken.get(all[index].id)!<caps[index]){placements.set(p.id,all[index].id);taken.set(all[index].id,taken.get(all[index].id)!+1);}}
            for(const p of pupils){if(placements.get(p.id))continue;const choices=all.map((g,i)=>({g,cap:caps[i]})).filter(v=>taken.get(v.g.id)!<v.cap).sort((a,b)=>taken.get(a.g.id)!-taken.get(b.g.id)!);const g=choices[0]?.g;if(!g)throw error('Maqsad guruh to‘lgan.');placements.set(p.id,g.id);taken.set(g.id,taken.get(g.id)!+1);}
        }
        if(state.groups.length+newGroups.length>200)throw error('Sxemada 200 tagacha guruh bo‘lsin.');
        if(b.method==='MOVE'&&b.groupId){const g=state.groups.find(g=>g.id===b.groupId)!;const before=students.filter(p=>p.groupId===g.id&&p.id!==b.studentId).length;if(before>=g.capacity)throw error('Maqsad guruh to‘lgan.');}
        const changes=students.filter(p=>p.groupId!==placements.get(p.id)).map(p=>({studentId:p.id,studentNo:p.studentNo,name:p.lastName+' '+p.firstName,fromGroupId:p.groupId,toGroupId:placements.get(p.id)??null}));
        if(b.method==='MOVE'&&changes.some(c=>c.studentId!==b.studentId))throw error('Guruh sig‘imi yetmaydi. Avval o‘rinlarni qayta taqsimlang.');
        if(state.members.some(m=>changes.some(c=>c.studentId===m.studentId)&&m.startDate>at))throw error('O‘quvchida kelgusi biriktirish bor. Avval uni yakunlang.');
        const capacityChanges=capacities.filter(c=>c.before!==c.capacity||c.id.startsWith('NEW-'));
        if(capacityChanges.length&&+at!==+max(s.startDate,dateOnly(schoolToday())))throw error('O‘rinlarni o‘zgartirish uchun bugungi sanani tanlang. Oldingi sig‘im tarixi saqlanadi.');
        const rooms=await tx.teachingGroup.findMany({where:{schoolId:r.actor.schoolId,id:{in:capacityChanges.map(c=>c.id).filter(id=>!id.startsWith('NEW-'))},roomId:{not:null}},select:{id:true,room:{select:{capacity:true}}}});
        if(rooms.some(g=>(g.room?.capacity??0)<capacities.find(c=>c.id===g.id)!.capacity))throw error('Yangi sig‘im uchun xona yetmaydi. Avval kattaroq xona tanlang.');
        for(const g of newGroups)g.capacity=capacities.find(c=>c.id===g.id)!.capacity;
        return {...state,desired,placements,newGroups,changes,quotas,pool,capacities,capacityChanges,fingerprint:hash({s,at,enrollments:state.enrollments,members:state.members,placements:[...placements],newGroups,quotas:[...quotas],pool,capacities,rooms})};
    }
    private async savePreview(tx: Tx, r: AuthRequest, instruction: Instruction, fingerprint: string) {
        await tx.levelGroupPreview.updateMany({ where: { schoolId: r.actor.schoolId, expiresAt: { lte: new Date() }, encryptedPayload: { not: null } }, data: { encryptedPayload: null } });
        const pending = await tx.levelGroupPreview.count({ where: { actorId: r.actor.id, schoolId: r.actor.schoolId, expiresAt: { gt: new Date() }, completedAt: null } });
        if (pending >= 10)
            throw new HttpException('Avvalgi tekshiruv muddati tugashini kuting.', 429);
        const id = randomUUID();
        await tx.levelGroupPreview.create({ data: { id, schoolId: r.actor.schoolId, actorId: r.actor.id, sessionId: r.sessionId, encryptedPayload: seal(id, { instruction, fingerprint }), expiresAt: new Date(Date.now() + 15 * 60000) } });
        return id;
    }
    createPreview(r: AuthRequest, b: LevelCreate) { return this.run(r, async (tx) => { const p = await this.createPlan(tx, r, b), previewId = await this.savePreview(tx, r, { create: b }, p.fingerprint); return { previewId, classes: p.classes.map(c => c.code), total: p.enrollments.length, assigned: [...p.desired].length, groups: p.groupCounts.reduce((a, n) => a + n, 0), levels: b.levels.map((l, i) => ({ name: l.name, count: p.counts[i], groups: p.groupCounts[i], seats:p.quotas[i], capacities:p.capacities[i] })), adjusted: +p.start !== +p.year.startDate }; }, false); }
    allocationPreview(r: AuthRequest, id: string, b: LevelAllocate) { return this.run(r, async (tx) => { const p = await this.allocationPlan(tx, r, id, b), previewId = await this.savePreview(tx, r, { schemeId: id, allocation: b }, p.fingerprint); return this.summary(p, previewId); }, false); }
    private summary(p:Awaited<ReturnType<LevelGroupService['allocationPlan']>>,previewId:string){return {previewId,total:p.students.length,pool:p.pool,capacityChanges:p.capacityChanges,changes:p.changes,newGroups:p.newGroups,levels:p.s.levels.map(l=>({id:l.id,name:l.name,seats:p.quotas.get(l.id),count:[...p.placements.values()].filter(g=>p.groups.find(v=>v.id===g)?.levelId===l.id||p.newGroups.find(v=>v.id===g)?.levelId===l.id).length}))};}
    async importPreview(r: AuthRequest, id: string, file: {
        originalname: string;
        size: number;
        buffer: Buffer;
    } | undefined, date: string) {
        await this.run(r, tx => this.source(tx, r, id, date, true));
        try {
            if (!file?.buffer || file.size > XLSX_LIMIT || file.buffer.length !== file.size || !/^([^\x00-\x1f/\\]{1,190})\.xlsx$/i.test(file.originalname))
                throw error('5 MB gacha bo‘lgan XLSX faylni tanlang.');
            let raw: string[][];
            try {
                raw = await parseInWorker(file.buffer, 'level-results');
            }
            catch {
                throw error('XLSX tuzilishi yoki shabloni noto‘g‘ri. Formula, makros va tashqi bog‘lanishlar qabul qilinmaydi.');
            }
            if (!raw.length || raw.length > 5000)
                throw error('Faylda 1–5000 qator bo‘lsin.');
            const rows = raw.map((v, i) => ({ row: i + 2, studentNo: v[0].trim().normalize('NFC'), level: v[1].trim().normalize('NFC'), score: v[2].trim() }));
            return this.run(r, async (tx) => {
                const b = await this.source(tx, r, id, date, true), seen = new Set<string>(), valid: TestRow[] = [];
                const checks = rows.map(row => { const key = row.studentNo.toLocaleUpperCase('uz'), student = b.students.find(s => s.studentNo.toLocaleUpperCase('uz') === key), l = this.rowLevel(row, b.s.levels); let message = '', state = 'NEW'; if (seen.has(key))
                    message = 'Faylda o‘quvchi kodi takrorlangan.';
                else if (!student)
                    message = 'O‘quvchi topilmadi yoki sxema bosqichlariga kirmaydi.';
                else if (!l)
                    message = 'Daraja yoki ball noto‘g‘ri, yoxud bir-biriga mos emas.';
                else if (student.levelId === l.id) {
                    state = 'EXISTS';
                    message = 'Shu darajada mavjud, o‘tkaziladi.';
                }
                else {
                    valid.push(row);
                    message = 'Yangi taqsimlash';
                } seen.add(key); if (message && !l || !student || state === 'NEW' && !valid.includes(row))
                    state = 'ERROR'; return { ...row, name: student ? student.lastName + ' ' + student.firstName : '—', classCode: student?.classCode ?? '—', target: l?.name ?? '—', state, message }; });
                const allocation = { method: 'TEST' as const, date };
                const p = await this.allocationPlan(tx, r, id, allocation, valid), previewId = await this.savePreview(tx, r, { schemeId: id, allocation, rows: valid }, p.fingerprint);
                return { ...this.summary(p, previewId), rows: checks, accepted: valid.length, existing: checks.filter(x => x.state === 'EXISTS').length, errors: checks.filter(x => x.state === 'ERROR').length };
            }, false);
        }
        finally {
            if (file?.buffer)
                file.buffer.fill(0);
        }
    }
    confirm(r: AuthRequest, b: LevelConfirm) {
        return this.run(r, async (tx) => {
            const job = await tx.levelGroupPreview.findFirst({ where: { id: b.previewId, schoolId: r.actor.schoolId, actorId: r.actor.id, sessionId: r.sessionId } });
            if (!job)
                throw new NotFoundException();
            if (job.completedAt)
                return { saved: true, id: job.resultId, replayed: true };
            if (job.expiresAt <= new Date() || !job.encryptedPayload)
                throw new SettingsError('Tekshiruv muddati tugagan. Natijani yangidan tekshiring.', 410);
            const { instruction: i, fingerprint } = open(job.id, job.encryptedPayload) as {
                instruction: Instruction;
                fingerprint: string;
            };
            let resultId: string;
            if (i.create) {
                const b = i.create, p = await this.createPlan(tx, r, b);
                if (p.fingerprint !== fingerprint)
                    throw error('Ma’lumotlar o‘zgargan. Natijani qayta tekshiring.');
                const code=await this.unusedSchemeCode(tx,b.yearId,this.codeBase(p.subject.code,p.classes));
                const s = await tx.groupScheme.create({ data: { schoolId: r.actor.schoolId, academicYearId: b.yearId, subjectId: b.subjectId, mode: 'LEVEL_GROUP', workspaceManaged: true, levelManaged: true, levelBudgetManaged:true, levelClassIds:p.classes.map(c=>c.id).sort(), levelPool:p.enrollments.length, gradeFrom: b.gradeFrom, gradeTo: b.gradeTo, levelCapacity: b.capacity, code, name: (p.subject.name + ' · ' + b.gradeFrom + '–' + b.gradeTo + ' · daraja guruhlari').slice(0, 100), startDate: p.start, endDate: p.end } });
                resultId = s.id;
                const plans = await Promise.all(p.classes.map(c => tx.classTeachingPlan.create({ data: { schoolId: r.actor.schoolId, schemeId: s.id, classId: c.id, subjectId: b.subjectId, mode: 'LEVEL_GROUP', startDate: p.start, endDate: p.end } })));
                const groupIds = new Map<string, string[]>();
                for (let index = 0; index < b.levels.length; index++) {
                    const l = b.levels[index], level = await tx.groupLevel.create({ data: { schoolId: r.actor.schoolId, schemeId: s.id, seats:p.quotas[index], ordinal: index + 1, code: p.subject.code.toUpperCase().slice(0, 24) + '-D' + (index + 1), name: l.name.trim(), minimum: l.minimum, maximum: l.maximum } }), ids: string[] = [];
                    for (let n = 1; n <= p.groupCounts[index]; n++) {
                        const g = await tx.teachingGroup.create({ data: { schoolId: r.actor.schoolId, schemeId: s.id, levelId: level.id, level: level.name, code: await this.unusedGroupCode(tx,r.actor.schoolId,this.codeBase(p.subject.code,p.classes,'-D'+(index+1)+'-G'+n)), name: level.name + ' · ' + n + '-guruh', capacity: p.capacities[index][n-1], startDate: p.start, endDate: p.end } });
                        ids.push(g.id);
                    }
                    groupIds.set(String(index), ids);
                }
                const used = new Map<string, number>();
                const members = [...p.desired].map(([studentId, l]) => { const ids = groupIds.get(l)!, n = used.get(l) ?? 0; used.set(l, n + 1); let position=0,offset=n;while(offset>=p.capacities[Number(l)][position]){offset-=p.capacities[Number(l)][position];position++;} const e = p.enrollments.find(e => e.student.id === studentId)!; return { schoolId: r.actor.schoolId, schemeId: s.id, groupId: ids[position], studentId, enrollmentId: e.id, planId: plans.find(v => v.classId === e.classId)!.id, startDate: p.at, endDate: min(e.endDate, p.end) }; });
                if (members.length)
                    await tx.groupMember.createMany({ data: members });
                await this.groups.record(tx, r, 'GROUP_DIRECTORY_CHANGED', s.id, { levelCreated: true, groups: [...groupIds.values()].flat(), method: b.method, students: members.length, manual: false });
            }
            else if (i.schemeId && i.allocation) {
                const p = await this.allocationPlan(tx, r, i.schemeId, i.allocation, i.rows);
                if (p.fingerprint !== fingerprint)
                    throw error('Guruh yoki o‘quvchilar o‘zgargan. Natijani qayta tekshiring.');
                resultId = p.s.id;
                for (const m of p.members.filter(m => m.startDate <= p.at && p.changes.some(c => c.studentId === m.studentId)))
                    await tx.groupMember.update({ where: { id: m.id }, data: { endDate: p.at } });
                await tx.groupScheme.update({where:{id:p.s.id},data:{levelBudgetManaged:true,levelClassIds:p.s.levelClassIds.length?p.s.levelClassIds:[...new Set(p.s.plans.map(p=>p.classId))].sort(),levelPool:p.pool,version:{increment:1}}});
                for(const l of p.s.levels)if(l.seats!==p.quotas.get(l.id))await tx.groupLevel.update({where:{id:l.id},data:{seats:p.quotas.get(l.id),version:{increment:1}}});
                for(const c of p.capacityChanges.filter(c=>!c.id.startsWith('NEW-')).sort((a,b)=>(a.capacity-a.before)-(b.capacity-b.before)))await tx.teachingGroup.update({where:{id:c.id},data:{capacity:c.capacity,version:{increment:1}}});
                const newIds = new Map<string, string>();
                for (const g of p.newGroups) {
                    const created = await tx.teachingGroup.create({ data: { schoolId: r.actor.schoolId, schemeId: p.s.id, levelId: g.levelId, level: p.s.levels.find(l => l.id === g.levelId)!.name, code: await this.unusedGroupCode(tx,r.actor.schoolId,g.code), name: g.name, capacity: g.capacity, startDate: p.at, endDate: p.s.endDate } });
                    newIds.set(g.id, created.id);
                }
                const members = p.changes.filter(c => c.toGroupId).map(c => { const e = p.enrollments.find(e => e.student.id === c.studentId)!, plan = p.plans.find(v => v.classId === e.classId)!, g = p.groups.find(g => g.id === c.toGroupId); return { schoolId: r.actor.schoolId, schemeId: p.s.id, groupId: newIds.get(c.toGroupId!) ?? c.toGroupId!, studentId: c.studentId, enrollmentId: e.id, planId: plan.id, startDate: p.at, endDate: min(e.endDate, plan.endDate, g?.endDate ?? p.s.endDate) }; });
                if (members.length)
                    await tx.groupMember.createMany({ data: members });
                await this.groups.record(tx, r, 'GROUP_DIRECTORY_CHANGED', p.s.id, { levelAllocated: true, method: i.allocation.method, date: day(p.at), manual: i.allocation.method === 'MOVE', students: p.changes.map(c => c.studentId), newGroups: [...newIds.values()], capacityChanges:p.capacityChanges, quotas:[...p.quotas] });
            }
            else
                throw error('Tekshiruv yaroqsiz.');
            await tx.levelGroupPreview.update({ where: { id: job.id }, data: { completedAt: new Date(), encryptedPayload: null, resultId } });
            return { saved: true, id: resultId };
        }, false);
    }
    edit(r: AuthRequest, id: string, b: LevelEdit) { return this.run(r, async (tx) => { const p = await this.source(tx, r, id, undefined, true); this.academic.version(p.s, b.version); checkLevels(b.levels); if (b.levels.length !== p.s.levels.length)
        throw error('Tarixli sxemada darajalar soni o‘zgartirilmaydi.'); for (let n = 0; n < b.levels.length; n++) {
        const v = b.levels[n];
        await tx.groupLevel.update({ where: { id: p.s.levels[n].id }, data: { name: v.name.trim(), minimum: v.minimum, maximum: v.maximum, version: { increment: 1 } } });
        for (const g of p.s.groups.filter(g => g.levelId === p.s.levels[n].id && !g.cancelledAt && !g.deletedAt))
            await tx.teachingGroup.update({ where: { id: g.id }, data: { level: v.name.trim(), name: v.name.trim() + ' · ' + g.name.split(' · ').at(-1), version: { increment: 1 } } });
    } await tx.groupScheme.update({ where: { id }, data: { version: { increment: 1 } } }); await this.groups.record(tx, r, 'GROUP_DIRECTORY_CHANGED', id, { levelNames: b.levels }); return { saved: true }; }, false); }
    add(r:AuthRequest,id:string,b:LevelAddGroup){return this.run(r,async tx=>{const state=await this.source(tx,r,id,undefined,true),allocation:LevelAllocate={method:'ADD_GROUP',date:day(state.at),levelId:b.levelId},p=await this.allocationPlan(tx,r,id,allocation),previewId=await this.savePreview(tx,r,{schemeId:id,allocation},p.fingerprint);return this.summary(p,previewId);},false);}
    recommendations(r: AuthRequest, id: string) { return this.run(r, async (tx) => { const p = await this.source(tx, r, id); const term = await tx.term.findFirst({ where: { schoolId: r.actor.schoolId, academicYearId: p.s.academicYearId, startDate: { lte: p.at }, endDate: { gte: p.at } }, orderBy: { order: 'asc' }, select: { startDate: true, endDate: true } }); const desired = await this.desired(tx, r, p.s.subjectId, p.students, p.s.levels, 'GRADES', term?.startDate ?? p.s.academicYear.startDate, p.at); return { days: term ? Math.max(0, Math.ceil((+term.endDate - +p.at) / 86400000)) : null, items: p.students.flatMap(s => { const current = p.s.levels.find(l => l.id === s.levelId), next = p.s.levels.find(l => l.id === desired.get(s.id)); return current && next && next.ordinal > current.ordinal ? [{ id: s.id, name: s.lastName + ' ' + s.firstName, classCode: s.classCode, from: current.name, to: next.name, levelId: next.id }] : []; }) }; }); }
    async export(r: AuthRequest, id: string) { if (this.exporting.has(r.actor.id) || this.exporting.size >= 2)
        throw new HttpException('Busy', 429); this.exporting.add(r.actor.id); try {
        const rows = await this.run(r, async (tx) => { const p = await this.source(tx, r, id); const key = hash('level-export:' + r.actor.id); const [limit] = await tx.$queryRaw<{
            hits: number;
        }[]> `INSERT INTO "RateLimit"(key,hits,"expiresAt") VALUES(${key},1,NOW()+INTERVAL '15 minutes') ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN 1 ELSE "RateLimit".hits+1 END,"expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN NOW()+INTERVAL '15 minutes' ELSE "RateLimit"."expiresAt" END RETURNING hits`; if (limit.hits > 10)
            throw new HttpException('Limited', 429); await this.groups.record(tx, r, 'GROUP_DIRECTORY_CHANGED', id, { exported: true, rows: p.students.length }); return [['O‘quvchi kodi', 'Familiya', 'Ism', 'Sinf', 'Daraja', 'Guruh'], ...p.students.map(s => [s.studentNo, s.lastName, s.firstName, s.classCode, p.s.levels.find(l => l.id === s.levelId)?.name ?? 'Biriktirilmagan', p.groups.find(g => g.id === s.groupId)?.code ?? ''])]; }, false);
        return zipParts(workbookParts([{ name: 'Darajalar', xml: worksheet(rows, [24, 28, 24, 12, 28, 32], 8 * 1024 * 1024) }]));
    }
    finally {
        this.exporting.delete(r.actor.id);
    } }
}
@Injectable()
class LevelUploadLimit implements NestInterceptor {
    constructor(private s: LevelGroupService) { }
    intercept(context: ExecutionContext, next: CallHandler) { const r = context.switchToHttp().getRequest<AuthRequest>(); let reserved = false; return defer(async () => { await this.s.reserve(r); reserved = true; }).pipe(switchMap(() => next.handle()), finalize(() => { const file = (r as AuthRequest & {
        file?: {
            buffer?: Buffer;
        };
    }).file; if (Buffer.isBuffer(file?.buffer))
        file.buffer.fill(0); if (reserved)
        this.s.release(r); })); }
}
@Controller('level-groups')
@Authenticated()
export class LevelGroupController {
    constructor(private s: LevelGroupService) { }
    @Get('years') years(@Req()r:AuthRequest){return this.s.years(r);}
    @Get('meta/:yearId')
    meta(
    @Req()
    r: AuthRequest,
    @Param('yearId', new ParseUUIDPipe())
    id: string) { return this.s.meta(r, id); }
    @Patch('subjects/:id')
    subject(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: LevelSubject) { return this.s.subject(r, id, b); }
    @Post('create-preview')
    @HttpCode(200)
    create(
    @Req()
    r: AuthRequest,
    @Body()
    b: LevelCreate) { return this.s.createPreview(r, b); }
    @Post('confirm')
    @HttpCode(200)
    confirm(
    @Req()
    r: AuthRequest,
    @Body()
    b: LevelConfirm) { return this.s.confirm(r, b); }
    @Get(':id/board')
    board(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string) { return this.s.board(r, id); }
    @Post(':id/preview')
    @HttpCode(200)
    preview(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: LevelAllocate) { return this.s.allocationPreview(r, id, b); }
    @Patch(':id')
    edit(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: LevelEdit) { return this.s.edit(r, id, b); }
    @Post(':id/groups')
    add(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: LevelAddGroup) { return this.s.add(r, id, b); }
    @Get(':id/recommendations')
    recommendations(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string) { return this.s.recommendations(r, id); }
    @Post(':id/import')
    @HttpCode(200)
    @UseInterceptors(LevelUploadLimit, FileInterceptor('file', { limits: { fileSize: XLSX_LIMIT, files: 1, fields: 1, parts: 2, fieldSize: 100 } }))
    upload(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @UploadedFile()
    file: {
        originalname: string;
        size: number;
        buffer: Buffer;
    } | undefined,
    @Body('date')
    date: string) { if (!/^20\d{2}-\d{2}-\d{2}$/.test(date) || Number.isNaN(+new Date(date)) || day(new Date(date)) !== date) {
        file?.buffer.fill(0);
        throw new SettingsError('Sana noto‘g‘ri.', 400);
    } return this.s.importPreview(r, id, file, date); }
    @Get(':id/template')
    async template(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Res()
    res: Response) { await this.s.board(r, id); const bytes = await zipParts(templateParts([], 'level-results')); res.type(XLSX_MIME).attachment('daraja-test-shablon.xlsx').send(bytes); }
    @Post(':id/export')
    @HttpCode(200)
    async export(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Res()
    res: Response) { const bytes = await this.s.export(r, id); res.type(XLSX_MIME).attachment('daraja-guruhlar.xlsx').send(bytes); }
}
