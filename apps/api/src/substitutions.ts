import { CallHandler, NestInterceptor, Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res, UseGuards, UploadedFile, UseInterceptors, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { finalize } from 'rxjs';
import { FileInterceptor } from '@nestjs/platform-express';
import { Prisma, LessonSubstitution, TeacherAbsence } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { Response } from 'express';
import { Database } from './database';
import { JournalService } from './journal';
import { Authenticated, AuthRequest } from './security';
import { SettingsError } from './settings-rules';
import { dateOnly, nextDate, schoolToday } from './student-rules';
import { schoolClock } from './school-clock';
import { audit } from './audit';
import { brandImage } from './branding';
import { encrypt, decrypt,digest } from './crypto';
import { SmsProvider } from './sms-provider';
import { workbookParts, worksheet, XLSX_MIME } from './xlsx-workbook';
import { zipParts } from './teacher-xlsx';
import { affectedLessons, datedSourceSelect, DatedSource, effectiveDay, iso, overlap, shortName, subClasses, subScope, subSubject, subSubjectName } from './schedule-effective';
import * as D from './substitution-dto';
type Tx = Prisma.TransactionClient;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const fail = (s: string, status = 400): never => { throw new SettingsError(s, status); };
const deputy = (date = schoolToday()) => ({ active: true, employmentStatus: 'ACTIVE', staffType: 'OIBDO', startDate: { lte: dateOnly(date) }, OR: [{ endDate: null }, { endDate: { gte: dateOnly(date) } }] });
const staffSelect = { id: true, userId: true, lastName: true, firstName: true, middleName: true, active: true, employmentStatus: true, startDate: true, endDate: true, subjects: { where: { active: true }, select: { subjectId: true, subject: { select: { name: true } } } } } as const;
const publicSub = (s: LessonSubstitution) => ({ id: s.id, code: s.code, absenceId: s.absenceId, sourceId: s.sourceId, date: iso(s.date), decision: s.decision, teacherId: s.teacherId, subjectId: s.subjectId, roomId: s.roomId, targetDate: iso(s.targetDate), ordinal: s.ordinal, startMinute: s.startMinute, endMinute: s.endMinute, scopeName: s.scopeName, subject: s.subjectName, teacher: s.teacherName, originalTeacher: s.originalTeacherName, room: s.roomName, status: s.status, teacherResponse:s.teacherResponse, version: s.version, note: s.note, notifyParents: s.notifyParents });
@Injectable()
export class SubstitutionService {
    constructor(readonly db: Database, readonly journal: JournalService, readonly sms: SmsProvider) { }
    async manager(tx: Tx, r: AuthRequest) { return r.actor.role === 'DIRECTOR' || r.actor.role === 'ASSISTANT' && !!await tx.staffProfile.count({ where: { schoolId: r.actor.schoolId, userId: r.actor.id, ...deputy() } }); }
    async authorize(tx: Tx, r: AuthRequest, report = false) { if (!r.technicalAdmin && !await this.manager(tx, r) && !(report && r.actor.role === 'ACCOUNTANT'))
        throw new ForbiddenException(); }
    run<T>(r: AuthRequest, work: (tx: Tx) => Promise<T>, write = false, report = false) { return this.journal.transaction(r, async (tx) => { if (write && r.technicalAdmin) throw new ForbiddenException(); await this.authorize(tx, r, report); return work(tx); }, !write); }
    record(tx: Tx, r: AuthRequest, id: string, event: string, after: unknown, before?: unknown, reason?: string) { return audit(tx, { actorId: r.actor.id, actorName: r.actor.name, actorRole: r.actor.role, action: 'SUBSTITUTION_' + event, entityId: id, after: json(after), ...(before ? { before: json(before) } : {}), ...(reason ? { reason } : {}) }); }
    async teacher(tx: Tx, r: AuthRequest) { const p = await tx.staffProfile.findFirst({ where: { schoolId: r.actor.schoolId, userId: r.actor.id, kind: 'TEACHER', active: true, employmentStatus: { in: ['ACTIVE', 'PROBATION'] }, startDate: { lte: dateOnly(schoolToday()) }, OR: [{ endDate: null }, { endDate: { gte: dateOnly(schoolToday()) } }] }, select: { id: true } }); if (!p)
        throw new ForbiddenException(); return p.id; }
    async access(r: AuthRequest) { return this.journal.read(r, async (tx) => ({ manage: await this.manager(tx, r), report: !!r.technicalAdmin || await this.manager(tx, r) || r.actor.role === 'ACCOUNTANT', personal: r.actor.role === 'TEACHER', smsReady: this.sms.ready() })); }
    async meta(r: AuthRequest) { return this.run(r, async (tx) => { const sid = r.actor.schoolId; const [teachers, subjects, rooms, classes] = await Promise.all([tx.staffProfile.findMany({ where: { schoolId: sid, kind: 'TEACHER', active: true, employmentStatus: { in: ['ACTIVE', 'PROBATION'] } }, select: staffSelect, orderBy: { lastName: 'asc' }, take: 1001 }), tx.subject.findMany({ where: { schoolId: sid, active: true, state: 'ACTIVE' }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 2001 }), tx.room.findMany({ where: { schoolId: sid, active: true, state: 'ACTIVE' }, select: { id: true, name: true, code: true, type: true, capacity: true }, orderBy: { code: 'asc' }, take: 1001 }), tx.schoolClass.findMany({ where: { schoolId: sid, active: true, academicYear: { status: 'ACTIVE' } }, select: { id: true, code: true }, orderBy: [{ grade: 'asc' }, { label: 'asc' }], take: 1001 })]); if (teachers.length > 1000 || rooms.length > 1000 || classes.length > 1000 || subjects.length > 2000)
        fail('Ma’lumot hajmi chegarasi oshdi.', 413); return { teachers: teachers.map(t => ({ id: t.id, name: shortName(t), subjects: t.subjects.map(s => s.subject.name).join(', ') })), subjects, rooms, classes }; }); }
    dates(r: AuthRequest, b: {
        startDate: string;
        endDate: string;
    }) { const start = dateOnly(b.startDate), end = dateOnly(b.endDate); if (end < start || end.getTime() - start.getTime() > 92 * 86400000)
        fail('Sana oralig‘i to‘g‘ri bo‘lsin va 93 kundan oshmasin.'); if (b.startDate < schoolToday() && r.actor.role !== 'DIRECTOR')
        throw new ForbiddenException(); return { start, end }; }
    async impact(tx: Tx, r: AuthRequest, b: D.AbsenceInput, own = false) { const { start, end } = this.dates(r, b), t = await tx.staffProfile.findFirst({ where: { id: b.teacherId, schoolId: r.actor.schoolId, kind: 'TEACHER', active: true }, select: staffSelect }); if (!t)
        throw new NotFoundException(); if (own && b.teacherId !== await this.teacher(tx, r))
        throw new ForbiddenException(); const rows = await affectedLessons(tx, r.actor.schoolId, { teacherId: t.id, startDate: start, endDate: end, ordinals: b.ordinals }); return { teacher: t, rows }; }
    async preview(r: AuthRequest, b: D.AbsenceInput) { return this.journal.read(r, async (tx) => { const own = !await this.manager(tx, r); if (own && r.actor.role !== 'TEACHER')
        throw new ForbiddenException(); const { rows } = await this.impact(tx, r, b, own); return { count: rows.length, days: [...new Set(rows.map(x => x.date))].map(date => ({ date, count: rows.filter(x => x.date === date).length })), lessons: rows.map(x => ({ sourceId: x.source.id, date: x.date, ordinal: x.source.slot.ordinal, scopeName: subScope(x.source), subject: subSubjectName(x.source), room: x.source.room.code, group: !!x.source.groupId })) }; }); }
    async absenceCreate(r: AuthRequest, b: D.AbsenceCreate) {
        return this.journal.transaction(r, async (tx) => {
            const manage = await this.manager(tx, r);
            if (!manage && r.actor.role !== 'TEACHER')
                throw new ForbiddenException();
            await this.impact(tx, r, b, !manage);
            const old = await tx.teacherAbsence.findUnique({ where: { schoolId_requestKey: { schoolId: r.actor.schoolId, requestKey: b.requestKey } } });
            if (old) {
                if (old.createdById !== r.actor.id || old.teacherId !== b.teacherId || iso(old.startDate) !== b.startDate || iso(old.endDate) !== b.endDate || old.reason !== b.reason || old.note !== b.note || JSON.stringify(old.ordinals) !== JSON.stringify(b.ordinals))
                    fail('So‘rov kaliti oldin boshqa ma’lumot bilan ishlatilgan.', 409);
                return { id: old.id, status: old.status, version: old.version };
            }
            const overlapRows = await tx.teacherAbsence.findMany({ where: { schoolId: r.actor.schoolId, teacherId: b.teacherId, status: { in: ['ACTIVE', 'PENDING'] }, startDate: { lte: dateOnly(b.endDate) }, endDate: { gte: dateOnly(b.startDate) } } });
            if (overlapRows.some(a => !a.ordinals.length || !b.ordinals.length || a.ordinals.some(o => b.ordinals.includes(o))))
                fail('Bu davr uchun yo‘qlik allaqachon yozilgan.', 409);
            const row = await tx.teacherAbsence.create({ data: { schoolId: r.actor.schoolId, requestKey: b.requestKey, teacherId: b.teacherId, reason: b.reason, startDate: dateOnly(b.startDate), endDate: dateOnly(b.endDate), ordinals: b.ordinals, note: b.note, status: manage ? 'ACTIVE' : 'PENDING', createdById: r.actor.id, approvedById: manage ? r.actor.id : null } });
            await this.cancelIncoming(tx, r, row);
            await this.record(tx, r, row.id, 'ABSENCE_CREATED', { teacherId: row.teacherId, startDate: b.startDate, endDate: b.endDate, reason: b.reason, status: row.status, ordinals: b.ordinals });
            return { id: row.id, status: row.status, version: row.version };
        });
    }
    async cancelIncoming(tx: Tx, r: AuthRequest, a: TeacherAbsence) {
        if (a.status !== 'ACTIVE')
            return;
        const now = schoolClock(), incoming = await tx.lessonSubstitution.findMany({ where: { schoolId: r.actor.schoolId, teacherId: a.teacherId, targetDate: { gte: a.startDate, lte: a.endDate }, status: { in: ['DRAFT', 'CONFIRMED'] } }, take: 1001 });
        if (incoming.length > 1000)
            fail('Yo‘qlik oralig‘ini qisqartiring.', 413);
        for (const sub of incoming) {
            if(a.ordinals.length&&!a.ordinals.includes(sub.ordinal)){const rows=await affectedLessons(tx,r.actor.schoolId,{...a,startDate:sub.targetDate,endDate:sub.targetDate});if(!rows.some(x=>overlap(x.source.slot,sub)))continue;}
            if (iso(sub.targetDate) < now.date || iso(sub.targetDate) === now.date && sub.startMinute <= now.minute)
                fail('Bu o‘qituvchiga boshlangan zamena darsi biriktirilgan. Avval shu darsni tekshiring.', 409);
            await this.untouched(tx, r, sub);
            await tx.lessonSubstitution.update({ where: { id: sub.id, version: sub.version }, data: { status: 'CANCELLED', cancelledAt: new Date(), version: { increment: 1 } } });
            await this.record(tx, r, sub.id, 'CANCELLED', { status: 'CANCELLED' }, { status: sub.status }, 'Zamena o‘qituvchisi yo‘qlikda');
            if (sub.status !== 'DRAFT')
                await this.notify(tx, r, sub, 'CANCELLED');
        }
    }
    async absence(tx: Tx, r: AuthRequest, id: string) { const a = await tx.teacherAbsence.findFirst({ where: { id, schoolId: r.actor.schoolId } }); if (!a)
        throw new NotFoundException(); return a; }
    async untouched(tx: Tx, r: AuthRequest, s: LessonSubstitution) { const source = await tx.scheduleLesson.findFirst({ where: { id: s.sourceId, schoolId: r.actor.schoolId }, select: { seriesId: true } }); if (source && await tx.journalLesson.count({ where: { schoolId: r.actor.schoolId, seriesId: source.seriesId, date: { in: [s.date, s.targetDate] } } }))
        fail('Bu darsning jurnali ochilgan. Tarixni o‘zgartirib bo‘lmaydi. Avval direktor bilan jurnalni tekshiring.', 409); }
    async absenceChange(r: AuthRequest, id: string, b: D.AbsenceEdit | D.SubVersion, action: 'EDIT' | 'CANCEL' | 'APPROVE') {
        return this.run(r, async (tx) => {
            if (action === 'CANCEL' && (!('reason' in b) || b.reason.trim().length < 5))
                fail('Bekor qilish sababi kamida 5 belgidan iborat bo‘lsin.');
            const a = await this.absence(tx, r, id);
            if (a.version !== b.version || a.status === 'CANCELLED')
                fail('Yo‘qlik yangilangan. Qayta oching.', 409);
            if (iso(a.startDate) < schoolToday() && r.actor.role !== 'DIRECTOR')
                throw new ForbiddenException();
            if (action === 'APPROVE' && a.status !== 'PENDING')
                fail('Bu yo‘qlik tasdiqlash uchun yuborilmagan.');
            let data: Prisma.TeacherAbsenceUpdateInput = { version: { increment: 1 } };
            if (action === 'EDIT') {
                const e = b as D.AbsenceEdit;
                if (e.teacherId !== a.teacherId)
                    fail('Yo‘qlikdagi xodim o‘zgartirilmaydi. Yangi yo‘qlik kiriting.');
                await this.impact(tx, r, e);
                data = { ...data, reason: e.reason, startDate: dateOnly(e.startDate), endDate: dateOnly(e.endDate), ordinals: e.ordinals, note: e.note };
                const others = await tx.teacherAbsence.findMany({ where: { schoolId: r.actor.schoolId, teacherId: a.teacherId, id: { not: id }, status: { in: ['ACTIVE', 'PENDING'] }, startDate: { lte: dateOnly(e.endDate) }, endDate: { gte: dateOnly(e.startDate) } } });
                if (others.some(x => !x.ordinals.length || !e.ordinals.length || x.ordinals.some(o => e.ordinals.includes(o))))
                    fail('Yangi davr boshqa yo‘qlik bilan to‘qnashadi.', 409);
            }
            else
                data = { ...data, status: action === 'CANCEL' ? 'CANCELLED' : 'ACTIVE', approvedById: r.actor.id };
            const subs = await tx.lessonSubstitution.findMany({ where: { schoolId: r.actor.schoolId, absenceId: id, status: { not: 'CANCELLED' } } });
            const e = action === 'EDIT' ? b as D.AbsenceEdit : null;
            for (const s of subs) {
                const removed = action === 'CANCEL' || e && (iso(s.date) < e.startDate || iso(s.date) > e.endDate || e.ordinals.length && !e.ordinals.includes(s.originalOrdinal));
                if (!removed)
                    continue;
                const now = schoolClock();
                if (iso(s.targetDate) < now.date || iso(s.targetDate) === now.date && s.startMinute <= now.minute) {
                    if (action === 'EDIT')
                        continue;
                    if (s.status !== 'DRAFT')
                        continue;
                }
                await this.untouched(tx, r, s);
                await tx.lessonSubstitution.update({ where: { id: s.id, version: s.version }, data: { status: 'CANCELLED', cancelledAt: new Date(), version: { increment: 1 } } });
                await this.record(tx, r, s.id, 'CANCELLED', { status: 'CANCELLED', absenceId: id }, { status: s.status }, 'Yo‘qlik o‘zgartirildi');
                if (s.status !== 'DRAFT')
                    await this.notify(tx, r, s, 'CANCELLED');
            }
            const updated = await tx.teacherAbsence.update({ where: { id, version: b.version }, data });
            await this.cancelIncoming(tx, r, updated);
            await this.record(tx, r, id, 'ABSENCE_' + action, { status: updated.status, startDate: iso(updated.startDate), endDate: iso(updated.endDate), ordinals: updated.ordinals }, { status: a.status, startDate: iso(a.startDate), endDate: iso(a.endDate) }, 'reason' in b ? b.reason : undefined);
            return { id, version: updated.version };
        }, true);
    }
    async day(r: AuthRequest, b: D.SubDay) {
        return this.run(r, async (tx) => {
            const day = dateOnly(b.date), absences = await tx.teacherAbsence.findMany({ where: { schoolId: r.actor.schoolId, status: 'ACTIVE', startDate: { lte: day }, endDate: { gte: day } }, orderBy: { createdAt: 'asc' }, take: 1001 });
            if (absences.length > 1000)
                fail('Yo‘qliklar chegarasi oshdi.', 413);
            const subs = await tx.lessonSubstitution.findMany({ where: { schoolId: r.actor.schoolId, date: day, status: { not: 'CANCELLED' } }, take: 5001 });
            const teachers = await tx.staffProfile.findMany({ where: { schoolId: r.actor.schoolId, id: { in: absences.map(a => a.teacherId) } }, select: staffSelect });
            let total = 0, resolved = 0;
            const groups = await Promise.all(absences.map(async (a) => { const rows = await affectedLessons(tx, r.actor.schoolId, { ...a, startDate: day, endDate: day }), lessons = rows.map(({ source: s }) => { const sub = subs.find(x => x.sourceId === s.id); total++; if (sub && sub.status !== 'DRAFT' && sub.teacherResponse==='ACCEPTED')
                resolved++; return { sourceId: s.id, date: b.date, absenceId: a.id, ordinal: s.slot.ordinal, startMinute: s.slot.startMinute, endMinute: s.slot.endMinute, scopeName: subScope(s), subject: subSubjectName(s), room: s.room.code, roomId: s.roomId, subjectId: subSubject(s), group: !!s.groupId, substitution: sub ? publicSub(sub) : null }; }); const t = teachers.find(t => t.id === a.teacherId)!; return { id: a.id, version: a.version, teacherId: t.id, teacher: shortName(t), subjects: t.subjects.map(s => s.subject.name).join(', '), reason: a.reason, startDate: iso(a.startDate), endDate: iso(a.endDate), lessons }; }));
            const tomorrow = nextDate(dateOnly(schoolToday())), tomorrowDate = iso(tomorrow);
            let reminder = 0;
            if (schoolClock().minute >= 1020) {
                const next = await tx.teacherAbsence.findMany({ where: { schoolId: r.actor.schoolId, status: 'ACTIVE', startDate: { lte: tomorrow }, endDate: { gte: tomorrow } }, take: 1001 });
                for (const a of next) {
                    const rows = await affectedLessons(tx, r.actor.schoolId, { ...a, startDate: tomorrow, endDate: tomorrow });
                    const done = await tx.lessonSubstitution.count({ where: { schoolId: r.actor.schoolId, absenceId: a.id, date: tomorrow, status: { in: ['CONFIRMED', 'COMPLETED'] } } });
                    reminder += Math.max(0, rows.length - done);
                }
            }
            return { date: b.date, stats: { absent: new Set(absences.map(a=>a.teacherId)).size, total, resolved, unresolved: total - resolved }, groups, reminder: { date: tomorrowDate, count: reminder } };
        });
    }
    async source(tx: Tx, r: AuthRequest, b: D.SubSource) { if(await tx.schoolClosure.count({where:{schoolId:r.actor.schoolId,startDate:{lte:dateOnly(b.date)},endDate:{gte:dateOnly(b.date)},cancelledAt:null}}))fail('Bayram yoki dars bo‘lmagan kunda zamena tayinlanmaydi.',409); const a = await this.absence(tx, r, b.absenceId), day = dateOnly(b.date); if (a.status !== 'ACTIVE' || a.startDate > day || a.endDate < day)
        fail('Bu kun uchun faol yo‘qlik yo‘q.', 409); if (b.date < schoolToday() && r.actor.role !== 'DIRECTOR')
        throw new ForbiddenException(); const s = await tx.scheduleLesson.findFirst({ where: { id: b.sourceId, schoolId: r.actor.schoolId, teacherId: a.teacherId, startDate: { lte: day }, endDate: { gt: day }, slot: { weekday: day.getUTCDay() || 7 } }, select: datedSourceSelect }); if (!s || a.ordinals.length && !a.ordinals.includes(s.slot.ordinal))
        throw new NotFoundException();
        const term=s.termId?await tx.term.findFirst({where:{id:s.termId,schoolId:r.actor.schoolId},include:{academicYear:{select:{status:true}}}}):null;const state=s.termId?await tx.journalTermState.findUnique({where:{termId:s.termId}}):null;if(!term||['CLOSED','ARCHIVED'].includes(term.academicYear.status)||state?.closedAt||term.status==='CLOSED'&&!(state?.reopenedUntil&&state.reopenedUntil>new Date()))fail('Yopilgan davrning zamenasi o‘zgartirilmaydi. Avval davrni vakolatli tartibda qayta oching.',409);return { a, s }; }
    async target(tx: Tx, r: AuthRequest, s: DatedSource, b: D.SubChoice) {
        let day = b.date, slot = s.slot;
        if (b.decision === 'MOVE') {
            if (!b.targetDate || !b.ordinal)
                fail('Ko‘chiriladigan sana va darsni tanlang.');
            day = b.targetDate!;
            if(day===b.date)fail('Ko‘chirish uchun boshqa kunni tanlang.');const targetDay=dateOnly(day);if(targetDay>=s.startDate&&targetDay<s.endDate&&(targetDay.getUTCDay()||7)===s.slot.weekday)fail('Bu kunda shu darsning haftalik yozuvi mavjud. Boshqa hafta kunini tanlang.',409);
            if(await tx.lessonSubstitution.count({where:{schoolId:r.actor.schoolId,sourceId:s.id,targetDate:dateOnly(day),date:{not:dateOnly(b.date)},status:{not:'CANCELLED'}}}))fail('Shu darsning boshqa yozuvi bu kunga allaqachon ko‘chirilgan. Boshqa kunni tanlang.',409);
            const term = s.termId ? await tx.term.findFirst({ where: { id: s.termId, schoolId: r.actor.schoolId } }) : null;
            if (!term || dateOnly(day) < term.startDate || dateOnly(day) > term.endDate || day < schoolToday())
                fail('Yangi sana joriy chorak ichida va o‘tib ketmagan bo‘lsin.');
            const classes = subClasses(s);
            const schedules=await tx.bellSchedule.findMany({where:{schoolId:r.actor.schoolId,academicYearId:term!.academicYearId,startDate:{lte:dateOnly(day)},endDate:{gt:dateOnly(day)},removal:null},include:{slots:true,classes:true},take:1001});
            if(schedules.length>1000)fail('Dars vaqtlari soni chegaradan oshdi.',413);
            const weekday=dateOnly(day).getUTCDay()||7,profiles=classes.map(c=>schedules.filter(x=>x.shift===(c.shift==='FULL_DAY'?'MORNING':c.shift)&&(x.allClasses||x.classes.some(k=>k.classId===c.id))).sort((a,b)=>Number(a.allClasses)-Number(b.allClasses))[0]);
            const first=profiles[0]?.slots.find(x=>x.weekday===weekday&&x.ordinal===b.ordinal);
            if(!first||profiles.some(p=>!p?.slots.some(x=>x.weekday===weekday&&x.startMinute===first!.startMinute&&x.endMinute===first!.endMinute)))fail('Barcha tanlangan sinflar uchun shu vaqtda mos qo‘ng‘iroq jadvali yo‘q.');
            slot=first!;
        }
        if(await tx.schoolClosure.count({where:{schoolId:r.actor.schoolId,startDate:{lte:dateOnly(day)},endDate:{gte:dateOnly(day)},cancelledAt:null}}))fail('Bayram yoki dars bo‘lmagan kunga dars ko‘chirilmaydi.',409);
        return { date: day, ordinal: slot.ordinal, startMinute: slot.startMinute, endMinute: slot.endMinute };
    }
    async availability(tx: Tx, r: AuthRequest, s: DatedSource, target: {
        date: string;
        ordinal: number;
        startMinute: number;
        endMinute: number;
    }, subjectId: string, includeDrafts = false) {
        const sid = r.actor.schoolId, day = dateOnly(target.date);
        const [teachers, lessons, absences, counts, policy] = await Promise.all([tx.staffProfile.findMany({ where: { schoolId: sid, kind: 'TEACHER', active: true, employmentStatus: { in: ['ACTIVE', 'PROBATION'] }, startDate: { lte: day }, OR: [{ endDate: null }, { endDate: { gte: day } }] }, select: staffSelect, take: 1001 }), effectiveDay(tx, sid, target.date, includeDrafts), tx.teacherAbsence.findMany({ where: { schoolId: sid, status: 'ACTIVE', startDate: { lte: day }, endDate: { gte: day } }, take: 1001 }), tx.lessonSubstitution.findMany({ where: { schoolId: sid, targetDate: { gte: dateOnly(target.date.slice(0, 8) + '01'), lte: day }, status: { in: includeDrafts ? ['DRAFT', 'CONFIRMED', 'COMPLETED'] : ['CONFIRMED', 'COMPLETED'] } }, select: { teacherId: true, targetDate: true, sourceId: true }, take: 5001 }), tx.timetablePolicy.findFirst({ where: { schoolId: sid, academicYearId: s.group?.scheme.academicYearId ?? (await tx.schoolClass.findFirst({ where: { id: s.plan?.classId ?? '', schoolId: sid }, select: { academicYearId: true } }))?.academicYearId } })]);
        if (teachers.length > 1000 || absences.length > 1000 || counts.length > 5000)
            fail('Nomzodlar hajmi chegarasi oshdi.', 413);
        const policyDays = ((policy?.rules as {
            daysOff?: unknown;
        } | undefined)?.daysOff ?? []) as {
            teacherId: string;
            days: number[];
        }[];
        const absentTimes = new Map<string, {
            startMinute: number;
            endMinute: number;
        }[]>();
        for (const a of absences.filter(a => a.ordinals.length)) {
            const rows = await affectedLessons(tx, sid, { ...a, startDate: day, endDate: day });
            absentTimes.set(a.id, rows.map(x => x.source.slot));
        }
        const classIds = subClasses(s).map(c => c.id);
        const familiar = await tx.classTeachingPlan.findMany({ where: { schoolId: sid, classId: { in: classIds }, teacherId: { not: null }, startDate: { lte: day }, endDate: { gt: day } }, select: { teacherId: true }, take: 5001 });
        const groupFamiliar=await tx.groupTeacherAssignment.findMany({where:{schoolId:sid,startDate:{lte:day},endDate:{gt:day},group:{scheme:{plans:{some:{classId:{in:classIds},startDate:{lte:day},endDate:{gt:day}}}}}},select:{teacherId:true},take:5001});
        return teachers.map(t => { let blocked = ''; const absence = absences.find(a => a.teacherId === t.id && (!a.ordinals.length || a.ordinals.includes(target.ordinal) || (absentTimes.get(a.id) ?? []).some(time => overlap(time, target)))); if (absence)
            blocked = 'Yo‘qlikda'; if (policyDays.some(d => d.teacherId === t.id && d.days.includes(day.getUTCDay() || 7)))
            blocked = 'Dam kuni'; const busy = lessons.find(l => l.source.id !== s.id && l.teacherId === t.id && overlap(l, target)); if (busy)
            blocked = `Band: ${busy.classes.map(c => c.code).join(', ')} · ${busy.subject}, ${busy.ordinal}-dars`; const todayCount = counts.filter(x => x.teacherId === t.id && iso(x.targetDate) === target.date && x.sourceId !== s.id).length, total = lessons.filter(l => l.teacherId === t.id && l.source.id !== s.id).length + 1, qualified = t.subjects.some(q => q.subjectId === subjectId), knows = familiar.some(p => p.teacherId === t.id) ||groupFamiliar.some(p=>p.teacherId===t.id)|| lessons.some(l => l.teacherId === t.id && l.classes.some(c => classIds.includes(c.id))); const warnings = [...(todayCount >= 2 ? ['Kuniga 2 ta zamena me’yori oshadi.'] : []), ...(total > 6 ? ['Kunlik jami dars 6 tadan oshadi.'] : [])]; return { id: t.id, name: shortName(t), qualified, familiar: knows, monthCount: counts.filter(x => x.teacherId === t.id).length, todayCount, total, blocked, warnings, subjects: t.subjects.map(s => s.subject.name).join(', ') }; }).sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked) || Number(b.qualified) - Number(a.qualified) || Number(b.familiar) - Number(a.familiar) || a.monthCount - b.monthCount || a.name.localeCompare(b.name));
    }
    async candidates(r: AuthRequest, b: D.SubChoice) { return this.run(r, async (tx) => { const { s } = await this.source(tx, r, b), target = await this.target(tx, r, s, b); return { target, items: await this.availability(tx, r, s, target, b.decision === 'SUBJECT' ? b.subjectId ?? subSubject(s) : subSubject(s)) }; }); }
    async validate(tx: Tx, r: AuthRequest, s: DatedSource, b: D.SubChoice, includeDrafts = false) {
        const target = await this.target(tx, r, s, b);
        if (b.decision === 'CANCEL')
            return { target, teacher: null, subject: { id: subSubject(s), name: subSubjectName(s) }, room: s.room };
        const targetDay=dateOnly(target.date);if(s.group&&(!s.group.active||s.group.startDate>targetDay||s.group.endDate<=targetDay)||s.plan&&(s.plan.startDate>targetDay||s.plan.endDate<=targetDay))fail('Sinf fan rejasi yoki guruh yangi sana uchun amal qilmaydi.',409);
        const teacherId = b.teacherId ?? (b.decision === 'MOVE' ? s.teacherId : undefined);
        if (!teacherId)
            fail('O‘qituvchini tanlang.');
        const subjectId = b.decision === 'SUBJECT' ? b.subjectId : subSubject(s);
        if (!subjectId)
            fail('Yangi fanni tanlang.');
        const subject = await tx.subject.findFirst({ where: { id: subjectId, schoolId: r.actor.schoolId, active: true, state: 'ACTIVE' }, select: { id: true, name: true,code:true } });
        if (!subject)
            throw new NotFoundException();
        const candidates = await this.availability(tx, r, s, target, subject.id, includeDrafts), teacher = candidates.find(t => t.id === teacherId);
        if (!teacher || teacher.blocked)
            fail(teacher?.blocked ?? 'O‘qituvchi mavjud emas.', 409);
        if (b.decision === 'SUBJECT' && !teacher!.qualified)
            fail('Tanlangan o‘qituvchi yangi fanni o‘qitmaydi.');
        if (teacher!.warnings.length && !b.acknowledgeLimit)
            fail('Dars me’yori oshmoqda. Ogohlantirishni tasdiqlang.', 409);
        const room = await tx.room.findFirst({ where: { id: b.roomId ?? s.roomId, schoolId: r.actor.schoolId, active: true, state: 'ACTIVE' }, select: { id: true, name: true, code: true, type: true, capacity: true } });
        if (!room)
            throw new NotFoundException();
        const capacity = s.group?.capacity ?? s.plan!.schoolClass.capacity;
        if (room.capacity < capacity)
            fail('Xona sig‘imi sinf yoki guruh uchun yetarli emas.');
        const year = s.group?.scheme.academicYearId ?? (await tx.schoolClass.findFirstOrThrow({ where: { id: s.plan!.classId, schoolId: r.actor.schoolId }, select: { academicYearId: true } })).academicYearId, policy = await tx.timetablePolicy.findUnique({ where: { academicYearId: year } }), requirement = ((policy?.rules as {
            roomTypes?: {
                subjectId: string;
                type: string;
            }[];
        } | undefined)?.roomTypes)?.find(x => x.subjectId === subject.id);
        const requiredType=/informat|dasturl|computer|kompyuter/i.test(subject.name+' '+subject.code)?'COMPUTER':/jismon|sport/i.test(subject.name+' '+subject.code)?'SPORT':requirement?.type;
        if (requiredType && requiredType !== room.type)
            fail('Bu fan uchun xona turi mos emas.');
        const lessons = await effectiveDay(tx, r.actor.schoolId, target.date, includeDrafts), classes = subClasses(s).map(c => c.id);
        for (const other of lessons) {
            if (other.source.id === s.id || !overlap(other, target))
                continue;
            if (other.roomId === room.id)
                fail('Xona shu vaqtda band.', 409);
            const sibling = !!s.group && !!other.source.group && s.group.scheme.id === other.source.group.scheme.id && s.groupId !== other.source.groupId;
            if (!sibling && other.classes.some(c => classes.includes(c.id)))
                fail('Sinf shu vaqtda boshqa darsda.', 409);
        }
        return { target, teacher, subject, room };
    }
    async save(tx: Tx, r: AuthRequest, b: D.SubChoice, includeDrafts = false) { const { s } = await this.source(tx, r, b), old = await tx.lessonSubstitution.findFirst({ where: { schoolId: r.actor.schoolId, sourceId: s.id, date: dateOnly(b.date), status: { not: 'CANCELLED' } } }); if ((old?.version ?? 0) !== b.version || old && old.status !== 'DRAFT')
        fail('Zamena yangilangan yoki tasdiqlangan. Qayta oching.', 409); if (old)
        await this.untouched(tx, r, old);
    else if (await tx.journalLesson.count({ where: { schoolId: r.actor.schoolId, seriesId: s.seriesId, date: dateOnly(b.date) } }))
        fail('Bu darsning jurnali ochilgan. Avval direktor bilan tekshiring.', 409); const v = await this.validate(tx, r, s, b, includeDrafts); const data = { decision: b.decision, teacherId: v.teacher?.id ?? null, subjectId: v.subject.id, roomId: v.room.id, targetDate: dateOnly(v.target.date), ordinal: v.target.ordinal, startMinute: v.target.startMinute, endMinute: v.target.endMinute, subjectName: v.subject.name, teacherName: v.teacher?.name ?? '', roomName: v.room.code, note: b.note, notifyParents: b.notifyParents }; const row = old ? await tx.lessonSubstitution.update({ where: { id: old.id, version: b.version }, data: { ...data, version: { increment: 1 } } }) : await tx.lessonSubstitution.create({ data: { ...data, schoolId: r.actor.schoolId, absenceId: b.absenceId, sourceId: s.id, date: dateOnly(b.date), originalTeacherId: s.teacherId, originalSubjectId: subSubject(s), originalRoomId: s.roomId, originalOrdinal: s.slot.ordinal, originalStart: s.slot.startMinute, originalEnd: s.slot.endMinute, classIds: subClasses(s).map(c => c.id), groupId: s.groupId, scopeName: subScope(s), originalTeacherName: shortName(s.teacher), createdById: r.actor.id } }); await this.record(tx, r, row.id, 'DRAFT_SAVED', { ...publicSub(row), note: undefined }, old ? { status: old.status, teacherId: old.teacherId, version: old.version } : undefined); return publicSub(row); }
    choose(r: AuthRequest, b: D.SubChoice) { return this.run(r, tx => this.save(tx, r, b), true); }
    async confirm(r: AuthRequest, id: string, b: D.SubConfirm) { return this.run(r, async (tx) => { const old = await tx.lessonSubstitution.findFirst({ where: { id, schoolId: r.actor.schoolId } }); if (!old)
        throw new NotFoundException(); if (old.version !== b.version || old.status !== 'DRAFT')
        fail('Zamena yangilangan yoki allaqachon tasdiqlangan.', 409); const choice: D.SubChoice = { date: iso(old.date), absenceId: old.absenceId, sourceId: old.sourceId, version: old.version, decision: old.decision, teacherId: old.teacherId ?? undefined, subjectId: old.subjectId, roomId: old.roomId, targetDate: iso(old.targetDate), ordinal: old.ordinal, acknowledgeLimit: b.acknowledgeLimit, notifyParents: old.notifyParents, note: old.note }; const { s } = await this.source(tx, r, choice); if (s.teacherId !== old.originalTeacherId || subSubject(s) !== old.originalSubjectId || s.slot.startMinute !== old.originalStart || s.slot.endMinute !== old.originalEnd || s.slot.ordinal !== old.originalOrdinal || s.roomId !== old.originalRoomId || JSON.stringify(subClasses(s).map(c => c.id).sort()) !== JSON.stringify([...old.classIds].sort()))
        fail('Asosiy jadval o‘zgargan. Zamenani bekor qilib qayta tanlang.', 409); await this.untouched(tx, r, old); await this.validate(tx, r, s, choice); const row = await tx.lessonSubstitution.update({ where: { id, version: b.version }, data: { teacherResponse:b.teacherAcceptance && old.teacherId && old.teacherId!==old.originalTeacherId && old.decision!=='CANCEL' ? 'PENDING' : 'ACCEPTED', status: 'CONFIRMED', approvedById: r.actor.id, approvedAt: new Date(), version: { increment: 1 } } }); await this.record(tx, r, id, 'CONFIRMED', { status: row.status, teacherId: row.teacherId }, { status: old.status }); if(row.teacherResponse==='ACCEPTED')await this.notify(tx,r,row,'CONFIRMED');else { const recipient=await tx.staffProfile.findFirst({where:{id:row.teacherId!,schoolId:r.actor.schoolId},select:{userId:true}});if(recipient?.userId)await this.replyNotice(tx,r,row,recipient.userId,'ASSIGNED'); } return publicSub(row); }, true); }
    cancel(r: AuthRequest, id: string, b: D.SubVersion) { return this.run(r, async (tx) => { const old = await tx.lessonSubstitution.findFirst({ where: { id, schoolId: r.actor.schoolId } }); if (!old)
        throw new NotFoundException(); if (old.status === 'CANCELLED' || old.version !== b.version)
        fail('Zamena yangilangan.', 409); if ((iso(old.date) < schoolToday() || iso(old.targetDate) < schoolToday()) && r.actor.role !== 'DIRECTOR')
        throw new ForbiddenException(); if (b.reason.trim().length < 5)
        fail('Bekor qilish sababi kamida 5 belgidan iborat bo‘lsin.'); await this.untouched(tx, r, old); const row = await tx.lessonSubstitution.update({ where: { id, version: b.version }, data: { status: 'CANCELLED', cancelledAt: new Date(), version: { increment: 1 } } }); await this.record(tx, r, id, 'CANCELLED', { status: row.status }, { status: old.status }, b.reason); if (old.status !== 'DRAFT')
        await this.notify(tx, r, old, 'CANCELLED'); return publicSub(row); }, true); }
    auto(r: AuthRequest, b: D.SubDay) { return this.run(r, async (tx) => { if (b.date < schoolToday() && r.actor.role !== 'DIRECTOR')
        throw new ForbiddenException(); const day = dateOnly(b.date), absences = await tx.teacherAbsence.findMany({ where: { schoolId: r.actor.schoolId, status: 'ACTIVE', startDate: { lte: day }, endDate: { gte: day } }, take: 1001 }); let created = 0; const unresolved: {
        scopeName: string;
        ordinal: number;
        reason: string;
    }[] = []; for (const a of absences) {
        for (const { source: s } of await affectedLessons(tx, r.actor.schoolId, { ...a, startDate: day, endDate: day })) {
            if (await tx.lessonSubstitution.count({ where: { schoolId: r.actor.schoolId, sourceId: s.id, date: day, status: { not: 'CANCELLED' } } }))
                continue;
            const candidates = await this.availability(tx, r, s, { date: b.date, ...s.slot }, subSubject(s), true);
            let placed = false;
            for (const t of candidates.filter(t => !t.blocked && !t.warnings.length && t.qualified)) {
                const b2: D.SubChoice = { date: b.date, absenceId: a.id, sourceId: s.id, version: 0, decision: 'TEACHER', teacherId: t.id, roomId: s.roomId, acknowledgeLimit: false, notifyParents: false, note: '' };
                try {
                    await this.validate(tx, r, s, b2, true);
                    await this.save(tx, r, b2, true);
                    created++;
                    placed = true;
                    break;
                }
                catch (e) {
                    if (!(e instanceof SettingsError))
                        throw e;
                }
            }
            if (!placed)
                unresolved.push({ scopeName: subScope(s), ordinal: s.slot.ordinal, reason: 'Mos, bo‘sh va dars me’yori oshmagan nomzod topilmadi.' });
            if (created + unresolved.length > 100)
                fail('Avtomatik tanlash bir safarda 100 darsgacha. Yo‘qliklarni alohida hal qiling.', 413);
        }
    } return { created, unresolved }; }, true); }
    async absences(r: AuthRequest, b: D.SubQuery) { return this.run(r, async (tx) => { const sid = r.actor.schoolId, teachers = await tx.staffProfile.findMany({ where: { schoolId: sid, kind: 'TEACHER', ...(b.q ? { OR: [{ lastName: { contains: b.q, mode: 'insensitive' } }, { firstName: { contains: b.q, mode: 'insensitive' } }] } : {}) }, select: staffSelect, take: 1001 }), where: Prisma.TeacherAbsenceWhereInput = { schoolId: sid, AND: [...b.from ? [{ endDate: { gte: dateOnly(b.from) } }] : [], ...b.to ? [{ startDate: { lte: dateOnly(b.to) } }] : []], teacherId: { in: teachers.map(t => t.id) }, ...(b.reason ? { reason: b.reason } : {}), ...(b.status && b.status !== 'ALL' ? b.status === 'COMPLETED' ? { status: 'ACTIVE', endDate: { lt: dateOnly(schoolToday()) } } : b.status === 'ACTIVE' ? { status: 'ACTIVE', endDate: { gte: dateOnly(schoolToday()) } } : { status: b.status } : {}) }; const [total, rows] = await Promise.all([tx.teacherAbsence.count({ where }), tx.teacherAbsence.findMany({ where, orderBy: [{ startDate: 'desc' }, { id: 'asc' }], skip: (b.page - 1) * 25, take: 25, select: { id: true, teacherId: true, reason: true, startDate: true, endDate: true, ordinals: true, status: true, note: true, document: true, version: true } })]); const items = await Promise.all(rows.map(async (a) => { const affected = await affectedLessons(tx, sid, a), done = await tx.lessonSubstitution.count({ where: { schoolId: sid, absenceId: a.id, status: { in: ['CONFIRMED', 'COMPLETED'] } } }), t = teachers.find(t => t.id === a.teacherId)!; return { id: a.id, teacherId: a.teacherId, teacher: shortName(t), subjects: t.subjects.map(s => s.subject.name).join(', '), reason: a.reason, startDate: iso(a.startDate), endDate: iso(a.endDate), ordinals: a.ordinals, status: a.status === 'ACTIVE' && iso(a.endDate) < schoolToday() ? 'COMPLETED' : a.status, note: a.note, hasDocument: !!a.document, version: a.version, count: affected.length, resolved: done, days: Math.round((a.endDate.getTime() - a.startDate.getTime()) / 86400000) + 1 }; })); return { total, items, page: b.page, hasNext: b.page * 25 < total }; }); }
    async report(r: AuthRequest, b: D.SubQuery, exporting = false) { return this.run(r, async (tx) => { const sid = r.actor.schoolId, from = dateOnly(b.date.slice(0, 8) + '01'), end = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1)), accountant = r.actor.role === 'ACCOUNTANT'; const rows = await tx.lessonSubstitution.findMany({ where: { schoolId: sid, targetDate: { gte: from, lt: end }, ...(b.teacherId ? { OR: [{ teacherId: b.teacherId }, { originalTeacherId: b.teacherId }] } : {}), ...(b.classId ? { classIds: { has: b.classId } } : {}), ...(b.status && b.status !== 'ALL' ? { status: b.status } : {}) }, orderBy: [{ targetDate: 'desc' }, { ordinal: 'asc' }, { id: 'asc' }], take: 5001 }); if (rows.length > 5000)
        fail('Oy bo‘yicha yozuvlar 5000 tadan oshdi. Filtrni qisqartiring.', 413); const accepted = rows.filter(s => ['CONFIRMED', 'COMPLETED'].includes(s.status)), ids = [...new Set(accepted.flatMap(s => [s.originalTeacherId, ...s.teacherId ? [s.teacherId] : []]))], teachers = await tx.staffProfile.findMany({ where: { schoolId: sid, id: { in: ids } }, select: { id: true, lastName: true, firstName: true } }), counts = teachers.map(t => { const taken = accepted.filter(s => s.teacherId === t.id && s.decision !== 'CANCEL'), completed = taken.filter(s => s.status === 'COMPLETED'); return { id: t.id, teacher: shortName(t), taken: taken.length, given: accepted.filter(s => s.originalTeacherId === t.id && s.decision !== 'CANCEL').length, hours: completed.length, minutes: completed.reduce((n, s) => n + s.endMinute - s.startMinute, 0), pay: null }; }).sort((a, b) => b.taken - a.taken || a.teacher.localeCompare(b.teacher)); const result = { stats: { total: accepted.length, completed: accepted.filter(s => s.status === 'COMPLETED' && s.decision !== 'CANCEL').length, cancelled: accepted.filter(s => s.decision === 'CANCEL').length, top: counts[0] ?? null }, teachers: counts, items: accountant ? [] : rows.slice((b.page - 1) * 25, b.page * 25).map(publicSub), total: accountant ? 0 : rows.length, page: b.page, hasNext: !accountant && b.page * 25 < rows.length, accountant }; if (exporting) {
        await this.record(tx, r, sid, 'EXPORTED', { month: b.date.slice(0, 7), rows: counts.length });
        return { ...result, exportRows: accountant ? [] : rows.map(publicSub) };
    } return result; }, exporting, true); }
    async export(r: AuthRequest, b: D.SubQuery) { const report = await this.report(r, b, true); const cells = [['O‘qituvchi', 'Oldi', 'Berdi', 'Jami dars', 'Daqiqa'], ...report.teachers.map(t => [t.teacher, String(t.taken), String(t.given), String(t.hours), String(t.minutes)])]; const sheets = [{ name: 'Oylik hisobot', xml: worksheet(cells, [30, 12, 12, 16, 14], 4 * 1024 * 1024) }]; if ('exportRows' in report && report.exportRows?.length)
        sheets.push({ name: 'Zamenalar', xml: worksheet([['Kod', 'Sana', 'Dars', 'Sinf/guruh', 'Fan', 'Asl o‘qituvchi', 'Yangi o‘qituvchi', 'Qaror', 'Holat'], ...report.exportRows.map(s => [s.code, s.targetDate, String(s.ordinal), s.scopeName, s.subject, s.originalTeacher, s.teacher, s.decision, s.status])], [14, 16, 10, 26, 26, 26, 26, 18, 18], 4 * 1024 * 1024) }); return zipParts(workbookParts(sheets)); }
    mine(r: AuthRequest, b: D.SubMine) { return this.journal.read(r, async (tx) => { const teacherId = await this.teacher(tx, r), day = dateOnly(b.date), items = await tx.lessonSubstitution.findMany({ where: { schoolId: r.actor.schoolId, teacherId, targetDate: b.window==='month'?{gte:dateOnly(b.date.slice(0,7)+'-01'),lt:new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+1,1))}:day, status: { in: b.window==='month'?['CONFIRMED','COMPLETED','CANCELLED']:['CONFIRMED','COMPLETED'] } }, orderBy: [{targetDate:'asc'},{startMinute:'asc'},{id:'asc'}], take: 501 }), absences = await tx.teacherAbsence.findMany({ where: { schoolId: r.actor.schoolId, teacherId }, select: { id: true, startDate: true, endDate: true, reason: true, status: true, version: true }, orderBy: { startDate: 'desc' }, take: 25 }); if(items.length>500)fail('Zamenalar hajmi oshdi. Boshqa oyni tanlang.',413); return { items: items.map(s => ({ ...publicSub(s), note: undefined, ...(b.window==='month'?{}:{originalTeacher:undefined}) })), absences: absences.map(a => ({ ...a, startDate: iso(a.startDate), endDate: iso(a.endDate) })), teacherId }; }); }
    async replyNotice(tx:Tx,r:AuthRequest,s:LessonSubstitution,userId:string,event:string){
        const dedupe='teacher-substitution:'+s.id+':'+event+':'+userId;
        await tx.attendanceNotice.upsert({where:{dedupe},update:{},create:{schoolId:r.actor.schoolId,sourceId:s.sourceId,date:s.targetDate,event:'SUBSTITUTION_'+event,profileKind:'USER',profileId:userId,userId,createdById:r.actor.id,securityVersion:r.actor.securityVersion,title:'Dars almashtirish',body:`${iso(s.targetDate)} · ${s.ordinal}-dars · ${s.scopeName}. ${event==='ASSIGNED'?'Javobingiz kutilmoqda.':event==='ACCEPTED'?'O‘qituvchi zamenani qabul qildi.':'O‘qituvchi zamenani rad etdi. Qayta tayinlash kerak.'}`,smsState:'NONE',dedupe}});
    }
    respond(r:AuthRequest,id:string,b:D.SubReply){
        return this.journal.transaction(r,async tx=>{
            if(r.actor.role!=='TEACHER')throw new ForbiddenException();
            const teacherId=await this.teacher(tx,r),old=await tx.lessonSubstitution.findFirst({where:{id,schoolId:r.actor.schoolId,teacherId}});
            if(!old)throw new NotFoundException();
            if(old.status!=='CONFIRMED'||old.teacherResponse!=='PENDING'||old.version!==b.version)fail('Zamena holati o‘zgargan. Sahifani yangilang.',409);
            const clock=schoolClock();if(iso(old.targetDate)<clock.date||iso(old.targetDate)===clock.date&&old.startMinute<=clock.minute)fail('Boshlangan yoki o‘tgan darsga javob berilmaydi.',409);
            if(b.decision==='DECLINED'&&b.reason.trim().length<5)fail('Rad etish sababini yozing.');
            await this.untouched(tx,r,old);
            if(b.decision==='ACCEPTED'){
                const choice:D.SubChoice={date:iso(old.date),absenceId:old.absenceId,sourceId:old.sourceId,version:old.version,decision:old.decision,teacherId:old.teacherId!,subjectId:old.subjectId,roomId:old.roomId,targetDate:iso(old.targetDate),ordinal:old.ordinal,acknowledgeLimit:true,notifyParents:old.notifyParents,note:old.note};
                const {s}=await this.source(tx,r,choice);await this.validate(tx,r,s,choice);
            }
            const row=await tx.lessonSubstitution.update({where:{id,version:b.version},data:{teacherResponse:b.decision,...(b.decision==='DECLINED'?{status:'CANCELLED',cancelledAt:new Date()}:{}),version:{increment:1}}});
            await this.record(tx,r,id,'TEACHER_'+b.decision,{response:b.decision,status:row.status},{response:old.teacherResponse,status:old.status},b.reason||undefined);
            if(old.approvedById)await this.replyNotice(tx,r,row,old.approvedById,b.decision);
            if(b.decision==='ACCEPTED'){
                await this.notify(tx,r,row,'CONFIRMED');
                // A teacher reply sends in-app updates. It does not inherit a manager's SMS grant.
                await tx.substitutionNotice.updateMany({where:{schoolId:r.actor.schoolId,substitutionId:id,createdById:r.actor.id,smsState:'QUEUED'},data:{smsState:'NONE'}});
            }
            return publicSub(row);
        });
    }
    async notify(tx: Tx, r: AuthRequest, s: LessonSubstitution, event: string) {
        const sid = r.actor.schoolId, staffIds = [...new Set([...(s.teacherId ? [s.teacherId] : []), ...(await tx.schoolClass.findMany({ where: { schoolId: sid, id: { in: s.classIds } }, select: { homeroomTeacherId: true } })).flatMap(c => c.homeroomTeacherId ? [c.homeroomTeacherId] : [])])], staff = await tx.staffProfile.findMany({ where: { schoolId: sid, id: { in: staffIds }, active: true }, select: { id: true, userId: true,phone:true } });
        const body = `${iso(s.targetDate)} · ${s.ordinal}-dars · ${s.scopeName} · ${s.subjectName}. ${event === 'CANCELLED' ? 'Zamena bekor qilindi.' : s.decision === 'CANCEL' ? 'Dars bekor qilindi.' : `Zamena: ${s.teacherName}. Xona: ${s.roomName}.`}`;
        const recipients: {
            profileId: string;
            profileKind: string;
            userId: string | null;
            phone:string;
        }[] = staff.map(t => ({ profileId: t.id, profileKind: 'STAFF', userId: t.userId,phone:t.phone }));
        if (s.notifyParents && ['CANCEL', 'SUBJECT', 'MOVE'].includes(s.decision)) {
            const day = dateOnly(iso(s.date)), pupils = await tx.classEnrollment.findMany({ where: { schoolId: sid, classId: { in: s.classIds }, startDate: { lte: day }, endDate: { gt: day }, ...(s.groupId ? { groupMemberships: { some: { schoolId: sid, groupId: s.groupId, startDate: { lte: day }, endDate: { gt: day } } } } : {}) }, select: { studentId: true }, take: 5001 });
            if (pupils.length > 5000)
                fail('Xabar oluvchilar chegarasi oshdi.', 413);
            const guardians = await tx.guardian.findMany({ where: { schoolId: sid, active: true, cabinetBlocked: false, deletedAt: null, mergedIntoId: null, notifyAnnouncements: true, students: { some: { studentId: { in: pupils.map(p => p.studentId) }, notifications: true, validFrom: { lte: new Date() }, OR: [{ validTo: null }, { validTo: { gt: new Date() } }] } } }, select: { id: true, userId: true,phone:true }, take: 5001 });
            if (guardians.length > 5000)
                fail('Xabar oluvchilar chegarasi oshdi.', 413);
            recipients.push(...guardians.map(g => ({ profileId: g.id, profileKind: 'GUARDIAN', userId: g.userId,phone:g.phone })));
        }
        // The private outbox is created atomically with confirmation. SMS contacts are
        // resolved afresh by the worker; no absence reason or medical note is sent.
        for (const p of recipients)
            await tx.substitutionNotice.upsert({ where: { substitutionId_profileKind_profileId_event: { substitutionId: s.id, profileKind: p.profileKind, profileId: p.profileId, event } }, create: { schoolId: sid, substitutionId: s.id,profileId:p.profileId,profileKind:p.profileKind,userId:p.userId,phoneHash:/^998\d{9}$/.test(p.phone.replace(/\D/g,''))?digest('substitution-phone:'+p.phone.replace(/\D/g,'')):null, createdById: r.actor.id, securityVersion: r.actor.securityVersion, event, title: 'Dars almashtirish (Zamena)', body, smsState: this.sms.ready() ? 'QUEUED' : 'NONE' }, update: {} });
    }
    async document(r: AuthRequest, id: string, file?: {
        buffer: Buffer;
        size: number;
        originalname: string;
    }) { await this.run(r, async (tx) => { await this.absence(tx, r, id); }); if (!file || file.size > 1048576 || !/\.(png|jpe?g|webp)$/i.test(file.originalname))
        fail('Hujjat rasmi PNG, JPEG yoki WebP, 1 MiBgacha bo‘lsin.'); const bytes = file!.buffer; if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && !(bytes[0] === 255 && bytes[1] === 216) && !(bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'))
        fail('Hujjat faqat haqiqiy rasm bo‘lsin.'); const image = await brandImage(file!.buffer, 'document').catch(() => fail('Hujjat rasmi ochilmadi.')); try {
        return await this.run(r, async (tx) => { const a = await this.absence(tx, r, id); if (a.status === 'CANCELLED')
            fail('Bekor qilingan yo‘qlik o‘zgartirilmaydi.'); await tx.teacherAbsence.update({ where: { id, version: a.version }, data: { document: encrypt(image.bytes.toString('base64')), version: { increment: 1 } } }); await this.record(tx, r, id, 'DOCUMENT_SAVED', { hasDocument: true }); return { ok: true }; }, true);
    }
    finally {
        file!.buffer.fill(0);
        image.bytes.fill(0);
        image.icon?.fill(0);
    } }
}
const documentJobs = new Set<string>();
@Injectable()
export class SubstitutionDocumentLimit implements NestInterceptor {
    intercept(c: ExecutionContext, next: CallHandler) { const r = c.switchToHttp().getRequest<AuthRequest & {
        file?: {
            buffer: Buffer;
        };
    }>(); if (documentJobs.has(r.actor.id) || documentJobs.size >= 2)
        fail('Hujjat qayta ishlanmoqda. Biroz kuting.', 429); documentJobs.add(r.actor.id); return next.handle().pipe(finalize(() => { r.file?.buffer.fill(0); documentJobs.delete(r.actor.id); })); }
}
@Injectable()
export class SubstitutionGuard implements CanActivate {
    constructor(private service: SubstitutionService) { }
    async canActivate(c: ExecutionContext) { const r = c.switchToHttp().getRequest<AuthRequest>(), method = c.getHandler().name; if (['access', 'mine', 'preview', 'absenceCreate', 'respond'].includes(method))
        return this.service.journal.read(r, async (tx) => { if (await this.service.manager(tx, r) || r.actor.role === 'TEACHER')
            return true; if (method === 'access' && (r.actor.role === 'ACCOUNTANT' || r.technicalAdmin))
            return true; throw new ForbiddenException(); }); return this.service.run(r, async () => true, false, ['report', 'export'].includes(method)); }
}
@Controller('substitutions')
@Authenticated()
@UseGuards(SubstitutionGuard)
export class SubstitutionController {
    constructor(private readonly service: SubstitutionService) { }
    @Get('access')
    access(
    @Req()
    r: AuthRequest) { return this.service.access(r); }
    @Get('meta')
    meta(
    @Req()
    r: AuthRequest) { return this.service.meta(r); }
    @Post('day')
    day(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.SubDay) { return this.service.day(r, b); }
    @Post('candidates')
    candidates(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.SubChoice) { return this.service.candidates(r, b); }
    @Post('preview')
    preview(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.AbsenceInput) { return this.service.preview(r, b); }
    @Post('absences')
    absences(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.SubQuery) { return this.service.absences(r, b); }
    @Post('absence')
    absenceCreate(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.AbsenceCreate) { return this.service.absenceCreate(r, b); }
    @Post('absence/:id/edit')
    edit(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: D.AbsenceEdit) { return this.service.absenceChange(r, id, b, 'EDIT'); }
    @Post('absence/:id/cancel')
    absenceCancel(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: D.SubVersion) { return this.service.absenceChange(r, id, b, 'CANCEL'); }
    @Post('absence/:id/approve')
    approve(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: D.SubVersion) { return this.service.absenceChange(r, id, b, 'APPROVE'); }
    @Post('choose')
    choose(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.SubChoice) { return this.service.choose(r, b); }
    @Post(':id/confirm')
    confirm(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: D.SubConfirm) { return this.service.confirm(r, id, b); }
    @Post(':id/cancel')
    cancel(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: D.SubVersion) { return this.service.cancel(r, id, b); }
    @Post('auto')
    auto(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.SubDay) { return this.service.auto(r, b); }
    @Post('report')
    report(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.SubQuery) { return this.service.report(r, b); }
    @Post('export')
    async export(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.SubQuery,
    @Res()
    res: Response) { res.type(XLSX_MIME).setHeader('Content-Disposition', 'attachment; filename="zamenalar.xlsx"'); res.send(await this.service.export(r, b)); }
    @Post('mine')
    mine(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.SubMine) { return this.service.mine(r, b); }
    @Post(':id/respond') respond(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.SubReply){return this.service.respond(r,id,b);}
    @Get('absence/:id/document')
    async documentGet(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Res()
    res: Response) { const encoded = await this.service.run(r, async (tx) => (await this.service.absence(tx, r, id)).document); if (!encoded)
        throw new NotFoundException(); const bytes = Buffer.from(decrypt(encoded), 'base64'); res.type('image/png').setHeader('Content-Disposition', 'attachment; filename="yoqlik-hujjati.png"'); res.once('finish', () => bytes.fill(0)); res.once('close', () => bytes.fill(0)); res.send(bytes); }
    @Post('absence/:id/document')
    @UseInterceptors(SubstitutionDocumentLimit, FileInterceptor('file', { limits: { fileSize: 1048576, files: 1, fields: 0, parts: 2, headerPairs: 100 } }))
    document(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @UploadedFile()
    file?: {
        buffer: Buffer;
        size: number;
        originalname: string;
    }) { return this.service.document(r, id, file); }
}
