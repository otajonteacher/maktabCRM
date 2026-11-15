import { Prisma } from '@prisma/client';
import { SettingsError } from './settings-rules';
import { dateOnly, nextDate } from './student-rules';
export const datedSourceSelect = { id: true, schoolId: true, seriesId: true, teacherId: true, roomId: true, termId: true, planId: true, groupId: true, startDate: true, endDate: true, version: true,
    slot: { select: { ordinal: true, weekday: true, startMinute: true, endMinute: true } }, teacher: { select: { id: true, firstName: true, lastName: true, userId: true } }, room: { select: { id: true, code: true, name: true, type: true, capacity: true } },
    plan: { select: { id: true, classId: true, startDate:true,endDate:true, subjectId: true, subject: { select: { name: true } }, schoolClass: { select: { id: true, code: true, grade: true, capacity: true, shift: true, homeroomTeacherId: true } } } },
    group: { select: { id: true, name: true, capacity: true, active:true,startDate:true,endDate:true, scheme: { select: { id: true, subjectId: true, mode: true, academicYearId: true, subject: { select: { name: true } }, plans: { select: { classId: true, schoolClass: { select: { id: true, code: true, grade: true, capacity: true, shift: true, homeroomTeacherId: true } } } } } } } } } as const;
export type DatedSource = Prisma.ScheduleLessonGetPayload<{
    select: typeof datedSourceSelect;
}>;
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const shortName = (p: {
    firstName: string;
    lastName: string;
}) => p.lastName + ' ' + p.firstName.slice(0, 1) + '.';
export const subClasses = (s:DatedSource)=>[...new Map((s.plan?[s.plan.schoolClass]:s.group!.scheme.plans.map(p=>p.schoolClass)).map(c=>[c.id,c])).values()].sort((a,b)=>a.grade-b.grade||a.code.localeCompare(b.code)||a.id.localeCompare(b.id));
export const subSubject = (s: DatedSource) => s.plan?.subjectId ?? s.group!.scheme.subjectId;
export const subSubjectName = (s: DatedSource) => s.plan?.subject.name ?? s.group!.scheme.subject.name;
export const subScope = (s: DatedSource) => subClasses(s).map(c => c.code).join(', ') + (s.group ? ' · ' + s.group.name : '');
export const overlap = (a: {
    startMinute: number;
    endMinute: number;
}, b: {
    startMinute: number;
    endMinute: number;
}) => a.startMinute < b.endMinute && b.startMinute < a.endMinute;
export type Occurrence = {
    source: DatedSource;
    date: string;
    ordinal: number;
    startMinute: number;
    endMinute: number;
    teacherId: string;
    teacher: string;
    subjectId: string;
    subject: string;
    roomId: string;
    room: string;
    classes: ReturnType<typeof subClasses>;
    substitutionId: string | null;
    status: string;
    originalDate: string;
    cancelled:boolean;
};
export async function effectiveDay(tx: Prisma.TransactionClient, sid: string, date: string, includeDrafts = false,includeCancelled=false): Promise<Occurrence[]> {
    if(await tx.schoolClosure.count({where:{schoolId:sid,startDate:{lte:dateOnly(date)},endDate:{gte:dateOnly(date)},cancelledAt:null}}))return [];
    const day = dateOnly(date), weekday = day.getUTCDay() || 7;
    const [sources, changes] = await Promise.all([
        tx.scheduleLesson.findMany({ where: { schoolId: sid, startDate: { lte: day }, endDate: { gt: day }, slot: { weekday } }, select: datedSourceSelect, take: 5001 }),
        tx.lessonSubstitution.findMany({ where: { schoolId: sid, status: { in: includeDrafts ? ['DRAFT', 'CONFIRMED', 'COMPLETED'] : ['CONFIRMED', 'COMPLETED'] }, OR: [{ date: day }, { targetDate: day }] }, take: 5001 })
    ]);
    if (sources.length > 5000 || changes.length > 5000)
        throw new SettingsError('Bir kunlik jadval chegarasi oshdi.', 413);
    const incoming = changes.filter(c => iso(c.targetDate) === date && iso(c.date) !== date && c.decision === 'MOVE');
    const incomingSources = incoming.length ? await tx.scheduleLesson.findMany({ where: { schoolId: sid, id: { in: incoming.map(c => c.sourceId) } }, select: datedSourceSelect, take: 5001 }) : [];
    const result: Occurrence[] = [];
    for (const s of [...sources, ...incomingSources]) {
        const change = changes.find(c => c.sourceId === s.id && (iso(c.date) === date || c.decision === 'MOVE' && iso(c.targetDate) === date));
        if (change?.teacherResponse === 'PENDING' && !includeDrafts) continue;
        if (change && (change.decision === 'CANCEL'&&!includeCancelled || iso(change.targetDate) !== date))
            continue;
        result.push({ cancelled:change?.decision==='CANCEL', source: s, date, ordinal: change?.ordinal ?? s.slot.ordinal, startMinute: change?.startMinute ?? s.slot.startMinute, endMinute: change?.endMinute ?? s.slot.endMinute, teacherId: change?.teacherId ?? s.teacherId, teacher: change?.teacherName ?? shortName(s.teacher), subjectId: change?.subjectId ?? subSubject(s), subject: change?.subjectName ?? subSubjectName(s), roomId: change?.roomId ?? s.roomId, room: change?.roomName ?? s.room.code, classes: subClasses(s), substitutionId: change?.id ?? null, status: change?.status ?? 'BASE', originalDate: change ? iso(change.date) : date });
    }
    return result;
}
export async function affectedLessons(tx: Prisma.TransactionClient, sid: string, a: {
    teacherId: string;
    startDate: Date;
    endDate: Date;
    ordinals: number[];
}) {
    if (a.endDate < a.startDate || a.endDate.getTime() - a.startDate.getTime() > 92 * 86400000)
        throw new SettingsError('Sana oralig‘i 93 kundan oshmasin.');
    const sources = await tx.scheduleLesson.findMany({ where: { schoolId: sid, teacherId: a.teacherId, startDate: { lte: a.endDate }, endDate: { gt: a.startDate } }, select: datedSourceSelect, take: 5001 });
    if (sources.length > 5000)
        throw new SettingsError('Davrni qisqartiring.', 413);
    const closures=await tx.schoolClosure.findMany({where:{schoolId:sid,startDate:{lte:a.endDate},endDate:{gte:a.startDate},cancelledAt:null},select:{startDate:true,endDate:true},take:100});
    const rows: {
        date: string;
        source: DatedSource;
    }[] = [];
    for (let day = new Date(a.startDate); day <= a.endDate; day = nextDate(day))
        for (const source of sources)
            if (!closures.some(c=>c.startDate<=day&&c.endDate>=day) && source.startDate <= day && source.endDate > day && source.slot.weekday === (day.getUTCDay() || 7) && (!a.ordinals.length || a.ordinals.includes(source.slot.ordinal))) {
                rows.push({ date: iso(day), source });
                if (rows.length > 2000)
                    throw new SettingsError('Ta’sirlangan darslar 2000 tadan oshdi. Davrni qisqartiring.', 413);
            }
    return rows;
}
