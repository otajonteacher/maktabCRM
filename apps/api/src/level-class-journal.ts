import { Body, Controller, Get, Post, Req, Param, ParseUUIDPipe, Injectable, NotFoundException, HttpCode } from '@nestjs/common';
import { IsUUID } from 'class-validator';
import { AuthRequest, Authenticated } from './security';
import { JournalService } from './journal';
import { SettingsError } from './settings-rules';
import { nextDate } from './student-rules';
export class ClassLevelQuery {
    @IsUUID()
    classId!: string;
}
@Injectable()
export class LevelClassJournalService {
    constructor(private journal: JournalService) { }
    classes(r: AuthRequest, termId: string) { return this.journal.read(r, async (tx) => { const access = await this.journal.access(tx, r), term = await this.journal.term(tx, r, termId); return { items: await tx.schoolClass.findMany({ where: { schoolId: r.actor.schoolId, academicYearId: term.academicYearId, ...access.staffId ? { homeroomTeacherId: access.staffId } : {} }, orderBy: [{ grade: 'asc' }, { label: 'asc' }], take: 501, select: { id: true, code: true } }) }; }); }
    grid(r: AuthRequest, termId: string, b: ClassLevelQuery) {
        return this.journal.read(r, async (tx) => {
            const access = await this.journal.access(tx, r), term = await this.journal.term(tx, r, termId), sid = r.actor.schoolId;
            const c = await tx.schoolClass.findFirst({ where: { id: b.classId, schoolId: sid, academicYearId: term.academicYearId, ...access.staffId ? { homeroomTeacherId: access.staffId } : {} }, select: { id: true, code: true } });
            if (!c)
                throw new NotFoundException();
            const enrollments = await tx.classEnrollment.findMany({ where: { schoolId: sid, classId: c.id, startDate: { lte: term.endDate }, endDate: { gt: term.startDate } }, take: 501, select: { studentId: true } });
            if (enrollments.length > 500)
                throw new SettingsError('Sinf hajmi chegaradan oshdi.', 413);
            const students = await tx.student.findMany({ where: { schoolId: sid, id: { in: enrollments.map(e => e.studentId) } }, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }], select: { id: true, lastName: true, firstName: true, studentNo: true } });
            const participants = await tx.journalParticipant.findMany({ where: { schoolId: sid, classId: c.id, studentId: { in: students.map(s => s.id) } }, take: 50001, select: { lessonId: true, studentId: true } });
            if (participants.length > 50000)
                throw new SettingsError('Jurnal hajmi chegaradan oshdi.', 413);
            const columns = await tx.journalLesson.findMany({ where: { schoolId: sid, termId: term.id, mode: 'LEVEL_GROUP', cancelled: false, id: { in: [...new Set(participants.map(p => p.lessonId))] }, date: { gte: term.startDate, lt: nextDate(term.endDate) } }, orderBy: [{ date: 'asc' }, { ordinal: 'asc' }], take: 1001, select: { id: true, date: true, subjectName: true, scopeName: true } });
            if (columns.length > 1000)
                throw new SettingsError('Jurnal hajmi chegaradan oshdi.', 413);
            const allowed = new Set(participants.map(p => p.lessonId + ':' + p.studentId));
            const marks = await tx.journalMark.findMany({ where: { schoolId: sid, lessonId: { in: columns.map(c => c.id) }, studentId: { in: students.map(s => s.id) }, status: 'SCORED', score: { not: null } }, take: 50001, select: { lessonId: true, studentId: true, score: true } });
            if (marks.length > 50000)
                throw new SettingsError('Baho hajmi chegaradan oshdi.', 413);
            return { schoolClass: c, students, columns: columns.map(c => ({ ...c, date: c.date.toISOString().slice(0, 10) })), marks: marks.filter(m => allowed.has(m.lessonId + ':' + m.studentId)), readonly: true };
        });
    }
}
@Controller('level-class-journal')
@Authenticated()
export class LevelClassJournalController {
    constructor(private s: LevelClassJournalService) { }
    @Get(':termId/classes')
    classes(
    @Req()
    r: AuthRequest,
    @Param('termId', new ParseUUIDPipe())
    id: string) { return this.s.classes(r, id); }
    @Post(':termId/grid')
    @HttpCode(200)
    grid(
    @Req()
    r: AuthRequest,
    @Param('termId', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ClassLevelQuery) { return this.s.grid(r, id, b); }
}
