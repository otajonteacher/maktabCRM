import { Type, Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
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
import { StaffDirectoryFilter, staffTypes } from "./staff-directory";
import { UserReason, AdminProof, UserVersion } from "./users-dto";
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class StaffAccountsQuery extends StaffDirectoryFilter {
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @Type(() => Number) @IsIn([25, 50, 75, 100]) limit = 25;
  @IsOptional()
  @IsIn(["TEACHER", "DEPUTY", "ACCOUNTANT", "CASHIER", "LIMITED", "ADMIN"])
  cabinetRole?: string;
  @IsOptional()
  @IsIn(["ALL", "PENDING", "EXPIRED", "BLOCKED", "ACTIVE", "NONE", "LOCKED"])
  state?: string;
  @IsOptional() @IsIn(["NEVER", "STALE"]) lastLogin?: string;
}
export class StaffAccountReport extends StaffAccountsQuery {
  @IsIn(["XLSX", "PDF"]) format = "XLSX";
}
export class StaffBulkAction extends UserReason {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID("all", { each: true })
  ids!: string[];
  @IsIn(["RESET", "BLOCK", "UNBLOCK", "REVOKE", "REMIND"]) action!: string;
  @IsUUID() requestKey!: string;
  @IsOptional() @IsString() @MaxLength(128) currentPassword?: string;
  @IsOptional() @Matches(/^\d{6}$/) code?: string;
}
export class BirthdayQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(31) day?: number;
  @IsOptional()
  @Matches(/^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/)
  month?: string;
  @IsOptional()
  @IsIn(["UPCOMING", "MONTH", "JUBILEE", "MISSING", "YEAR"])
  view?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
export class BirthdayExport extends BirthdayQuery {
  @IsIn(["XLSX", "ICS"]) format = "XLSX";
}
export class StaffGreeting extends UserReason {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  ids!: string[];
  @IsIn(["SMS", "TELEGRAM", "BOTH"]) channel = "SMS";
  @Trim() @IsString() @MinLength(10) @MaxLength(1000) template!: string;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  scheduledLocal?: string;
  @IsUUID() requestKey!: string;
}
export class BirthdayPolicyBody {
  @IsInt() @Min(0) version!: number;
  @IsBoolean() enabled = false;
  @IsIn(["SMS", "TELEGRAM", "BOTH"]) channel = "SMS";
  @IsInt() @Min(0) @Max(1439) minute = 480;
  @IsIn(["ALL", "TEACHERS", "TYPES"]) scope = "ALL";
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(6)
  @IsIn(Object.keys(staffTypes), { each: true })
  staffTypes: string[] = [];
  @Trim() @IsString() @MinLength(10) @MaxLength(1000) template!: string;
  @IsBoolean() jubileeEnabled = true;
  @Trim() @IsString() @MinLength(10) @MaxLength(1000) jubileeTemplate!: string;
  @IsBoolean() skipHidden = true;
  @IsBoolean() retirementEnabled = false;
  @IsOptional() @IsInt() @Min(18) @Max(100) retirementAge?: number | null;
  @IsBoolean() blockOnLeave = false;
  @IsBoolean() passwordReminder = true;
}
export class OwnStaffPrivacy {
  @IsBoolean() hidden!: boolean;
}
