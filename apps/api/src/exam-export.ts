import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthRequest } from './security';
import { ExamCore } from './exam-core';
import { ExamsService, ExamResultRow } from './exams';
import { ExportBody } from './exam-dto';
import { ExamQuestionSnapshot, examFail, examStamp } from './exam-rules';
import { examPdf } from './finance-pdf';
import { workbookParts, worksheet, XLSX_MIME } from './xlsx-workbook';
import { zipParts } from './teacher-xlsx';
@Injectable()
export class ExamExports {
    private active = new Set<string>();
    constructor(readonly core: ExamCore, readonly exams: ExamsService) { }
    async export(r: AuthRequest, id: string, b: ExportBody) {
        if (this.active.has(r.actor.id) || this.active.size >= 2)
            examFail('Eksport band. Biroz kuting.', 429);
        this.active.add(r.actor.id);
        let bytes: Buffer | undefined;
        try {
            return await this.core.journal.transaction(r, async (tx) => {
                const a = await this.core.access(tx, r), e = await this.core.exam(tx, r, id, a), school = await tx.school.findUniqueOrThrow({ where: { id: r.actor.schoolId }, select: { name: true } });
                const privacy=r.permissions?.find(g=>g.module==='exams');if(b.kind.startsWith('RESULTS_')&&privacy?.delegated&&privacy.fields.grade!=='VISIBLE')throw new ForbiddenException('Baho maydonini ko‘rish uchun alohida ruxsat kerak.');
                let rows: ExamResultRow[] = [], lines = [school.name, e.name, examStamp(e.startsAt) + ' · ' + (e.mode === 'ONLINE' ? 'Onlayn' : 'Qog‘ozda')], mime = 'application/pdf', ext = 'pdf';
                if (['QUESTIONS', 'KEY', 'ANSWER_SHEET'].includes(b.kind)) {
                    if (!a.manage && !a.staffId)
                        throw new ForbiddenException();
                    if (b.kind === 'KEY' && !a.manage)
                        throw new ForbiddenException();
                    if (!b.variantId)
                        examFail('Savol variantini tanlang.', 400);
                    const v = await tx.examVariant.findFirst({ where: { id: b.variantId, examId: id, schoolId: r.actor.schoolId } });
                    if (!v)
                        throw new NotFoundException();
                    const questions = v.questions as unknown as ExamQuestionSnapshot[];
                    lines.push(v.name + ' · Maksimal ball: ' + v.maxPoints, 'Ism-familiya: _____________________________________', 'Sinf/guruh: ______________  Sana: ______________');
                    for (let i = 0; i < questions.length; i++) {
                        const q = questions[i];
                        if (b.kind === 'KEY')
                            lines.push((i + 1) + '. ' + (['CHOICE','BOOLEAN'].includes(q.kind) ? String.fromCharCode(65 + (q.answer ?? 0)) : q.kind==='MULTI'?(q.answerData as number[]).map(n=>String.fromCharCode(65+n)).join(', '):q.kind==='SHORT'?(q.answerData as {value:string}).value:'O‘qituvchi baholaydi') + ' · ' + q.maxPoints + ' ball');
                        else if (b.kind === 'ANSWER_SHEET') {
                            lines.push((i + 1) + '. ' + (q.options.length ? q.options.map((_, n) => String.fromCharCode(65 + n) + ' [  ]').join('   ') : '__________________________________________________'));
                            if (q.kind === 'WRITTEN')
                                lines.push('__________________________________________________', '__________________________________________________');
                        }
                        else {
                            lines.push('', (i + 1) + '. ' + q.text + ' (' + q.maxPoints + ' ball)');
                            if (q.options.length)
                                lines.push(...q.options.map((o, n) => String.fromCharCode(65 + n) + ') ' + o));
                            else
                                lines.push('__________________________________________________');
                        }
                    }
                }
                else {
                    if (a.staffId && !a.subjects.includes(e.subjectId))
                        throw new ForbiddenException();
                    if (a.manage || a.staffId) {
                        const scopes = a.manage ? undefined : (await tx.examScope.findMany({ where: { schoolId: r.actor.schoolId, examId: id, teacherId: a.staffId! }, select: { id: true } })).map(s => s.id);
                        if (scopes && !scopes.length)
                            throw new ForbiddenException();
                        rows = await this.exams.resultRows(tx, e, scopes);
                    }
                    else {
                        if((e.settings as any)?.visibility==='HIDDEN')throw new ForbiddenException();
                        const publication = await tx.examDecision.findFirst({ where: { schoolId: r.actor.schoolId, examId: id, kind: 'PUBLISHED' }, orderBy: { revision: 'desc' } });
                        rows = (e.settings as any)?.visibility==='IMMEDIATE'?(await this.exams.resultRows(tx,e)).filter(row=>a.studentIds.includes(row.studentId)&&row.state==='GRADED'):((publication?.snapshot || []) as unknown as ExamResultRow[]).filter(row => a.studentIds.includes(row.studentId));
                    }
                    if (b.kind === 'RESULTS_XLSX') {
                        const data = [['Sinf', 'O‘quvchi raqami', 'O‘quvchi', 'Holat', 'Urinish', 'Ball', 'Foiz'], ...rows.map(row => [row.classCode, row.studentNo, row.studentName, row.state, row.number === null ? '' : String(row.number), row.rawScore === null ? '' : String(row.rawScore), row.percent === null ? '' : String(row.percent)])];
                        const parts = workbookParts([{ name: 'Natijalar', xml: worksheet(data, [12, 20, 40, 20, 12, 12, 12], 5 * 1024 * 1024) }]);
                        bytes = await zipParts(parts);
                        mime = XLSX_MIME;
                        ext = 'xlsx';
                    }
                    else
                        for (const row of rows)
                            lines.push([row.classCode, row.studentNo, row.studentName, row.state, row.percent === null ? '—' : row.percent + '%', row.number ? 'Urinish: ' + row.number : ''].join(' · '));
                }
                if (!bytes)
                    try {
                        bytes = await examPdf(lines);
                    }
                    catch (error) {
                        if (error instanceof RangeError)
                            examFail('PDF juda katta. Savol matnini ixchamlang yoki natijani Excel orqali oling.', 400);
                        throw error;
                    }
                if (bytes.length > 10 * 1024 * 1024)
                    examFail('Eksport hajmi chegaradan oshdi.', 400);
                await this.core.record(tx, r, 'EXAM_EXPORT_PREPARED', id, { kind: b.kind, variantId: b.variantId || null, rows: rows.length });
                return { bytes, mime, filename: 'imtihon-' + b.kind.toLowerCase() + '.' + ext };
            });
        }
        catch (error) {
            bytes?.fill(0);
            throw error;
        }
        finally {
            this.active.delete(r.actor.id);
        }
    }
}
