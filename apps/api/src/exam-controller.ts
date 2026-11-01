import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, BadRequestException,UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { Authenticated, AuthRequest } from './security';
import {ExamRoleGuard} from './exam-core';
import { ExamCore } from './exam-core';
import { ExamsService } from './exams';
import { ExamAttempts } from './exam-attempts';
import { ExamExports } from './exam-export';
import { ExamBody, ExamQuery, QuestionQuery, QuestionBody, ExamVersion, ExamReason, VariantBody, AnswersBody, GradeBody, RetakeBody, ExportBody, ExamLessonQuery } from './exam-dto';
@Controller('exams')
@Authenticated()
@UseGuards(ExamRoleGuard)
export class ExamsController {
    constructor(readonly core: ExamCore, readonly service: ExamsService, readonly attempts: ExamAttempts, readonly exports: ExamExports) { }
    @Get('catalog')
    catalog(
    @Req()
    r: AuthRequest) { return this.core.catalog(r); }
    @Get('lesson-options')
    lessons(
    @Req()
    r: AuthRequest,
    @Query()
    q: ExamLessonQuery) { return this.core.lessonOptions(r, q.sourceId, q.termId); }
    @Get('questions')
    questions(
    @Req()
    r: AuthRequest,
    @Query()
    q: QuestionQuery) { return this.core.questions(r, q); }
    @Post('questions')
    createQuestion(
    @Req()
    r: AuthRequest,
    @Body()
    b: QuestionBody) { return this.core.saveQuestion(r, b); }
    @Patch('questions/:id')
    editQuestion(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: QuestionBody) { return this.core.saveQuestion(r, b, id); }
    @Get()
    list(
    @Req()
    r: AuthRequest,
    @Query()
    q: ExamQuery) { return this.service.list(r, q); }
    @Post()
    create(
    @Req()
    r: AuthRequest,
    @Body()
    b: ExamBody) { return this.service.save(r, b); }
    @Patch(':id')
    edit(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExamBody) { return this.service.save(r, b, id); }
    @Get(':id')
    detail(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Query()
    q: ExamQuery) { return this.service.detail(r, id, q); }
    @Post(':id/variants')
    variant(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: VariantBody) { return this.service.variant(r, id, b); }
    @Delete(':id/variants/:variantId')
    deleteVariant(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Param('variantId', new ParseUUIDPipe())
    variantId: string,
    @Body()
    b: ExamReason) { return this.service.deleteVariant(r, id, variantId, b); }
    @Post(':id/preview')
    preview(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExamVersion) { return this.service.preview(r, id, b); }
    @Post(':id/plan')
    plan(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExamReason) { return this.service.plan(r, id, b); }
    @Post(':id/grading')
    grading(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExamReason) { return this.service.openGrading(r, id, b); }
    @Post(':id/approve')
    approve(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExamReason) { return this.service.decide(r, id, 'approve', b); }
    @Post(':id/publish')
    publish(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExamReason) { return this.service.decide(r, id, 'publish', b); }
    @Post(':id/reopen')
    reopen(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExamReason) { return this.service.decide(r, id, 'reopen', b); }
    @Post(':id/cancel')
    cancel(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExamReason) { return this.service.decide(r, id, 'cancel', b); }
    @Post(':id/start')
    start(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: Record<string, never>) { if (Object.keys(b || {}).length)
        throw new BadRequestException(); return this.attempts.start(r, id); }
    @Get(':id/participants/:studentId/history')
    history(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Param('studentId', new ParseUUIDPipe())
    studentId: string) { return this.attempts.history(r, id, studentId); }
    @Get(':id/attempts/:attemptId')
    historical(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Param('attemptId', new ParseUUIDPipe())
    attemptId: string) { return this.attempts.historical(r, id, attemptId); }
    @Post(':id/participants/:studentId/attempt')
    attempt(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Param('studentId', new ParseUUIDPipe())
    studentId: string,
    @Body()
    b: Record<string, never>) { if (Object.keys(b || {}).length)
        throw new BadRequestException(); return this.attempts.get(r, id, studentId); }
    @Post(':id/participants/:studentId/grade')
    grade(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Param('studentId', new ParseUUIDPipe())
    studentId: string,
    @Body()
    b: GradeBody) { return this.attempts.grade(r, id, studentId, b); }
    @Post(':id/retakes')
    retake(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: RetakeBody) { return this.attempts.retake(r, id, b); }
    @Post('attempts/:id/answers')
    answers(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: AnswersBody) { return this.attempts.answers(r, id, b); }
    @Post('attempts/:id/submit')
    submit(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: AnswersBody) { return this.attempts.answers(r, id, b, true); }
    @Post(':id/export')
    async export(
    @Req()
    r: AuthRequest,
    @Param('id', new ParseUUIDPipe())
    id: string,
    @Body()
    b: ExportBody,
    @Res()
    res: Response) { const result = await this.exports.export(r, id, b), clear = () => result.bytes.fill(0); res.once('finish', clear); res.once('close', clear); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Content-Disposition', 'attachment; filename="' + result.filename + '"'); res.type(result.mime).send(result.bytes); }
}
