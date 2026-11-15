import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
export class AttendanceDay {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date!: string;
}
export class AttendanceQuery extends AttendanceDay {
  @IsOptional() @IsUUID() classId?: string;
}
export class AttendanceLesson extends AttendanceDay {
  @IsUUID() sourceId!: string;
}
export class AttendanceMark {
  @IsUUID() studentId!: string;
  @IsIn(["PRESENT", "LATE", "ABSENT", "EXCUSED", "UNKNOWN"]) status!: string;
  @IsOptional() @IsInt() @Min(1) @Max(300) minutes?: number;
  @IsOptional()
  @IsIn(["ILLNESS", "FAMILY", "COMPETITION", "OTHER"])
  excuse?: string;
  @IsString() @MaxLength(300) note = "";
}
export class AttendanceSave extends AttendanceLesson {
  @IsInt() @Min(0) version!: number;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique((x: AttendanceMark) => x.studentId)
  @ValidateNested({ each: true })
  @Type(() => AttendanceMark)
  rows!: AttendanceMark[];
  @IsBoolean() finalize = false;
  @IsString() @MaxLength(500) reason = "";
}
export class AttendanceMonth {
  @IsUUID() classId!: string;
  @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month!: string;
}
export class AttendanceExcuse extends AttendanceDay {
  @IsUUID() studentId!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate!: string;
  @IsIn(["ILLNESS", "FAMILY", "COMPETITION", "OTHER"]) reason!: string;
  @IsString() @MaxLength(300) note = "";
  @IsBoolean() application = false;
}
export class AttendanceVoid {
  @IsUUID() id!: string;
  @IsInt() @Min(0) version!: number;
  @IsString() @MaxLength(500) reason!: string;
}
export class AttendanceRemind extends AttendanceDay {
  @IsOptional() @IsUUID() sourceId?: string;
}

export class AttendanceEmpty {}
export class AttendanceClosure extends AttendanceDay {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate!: string;
  @IsString() @MaxLength(150) reason!: string;
}

// A journal click updates exactly one pupil; ownership and the attendance window still apply.
export class AttendanceQuick extends AttendanceLesson {
  @IsUUID() studentId!: string;
  @IsIn(["PRESENT", "ABSENT"]) status!: string;
  @IsInt() @Min(0) version!: number;
  @IsString() @MaxLength(500) reason = "";
}
