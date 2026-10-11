import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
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
  MinLength,
} from "class-validator";
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
const Code = () =>
  Transform(({ value }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  );
export class Period {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate!: string;
}
export class NamedPeriod extends Period {
  @Code() @Matches(/^[A-Z0-9][A-Z0-9_-]{0,39}$/) code!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) name!: string;
}
export class SchemeBody extends NamedPeriod {
  @IsUUID() academicYearId!: string;
  @IsUUID() subjectId!: string;
  @IsIn(["INTERNAL_GROUP", "LEVEL_GROUP"]) mode!:
    | "INTERNAL_GROUP"
    | "LEVEL_GROUP";
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  classIds!: string[];
}
export class SchemeUpdate {
  @Code() @Matches(/^[A-Z0-9][A-Z0-9_-]{0,39}$/) code!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) name!: string;
  @IsBoolean() active!: boolean;
  @IsInt() @Min(0) version!: number;
}
export class PlanBody extends Period {
  @IsUUID() classId!: string;
  @IsUUID() subjectId!: string;
  @IsUUID() teacherId!: string;
}
export class CloseBody {
  @IsInt() @Min(0) version!: number;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date!: string;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
export class GroupBody extends NamedPeriod {
  @IsUUID() schemeId!: string;
  @Trim() @IsString() @MaxLength(100) level = "";
  @IsInt() @Min(1) @Max(500) capacity!: number;
  @IsUUID() teacherId!: string;
}
export class GroupUpdate extends SchemeUpdate {
  @Trim() @IsString() @MaxLength(100) level = "";
  @IsInt() @Min(1) @Max(500) capacity!: number;
}
export class TeacherBody extends CloseBody {
  @IsUUID() teacherId!: string;
}
export class MembersBody extends CloseBody {
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  studentIds!: string[];
}
export class MoveBody extends MembersBody {
  @IsUUID() fromGroupId!: string;
  @IsInt() @Min(0) fromVersion!: number;
}
export class ListQuery {
  @IsOptional() @IsUUID() academicYearId?: string;
  @IsOptional() @IsUUID() schemeId?: string;
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional() @IsIn(["true", "false"]) active?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
}
export class SchemeListQuery extends ListQuery {
  @IsOptional() @IsIn(["INTERNAL_GROUP", "LEVEL_GROUP"]) mode?:
    | "INTERNAL_GROUP"
    | "LEVEL_GROUP";
}
export class PlanListQuery extends ListQuery {
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsIn(["WHOLE_CLASS", "INTERNAL_GROUP", "LEVEL_GROUP"]) mode?:
    | "WHOLE_CLASS"
    | "INTERNAL_GROUP"
    | "LEVEL_GROUP";
}
export class SchemeDefaultsBody {
  @IsUUID() academicYearId!: string;
  @IsUUID() subjectId!: string;
  @IsIn(["INTERNAL_GROUP", "LEVEL_GROUP"]) mode!:
    | "INTERNAL_GROUP"
    | "LEVEL_GROUP";
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  classIds!: string[];
}
export class RosterQuery {
  @IsOptional()
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date?: string;
  @IsOptional() @IsIn(["ALL", "UNASSIGNED", "ASSIGNED"]) state:
    | "ALL"
    | "UNASSIGNED"
    | "ASSIGNED" = "ALL";
  @IsOptional() @IsUUID() groupId?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q = "";
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
}
export class TeacherQuery {
  @IsUUID() subjectId!: string;
}
export class HistoryQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
}

export class DeleteGroupBody {
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
export class AvailabilityQuery extends Period {
  @IsOptional() @IsUUID() excludeGroupId?: string;
}
export class GroupExportBody {
  @IsIn(["ALL", "UNASSIGNED", "GROUP"]) scope!: "ALL" | "UNASSIGNED" | "GROUP";
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date!: string;
  @Trim() @IsString() @MaxLength(100) q = "";
  @IsOptional() @IsUUID() groupId?: string;
}
