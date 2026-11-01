import { Type, Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
const Trim = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
export class ExamQuery {
    @IsOptional()
    @IsUUID()
    academicYearId?: string;
    @IsOptional()
    @IsUUID()
    termId?: string;
    @IsOptional()
    @IsUUID()
    subjectId?: string;
    @IsOptional()
    @IsIn(['DRAFT', 'PLANNED', 'GRADING', 'APPROVED', 'PUBLISHED', 'CANCELLED','ARCHIVED'])
    status?: string;
    @IsOptional()
    @IsIn(['PAPER', 'ONLINE'])
    mode?: string;
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    q = '';
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(2000)
    page = 1;
}
export class QuestionQuery extends ExamQuery {
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(11)
    grade?: number;
    @IsOptional()
    @IsIn(['EASY', 'MEDIUM', 'HARD'])
    difficulty?: string;
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    topic?: string;
}
export class ExamVersion {
    @IsInt()
    @Min(0)
    version!: number;
}
export class ExamReason extends ExamVersion {
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
export class QuestionBody {
 @IsOptional() @IsIn(['DRAFT','REVIEW','APPROVED','ARCHIVED']) status?:string;
 @IsString() @MaxLength(2000) explanation='';
 @IsArray() @ArrayMaxSize(6) @ArrayUnique() @IsInt({each:true}) @Min(0,{each:true}) @Max(5,{each:true}) answers:number[]=[];
 @IsString() @MaxLength(300) shortAnswer='';
 @IsIn(['TEXT','NUMBER']) answerMode='TEXT';
 @IsOptional() @IsString() @MaxLength(400000) image?:string;

    @IsUUID()
    subjectId!: string;
    @IsInt()
    @Min(1)
    @Max(11)
    grade!: number;
    @Trim()
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    topic!: string;
    @IsIn(['EASY', 'MEDIUM', 'HARD'])
    difficulty!: string;
    @IsIn(['CHOICE', 'MULTI', 'BOOLEAN', 'SHORT', 'WRITTEN'])
    kind!: string;
    @Trim()
    @IsString()
    @MinLength(1)
    @MaxLength(4000)
    text!: string;
    @IsArray()
    @ArrayMaxSize(6)
    @IsString({ each: true })
    @MaxLength(1000, { each: true })
    options!: string[];
    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(5)
    answer?: number;
    @IsInt()
    @Min(1)
    @Max(1000)
    maxPoints!: number;
    @IsBoolean()
    active = true;
    @IsOptional()
    @IsInt()
    @Min(0)
    version?: number;
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
export class ExamScopeBody {
    @IsUUID()
    sourceId!: string;
    @IsOptional()
    @IsUUID()
    journalLessonId?: string;
}
export class ExamBody {
    @IsUUID()
    requestKey!: string;
    @Trim()
    @IsString()
    @MinLength(1)
    @MaxLength(160)
    name!: string;
    @IsIn(['ENTRY', 'INTERIM', 'QUARTER', 'ANNUAL', 'OTHER'])
    kind!: string;
    @IsIn(['PAPER', 'ONLINE'])
    mode!: string;
    @IsUUID()
    academicYearId!: string;
    @IsUUID()
    termId!: string;
    @IsUUID()
    subjectId!: string;
    @IsDateString({ strict: true })
    startsAt!: string;
    @IsDateString({ strict: true })
    endsAt!: string;
    @IsInt()
    @Min(5)
    @Max(360)
    duration!: number;
    @IsOptional()
    @IsUUID()
    roomId?: string;
    @IsOptional()
    @IsUUID()
    invigilatorId?: string;
    @IsInt()
    @Min(0)
    @Max(100)
    passingPercent = 60;
    @IsInt()
    @Min(1)
    @Max(5)
    maximumAttempts = 2;
    @IsIn(['BEST', 'LAST'])
    retakeRule = 'BEST';
    @IsBoolean()
    countInJournal = false;
    @IsIn(['CURRENT', 'CONTROL'])
    assessmentKind = 'CONTROL';
    @Trim()
    @IsString()
    @MaxLength(300)
    conflictReason = '';
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => ExamScopeBody)
    scopes!: ExamScopeBody[];
    @IsOptional()
    @IsInt()
    @Min(0)
    version?: number;
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
export class VariantBody extends ExamVersion {
    @Trim()
    @IsString()
    @MinLength(1)
    @MaxLength(60)
    name!: string;
    @IsArray()
    @ArrayMaxSize(100)
    @ArrayUnique()
    @IsUUID('4', { each: true })
    questionIds: string[] = [];
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(100)
    count?: number;
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(11)
    grade?: number;
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(100)
    topic?: string;
    @IsOptional()
    @IsIn(['EASY', 'MEDIUM', 'HARD'])
    difficulty?: string;
}
export class AnswerBody {
 @IsOptional() @IsArray() @ArrayMaxSize(6) @ArrayUnique() @IsInt({each:true}) @Min(0,{each:true}) @Max(5,{each:true}) choices?:number[];

    @IsUUID()
    questionId!: string;
    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(5)
    choice?: number;
    @IsOptional()
    @IsString()
    @MaxLength(4000)
    text?: string;
}
export class AnswersBody extends ExamVersion {
    @IsArray()
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => AnswerBody)
    answers!: AnswerBody[];
}
export class GradeItem {
    @IsUUID()
    questionId!: string;
    @IsInt()
    @Min(0)
    @Max(1000)
    points!: number;
}
export class GradeBody extends ExamVersion {
    @IsOptional()
    @IsUUID()
    attemptId?: string;
    @IsIn(['GRADED', 'ABSENT'])
    state!: string;
    @IsArray()
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => GradeItem)
    items: GradeItem[] = [];
    @IsOptional()
    @IsInt()
    @Min(0)
    @Max(100000)
    rawScore?: number;
    @Trim()
    @IsString()
    @MaxLength(500)
    note = '';
    @IsOptional()
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason?: string;
}
export class RetakeBody {
    @IsUUID()
    studentId!: string;
    @IsDateString({ strict: true })
    startsAt!: string;
    @IsDateString({ strict: true })
    endsAt!: string;
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
export class ExportBody {
    @IsIn(['QUESTIONS', 'KEY', 'ANSWER_SHEET', 'RESULTS_PDF', 'RESULTS_XLSX'])
    kind!: string;
    @IsOptional()
    @IsUUID()
    variantId?: string;
}
export class ExamLessonQuery {
    @IsUUID()
    sourceId!: string;
    @IsUUID()
    termId!: string;
}
export class AttemptChoiceBody {
    @IsOptional()
    @IsUUID()
    attemptId?: string;
}
