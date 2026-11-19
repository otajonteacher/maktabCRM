import { Type, Transform } from "class-transformer";
import {
  IsArray,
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
  Min,
  MinLength,
  MaxLength,
  Matches,
  ValidateNested,
  IsISO8601,
} from "class-validator";
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class DisciplineQuery {
  @IsOptional() @IsIn(["true", "false"]) own?: string;
  @IsIn(["PENALTY", "REWARD", "ALL"]) kind = "PENALTY";
  @IsOptional() @IsUUID() termId?: string;
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() criterionId?: string;
  @IsOptional()
  @IsIn(["PENDING", "APPROVED", "REVIEW", "VOID"])
  status?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) category?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @IsOptional() @IsIn(["XLSX", "PDF"]) format?: string;
}
export class DisciplineRules {
  @IsIn(["FIXED", "RANGE"]) pointType = "FIXED";
  @IsInt() @Min(1) @Max(1000) maximum = 1;
  @IsIn(["LIGHT", "MEDIUM", "HEAVY"]) severity = "LIGHT";
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(11)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(11, { each: true })
  grades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ArrayUnique()
  @IsIn(["TEACHER", "HOMEROOM", "DEPUTY", "DIRECTOR"], { each: true })
  givers = ["TEACHER", "HOMEROOM", "DEPUTY", "DIRECTOR"];
  @IsBoolean() noteRequired = true;
  @IsBoolean() evidenceRequired = false;
  @IsBoolean() notify = true;
  @IsBoolean() approval = false;
  @IsInt() @Min(0) @Max(100) daily = 1;
  @IsInt() @Min(0) @Max(1000) monthly = 0;
  @IsIn([
    "NONE",
    "LATE",
    "ABSENT",
    "ATTENDANCE",
    "EXAM",
    "JOURNAL",
    "EXCELLENT",
  ])
  source = "NONE";
  @Trim() @IsString() @MaxLength(200) basis = "";
}
export class DisciplineReason {
  @Trim() @IsString() @MinLength(5) @MaxLength(500) reason!: string;
}
export class DisciplineVersion extends DisciplineReason {
  @IsInt() @Min(0) version!: number;
}
export class DisciplineAppeal extends DisciplineVersion {
  @IsOptional() @IsUUID() evidenceId?: string;
}
export class DisciplineCriterion extends DisciplineVersion {
  @IsOptional() @IsUUID() id?: string;
  @IsIn(["PENALTY", "REWARD"]) kind!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) category!: string;
  @IsInt() @Min(1) @Max(1000) points!: number;
  @IsBoolean() active = true;
  @ValidateNested() @Type(() => DisciplineRules) rules!: DisciplineRules;
}
export class DisciplineBulk extends DisciplineReason {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  ids!: string[];
  @IsIn(["ARCHIVE", "DELETE"]) action!: string;
}
export class DisciplineGive {
  @IsUUID() requestKey!: string;
  @IsUUID() criterionId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  studentIds!: string[];
  @IsUUID() classId!: string;
  @IsOptional() @IsUUID() lessonId?: string;
  @Matches(/^20\d\d-\d\d-\d\d$/) @IsISO8601({ strict: true }) date!: string;
  @IsOptional() @IsInt() @Min(1) @Max(1000) points?: number;
  @Trim() @IsString() @MaxLength(1000) note = "";
  @IsOptional() @IsUUID() evidenceId?: string;
  @IsBoolean() duplicateConfirmed = false;
}
export class DisciplineChange extends DisciplineVersion {
  @IsIn(["APPROVE", "VOID", "EDIT", "KEEP", "CHANGE", "CANCEL"])
  action!: string;
  @IsOptional() @IsInt() @Min(1) @Max(1000) points?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) note?: string;
}
export class DisciplineStep {
  @Matches(/^[a-z][a-z0-9_-]{0,39}$/) key!: string;
  @Trim() @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsInt() @Min(1) @Max(10000) threshold!: number;
  @Trim() @IsString() @MaxLength(250) reward = "";
  @IsBoolean() director = false;
}
export class DisciplineConfig extends DisciplineVersion {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => DisciplineStep)
  actions!: DisciplineStep[];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => DisciplineStep)
  awards!: DisciplineStep[];
}
export class DisciplineTaskChange extends DisciplineVersion {
  @IsIn(["PROPOSED", "APPROVED", "GIVEN", "DONE"]) status!: string;
}
export class DisciplineTaskRef {
  @IsUUID() id!: string;
  @IsInt() @Min(0) version!: number;
}
export class DisciplineTaskBatch extends DisciplineReason {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => DisciplineTaskRef)
  items!: DisciplineTaskRef[];
  @IsIn(["PROPOSED", "APPROVED", "GIVEN", "DONE"]) status!: string;
}
export class DisciplineImportConfirm extends DisciplineReason {
  @IsBoolean() updateExisting = false;
}
export class DisciplineImportQuery {
  @IsIn(["PENALTY", "REWARD"]) kind!: string;
  @IsIn(["CRITERIA", "RECORDS"]) mode!: string;
}
export class DisciplineSuggestion extends DisciplineReason {
  @IsString() @MaxLength(200) sourceKey!: string;
  @IsBoolean() accept!: boolean;
  @IsUUID() requestKey!: string;
  @IsOptional() @IsUUID() termId?: string;
}
export class DisciplinePreferenceBody {
  @IsBoolean() enabled!: boolean;
}
export class DisciplineLessonQuery {
  @Matches(/^20\d\d-\d\d-\d\d$/) @IsISO8601({ strict: true }) date!: string;
  @IsOptional() @IsUUID() classId?: string;
}
