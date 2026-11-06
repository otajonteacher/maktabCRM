import { Type, Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export const kpiSourceNames = {
  LEARNING: "O‘quvchilar baholari",
  GROWTH: "Oldingi chorakka nisbatan o‘sish",
  PEER_GROWTH: "Parallel sinflarga nisbatan o‘sish",
  EXAM: "E’lon qilingan imtihonlar",
  ATTENDANCE: "Davomatni o‘z vaqtida belgilash",
  JOURNAL: "Jurnalni to‘ldirish",
  SUBSTITUTIONS: "O‘tkazilgan zamenalar",
  POINTS: "Jarima va rag‘bat",
  MANUAL: "Baholovchi rubrikasi",
  LATENESS: "Kechikish · manba ulanmagan",
  SURVEY: "So‘rov · keyingi bosqich",
} as const;
export const kpiSourceReady = (source: string) =>
  !["LATENESS", "SURVEY"].includes(source);
export class KpiReason {
  @Trim() @IsString() @MinLength(5) @MaxLength(1000) reason!: string;
}
export class KpiVersion extends KpiReason {
  @IsInt() @Min(0) version!: number;
}
export class KpiStep {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(-1000) @Max(1000) from!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) percent!: number;
}
export class KpiRubric {
  @IsInt() @Min(1) @Max(10) level!: number;
  @Trim() @IsString() @MinLength(3) @MaxLength(300) description!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) percent!: number;
}
export class KpiCriterionSpec {
  @Matches(/^[a-z][a-z0-9_]{0,59}$/) key!: string;
  @Trim() @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsIn(["AUTO", "MANUAL", "MIXED"]) type = "AUTO";
  @IsIn(Object.keys(kpiSourceNames)) source!: keyof typeof kpiSourceNames;
  @IsIn(["LINEAR", "STEPS", "DEDUCTION", "RUBRIC", "BOOLEAN"]) method =
    "LINEAR";
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) weight!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(-1000) @Max(1000) zero = 0;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(-1000) @Max(1000) target = 100;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100) deduction = 2;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) automaticShare = 50;
  @IsIn(["ACTIVE", "DRAFT", "ARCHIVED"]) status = "ACTIVE";
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => KpiStep)
  steps: KpiStep[] = [];
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => KpiRubric)
  rubric: KpiRubric[] = [];
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(30)
  @IsUUID("all", { each: true })
  subjectIds: string[] = [];
  @Trim() @IsString() @MaxLength(120) position = "";
  @IsBoolean() homeroomOnly = false;
}
export class KpiGroupSpec {
  @Matches(/^[a-z][a-z0-9_]{0,39}$/) key!: string;
  @Trim() @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @Matches(/^#[0-9a-fA-F]{6}$/) color = "#35559c";
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) weight!: number;
  @IsArray()
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => KpiCriterionSpec)
  criteria: KpiCriterionSpec[] = [];
}
export class KpiSettingsSpec {
  @IsNumber() @Min(0) @Max(100) excellent = 90;
  @IsNumber() @Min(0) @Max(100) good = 75;
  @IsNumber() @Min(0) @Max(100) satisfactory = 60;
  @IsNumber() @Min(0) @Max(100) commentHigh = 90;
  @IsNumber() @Min(0) @Max(100) commentLow = 40;
  @IsNumber() @Min(0) @Max(100) conflict = 20;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10) bonusCap = 10;
  @IsInt() @Min(0) @Max(6) probationMonths = 2;
  @IsInt() @Min(1) @Max(100) minimumWorkPercent = 50;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) excellentBonus = 15;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) goodBonus = 7;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) satisfactoryBonus = 0;
}
export class KpiTemplateSpec {
  @Trim() @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsIn(["TEACHER", "OIBDO", "MMIBDO", "ACCOUNTANT", "CASHIER", "OTHER"], {
    each: true,
  })
  staffTypes!: string[];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => KpiGroupSpec)
  groups!: KpiGroupSpec[];
  @ValidateNested() @Type(() => KpiSettingsSpec) settings: KpiSettingsSpec =
    new KpiSettingsSpec();
}
export class KpiTemplateCreate extends KpiReason {
  @IsUUID() effectiveTermId!: string;
  @IsOptional() @Matches(/^[a-z][a-z0-9_]{0,39}$/) templateKey?: string;
  @ValidateNested() @Type(() => KpiTemplateSpec) spec!: KpiTemplateSpec;
}
export class KpiTemplateSave extends KpiVersion {
  @ValidateNested() @Type(() => KpiTemplateSpec) spec!: KpiTemplateSpec;
}
export class KpiStarter extends KpiReason {
  @IsUUID() effectiveTermId!: string;
  @IsIn(["TEACHER", "DEPUTY", "FINANCE", "OTHER", "ALL"]) family = "ALL";
}
export class KpiTemplateCopy extends KpiReason {
  @IsUUID() effectiveTermId!: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
}
export class KpiList {
  @IsOptional() @IsUUID() termId?: string;
  @IsOptional() @IsUUID() cycleId?: string;
  @IsOptional() @IsUUID() staffId?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
export class KpiResultsQuery extends KpiList {
  @IsOptional()
  @IsIn(["TEACHER", "OIBDO", "MMIBDO", "ACCOUNTANT", "CASHIER", "OTHER"])
  staffType?: string;
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional()
  @IsIn(["EXCELLENT", "GOOD", "SATISFACTORY", "LOW", "NOT_EVALUATED"])
  level?: string;
}
export class KpiSalary {
  @IsUUID() staffId!: string;
  @Trim()
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/)
  monthlySalary!: string;
}
export class KpiEstimateBody {
  @IsUUID() cycleId!: string;
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => KpiSalary)
  rates: KpiSalary[] = [];
}
export class KpiCycleCreate extends KpiReason {
  @IsUUID() requestKey!: string;
  @IsUUID() termId!: string;
  @IsUUID() templateVersionId!: string;
  @Trim() @IsString() @MinLength(2) @MaxLength(160) title!: string;
  @Matches(/^(?:20|21)\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  deadline!: string;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(30)
  @IsUUID("all", { each: true })
  approverIds: string[] = [];
}
export class KpiCycleMove extends KpiVersion {
  @IsIn(["COLLECTING", "MANUAL", "REVIEW", "CLOSED", "REOPEN", "PUBLISH"])
  action!: string;
}
export class KpiAssignments extends KpiVersion {
  @IsIn(["REPLACE", "ADD"]) mode = "REPLACE";
  @IsUUID() evaluatorId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  staffIds!: string[];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @ArrayMaxSize(40)
  @Matches(/^[a-z][a-z0-9_]{0,59}$/, { each: true })
  criteria!: string[];
}
export class KpiRatingCell {
  @IsUUID() assignmentId!: string;
  @IsInt() @Min(0) version!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) points!: number;
  @IsOptional() @IsInt() @Min(1) @Max(10) rubricLevel?: number;
  @Trim() @IsString() @MaxLength(1000) comment = "";
}
export class KpiRatingBatch extends KpiReason {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(250)
  @ValidateNested({ each: true })
  @Type(() => KpiRatingCell)
  cells!: KpiRatingCell[];
}
export class KpiResolve extends KpiVersion {
  @IsUUID() staffId!: string;
  @Matches(/^[a-z][a-z0-9_]{0,59}$/) criterionKey!: string;
  @IsIn(["EXCLUDE", "AVERAGE", "OVERRIDE"]) mode!: string;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  percent?: number;
  @Matches(/^[a-f0-9]{64}$/) sourceHash!: string;
}
export class KpiParticipantEdit extends KpiVersion {
  @IsOptional() @IsBoolean() excluded?: boolean;
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10)
  bonus?: number;
}
export class KpiSimulate {
  @ValidateNested() @Type(() => KpiCriterionSpec) criterion!: KpiCriterionSpec;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(-1000) @Max(1000) value!: number;
}
export class KpiAppealBody {
  @Trim() @IsString() @MinLength(5) @MaxLength(1000) body!: string;
}
export class KpiExport extends KpiResultsQuery {
  @IsOptional() @IsUUID() finalId?: string;
  @IsIn(["XLSX", "PDF"]) format = "XLSX";
}
export class KpiAdviceBody extends KpiReason {
  @IsOptional() @IsInt() @Min(1) revision?: number;
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => KpiSalary)
  rates: KpiSalary[] = [];
  @IsUUID() requestKey!: string;
}
export class KpiAdviceDecision extends KpiVersion {
  @IsIn(["ACCEPTED", "REJECTED"]) status!: string;
}
