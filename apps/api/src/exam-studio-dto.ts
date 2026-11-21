import { Type } from "class-transformer";
import {
  IsArray,
  IsDateString,
  Matches,
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  MinLength,
  Min,
  ValidateNested,
} from "class-validator";
import { ExamBody, ExamVersion, QuestionQuery } from "./exam-dto";
export class BankQuery extends QuestionQuery {
  @IsIn(["true", "false"]) forExam = "false";
  @IsOptional()
  @IsIn(["CHOICE", "MULTI", "BOOLEAN", "SHORT", "WRITTEN"])
  kind?: string;
  @IsOptional()
  @IsIn(["DRAFT", "REVIEW", "APPROVED", "ARCHIVED"])
  bankStatus?: string;
}
export class RecipeRow {
  @IsString() @MaxLength(100) topic!: string;
  @IsInt() @Min(0) @Max(100) easy = 0;
  @IsInt() @Min(0) @Max(100) medium = 0;
  @IsInt() @Min(0) @Max(100) hard = 0;
}
export class StudioDraft extends ExamBody {
  @IsOptional() @IsDateString({strict:true}) gradingDeadline?:string;
  @IsIn(["CONTROL", "QUARTER", "FINAL", "PRACTICE", "LEVEL"]) purpose =
    "CONTROL";
  @IsIn(["AUTO", "MANUAL", "NONE"]) selection = "AUTO";
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  questionIds: string[] = [];
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => RecipeRow)
  recipe: RecipeRow[] = [];
  @IsOptional() @IsInt() @Min(1) @Max(11) grade?: number;
  @IsInt() @Min(1) @Max(1000) pointsPerQuestion = 5;
  @IsBoolean() shuffleQuestions = true;
  @IsBoolean() shuffleOptions = true;
  @IsBoolean() trackFocus = false;
  @IsInt() @Min(0) @Max(120) lateMinutes = 0;
  @IsIn(["IMMEDIATE", "PUBLISHED", "HIDDEN"]) visibility = "PUBLISHED";
  @IsBoolean() publishNow = false;
}
export class StudioList extends BankQuery {
  @IsOptional()
  @IsIn(["RUNNING", "PLANNED", "DRAFT", "GRADING", "PUBLISHED"])
  listState?: string;
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional()
  @IsIn(["CONTROL", "QUARTER", "FINAL", "PRACTICE", "LEVEL"])
  purpose?: string;
  @IsIn(["ALL", "TODAY", "PLANNED", "GRADING", "PUBLISHED", "RESULTS"]) tab =
    "ALL";
}
export class BankDecision extends ExamVersion {
  @IsIn(["APPROVED", "ARCHIVED", "REVIEW"]) status!: string;
  @IsString() @MaxLength(300) reason = "Savol holati yangilandi";
}
export class BankLeader {
  @IsUUID() staffId!: string;
  @IsUUID() subjectId!: string;
}
export class PolicyInput {
  @IsInt() @Min(0) version!: number;
  @IsBoolean() requireApproval = true;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => BankLeader)
  leaders?: BankLeader[];
}

export class QueueGrade extends ExamVersion {
  @IsUUID() attemptId!: string;
  @IsUUID() questionId!: string;
  @IsInt() @Min(0) @Max(1000) points!: number;
  @IsString() @MaxLength(300) reason = "";
}
export class TransferLevel {
  @IsUUID() schemeId!: string;
  @IsString() @MaxLength(10) date!: string;
}
export class ImportConfirm {
  @IsUUID() previewId!: string;
}
export class TopicInput {
  @IsUUID() subjectId!: string;
  @IsInt() @Min(1) @Max(11) grade!: number;
  @IsString() @MaxLength(100) topic!: string;
}
export class QuestionBatchItem {
  @IsIn(["CHOICE", "MULTI", "BOOLEAN", "SHORT", "WRITTEN"]) kind!: string;
  @IsString() @MinLength(1) @MaxLength(4000) text!: string;
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  options!: string[];
  @IsOptional() @IsInt() @Min(0) @Max(5) answer?: number;
  @IsArray()
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(5, { each: true })
  answers: number[] = [];
  @IsString() @MaxLength(300) shortAnswer = "";
  @IsIn(["TEXT", "NUMBER"]) answerMode = "TEXT";
  @IsIn(["EASY", "MEDIUM", "HARD"]) difficulty!: string;
  @IsInt() @Min(1) @Max(1000) maxPoints!: number;
  @IsString() @MaxLength(2000) explanation = "";
  @IsOptional() @IsString() @MaxLength(400000) image?: string;
}
export class QuestionBatch extends TopicInput {
  @IsUUID() requestKey!: string;
  @IsIn(["DRAFT", "REVIEW"]) status = "DRAFT";
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuestionBatchItem)
  questions!: QuestionBatchItem[];
}
export class StudioUpdate extends StudioDraft {
  @IsInt() @Min(0) version = -1;
}

export class BankExportQuery extends BankQuery {
  @IsIn(["xlsx", "docx"]) format = "xlsx";
  @IsIn(["true", "false"]) template = "false";
}

export class StudioCalendar extends StudioList {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month!: string;
}
