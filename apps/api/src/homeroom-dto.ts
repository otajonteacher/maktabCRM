import { Transform } from "class-transformer";
import {
  IsOptional,
  IsUUID,
  IsString,
  IsIn,
  MaxLength,
  MinLength,
  IsISO8601,
  Matches,
  IsInt,
  Min,
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  IsBoolean,
} from "class-validator";
export class HomeroomQuery {
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional() @IsUUID() termId?: string;
  @IsOptional()
  @Matches(/^20\d\d-\d\d-\d\d$/)
  @IsISO8601({ strict: true })
  date?: string;
}
export class HomeroomEntryInput {
  @IsUUID() classId!: string;
  @IsUUID() studentId!: string;
  @IsUUID() requestKey!: string;
  @IsIn(["NOTE", "PLAN", "APPEAL", "TASK_STEP", "TASK_DONE"]) kind!: string;
  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @IsInt() @Min(0) version?: number;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  text!: string;
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsIn(["notified", "conversation", "meeting"], { each: true })
  steps: string[] = [];
  @IsOptional() @IsISO8601({ strict: true }) meetingAt?: string;
  @IsString() @MaxLength(200) participants = "";
  @IsBoolean() notifyDeputy = false;
}

export class HomeroomMetaQuery {}

export class HomeroomExportQuery extends HomeroomQuery {
  @IsIn(["xlsx", "pdf"]) format!: string;
  @IsIn([
    "panel",
    "students",
    "attendance",
    "grades",
    "discipline",
    "parents",
    "tasks",
    "certificates",
  ])
  section!: string;
}
