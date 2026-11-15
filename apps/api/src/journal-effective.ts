import { Prisma, LessonSubstitution } from '@prisma/client';
import { sourceSelect, Source } from './journal';
import { dateOnly, nextDate } from './student-rules';
import { iso } from './schedule-effective';
export async function effectiveJournalSource(tx: Prisma.TransactionClient, sid: string, s: Source, date: Date, preloaded?: LessonSubstitution[]) {
    if(await tx.schoolClosure.count({where:{schoolId:sid,startDate:{lte:date},endDate:{gte:date},cancelledAt:null}}))return null;
    const rows = preloaded ?? await tx.lessonSubstitution.findMany({ where: { schoolId: sid, sourceId: s.id, status: { in: ['CONFIRMED', 'COMPLETED'] }, OR: [{ date }, { targetDate: date }] }, take: 10 });
    const c = rows.find(c => c.sourceId === s.id && (iso(c.date) === iso(date) || c.decision === 'MOVE' && iso(c.targetDate) === iso(date)));
    if (!c)
        return { ...s, substitutionId: null as string | null, originalDate: date };
    if (c.teacherResponse === 'PENDING') return null;
    if (c.decision === 'CANCEL' || iso(c.targetDate) !== iso(date))
        return null;
    const teacher = await tx.staffProfile.findFirst({ where: { id: c.teacherId!, schoolId: sid }, select: sourceSelect.teacher.select });
    if (!teacher)
        return null;
    const subject=await tx.subject.findFirst({where:{schoolId:sid,id:c.subjectId},select:{graded:true}});
    const clone = { ...s, teacherId: teacher.id, teacher, room: { name: c.roomName }, slot: { ordinal: c.ordinal, weekday: date.getUTCDay() || 7, startMinute: c.startMinute, endMinute: c.endMinute }, substitutionId: c.id, originalDate: c.date };
    if (clone.plan)
        clone.plan = { ...clone.plan, subjectId: c.subjectId, subject: { name: c.subjectName,graded:subject?.graded??false } };
    if (clone.group)
        clone.group = { ...clone.group, scheme: { ...clone.group.scheme, subjectId: c.subjectId, subject: { name: c.subjectName,graded:subject?.graded??false } } };
    if (c.decision === 'MOVE') {
        clone.startDate = date;
        clone.endDate = nextDate(date);
    }
    return clone;
}
export async function substitutionForJournal(tx: Prisma.TransactionClient, sid: string, sourceId: string, date: Date) { return tx.lessonSubstitution.findFirst({ where: { schoolId: sid, sourceId, targetDate: date, teacherResponse: 'ACCEPTED', status: { in: ['CONFIRMED', 'COMPLETED'] }, decision: { not: 'CANCEL' } } }); }
export async function teacherAbsent(tx:Prisma.TransactionClient,sid:string,teacherId:string,date:Date,ordinal:number,startMinute?:number,endMinute?:number){
 const absences=await tx.teacherAbsence.findMany({where:{schoolId:sid,teacherId,status:'ACTIVE',startDate:{lte:date},endDate:{gte:date}},select:{ordinals:true},take:1001});
 if(absences.some(a=>!a.ordinals.length||a.ordinals.includes(ordinal)))return true;
 if(startMinute===undefined||endMinute===undefined||!absences.length)return false;
 return !!await tx.scheduleLesson.count({where:{schoolId:sid,teacherId,startDate:{lte:date},endDate:{gt:date},slot:{weekday:date.getUTCDay()||7,ordinal:{in:absences.flatMap(a=>a.ordinals)},startMinute:{lt:endMinute},endMinute:{gt:startMinute}}}});
}
