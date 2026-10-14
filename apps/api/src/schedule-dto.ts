import { Type, Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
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
import { ClassShift } from "@prisma/client";
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class ScheduleRange {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate!: string;
}
export class SlotBody {
  @IsInt() @Min(1) @Max(6) weekday!: number;
  @IsInt() @Min(1) @Max(30) ordinal!: number;
  @IsInt() @Min(0) @Max(1439) startMinute!: number;
  @IsInt() @Min(1) @Max(1440) endMinute!: number;
}
export class BellBody extends ScheduleRange {
  @IsUUID() academicYearId!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) name!: string;
  @IsEnum(ClassShift) shift!: ClassShift;
  @IsIn([5, 6]) weekDays!: number;
  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  classIds: string[] = [];
  @ArrayMinSize(5)
  @ArrayMaxSize(180)
  @ValidateNested({ each: true })
  @Type(() => SlotBody)
  slots!: SlotBody[];
}
export class BellRevision extends BellBody {
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
export class LessonBody extends ScheduleRange {
  @IsUUID() termId!: string;
  @IsUUID() slotId!: string;
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @IsUUID() groupId?: string;
  @IsUUID() roomId!: string;
}
export class LessonRevision extends LessonBody {
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
export class EndLesson {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date!: string;
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
export class RemoveBell {
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
export class ScheduleQuery {
  @IsUUID() academicYearId!: string;
  @IsOptional() @IsEnum(ClassShift) shift?: ClassShift;
}
export class WeekQuery extends ScheduleQuery {
  @IsOptional() @IsUUID() termId?: string;
  @IsOptional() @IsIn(["1"]) legacy?: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date!: string;
  @IsIn(["CLASS", "TEACHER", "ROOM"]) view: "CLASS" | "TEACHER" | "ROOM" =
    "CLASS";
  @IsOptional() @IsUUID() targetId?: string;
}
export class ChoicesQuery extends ScheduleRange {
  @IsUUID() termId!: string;
  @IsUUID() scheduleId!: string;
}
export class HistoryQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(1000) page = 1;
}

export class QuarterCopyBody {
  @IsUUID() sourceTermId!: string;
  @IsUUID() targetTermId!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  sourceDate!: string;
}
export class QuarterCopyConfirm extends QuarterCopyBody {
  @Matches(/^[a-f0-9]{64}$/) fingerprint!: string;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
