import { pagePermissionKeys } from "./operational-page-permissions";
import { Type, Transform } from "class-transformer";
import {
  ArrayMaxSize,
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
  ValidateNested,
} from "class-validator";
import { financePermissionKeys } from "./finance-page-permissions";
import { securityModules, securityFields } from "./security-catalog";
export class SecurityQuery {
  @IsOptional() @IsString() @MaxLength(35) tab?: string;
  @IsOptional() @IsString() @MaxLength(80) search?: string;
  @IsOptional() @IsIn(["on", "off"]) mfa?: string;
  @IsOptional() @IsString() @MaxLength(35) role?: string;
  @IsOptional()
  @IsIn(["ACTIVE", "BLOCKED", "PENDING", "ENABLED", "DISABLED"])
  state?: string;
  @IsOptional() @IsIn(["XLSX", "PDF"]) format?: string;
  @IsOptional() @IsString() @MaxLength(45) entity?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(20000) page = 1;
}
export class SecurityReason {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;
}
export class SecurityVersion extends SecurityReason {
  @IsInt() @Min(0) version!: number;
}
export class SecurityPolicyBody extends SecurityVersion {
  @IsInt() @Min(15) @Max(90) idleMinutes!: number;
  @IsInt() @Min(5) @Max(15) financeIdleMinutes!: number;
  @IsInt() @Min(1) @Max(20) absoluteHours!: number;
  @IsInt() @Min(1) @Max(2) maxSessions!: number;
  @IsIn(["PROFILE", "BLOCK"]) leaveMode = "PROFILE";
  @IsBoolean() teacherMfa!: boolean;
  @IsBoolean() watermark!: boolean;
}
export class SecurityRoleBody extends SecurityReason {
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @IsOptional() @IsUUID() copyId?: string;
  @IsBoolean() readOnly = true;
  @IsBoolean() mfa = true;
}
export class SecurityGrantBody {
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(financePermissionKeys.length)
  @IsIn(financePermissionKeys, { each: true }) financePermissions?: string[];
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(pagePermissionKeys.length)
  @IsIn(pagePermissionKeys, { each: true }) pagePermissions?: string[];
  @IsIn(Object.keys(securityModules)) module!: string;
  @IsBoolean() read!: boolean;
  @IsBoolean() create!: boolean;
  @IsBoolean() update!: boolean;
  @IsBoolean() archive!: boolean;
  @IsBoolean() approve!: boolean;
  @IsBoolean() export!: boolean;
  @IsIn([
    "NONE",
    "OWN",
    "ASSIGNED",
    "ALL",
    "FINANCE",
    "OWN_CASH",
    "ACCOUNTS",
    "SECURITY",
    "CHILDREN",
  ])
  scope!: string;
}
export class SecurityGrantsBody extends SecurityVersion {
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => SecurityGrantBody)
  grants!: SecurityGrantBody[];
}
export class SecurityFieldBody extends SecurityVersion {
  @IsIn(Object.keys(securityFields)) field!: string;
  @IsIn(["VISIBLE", "MASKED", "HIDDEN"]) state!: string;
}
export class SecurityAssignBody extends SecurityReason {
  @IsUUID() userId!: string;
  @IsUUID() roleId!: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/) until?: string;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID("all", { each: true })
  classIds: string[] = [];
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID("all", { each: true })
  groupIds: string[] = [];
}
export class SecurityRequestBody extends SecurityReason {
  @IsIn(["ROLE_ASSIGN", "GRANT", "PHONE", "EXPORT"]) kind!: string;
  @IsString() @MinLength(1) @MaxLength(60) targetId!: string;
  @IsOptional() @IsUUID() roleId?: string;
  @IsOptional() @IsIn(Object.keys(securityModules)) module?: string;
}
export class SecurityDecision extends SecurityVersion {
  @IsIn(["APPROVE", "REJECT", "CANCEL"]) action!: string;
}
export class SecurityState extends SecurityVersion {
  @IsBoolean() active!: boolean;
}
export class SecurityProofBody {
  @IsUUID() challengeId!: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(128) password?: string;
  @IsOptional() @Matches(/^\d{6}$/) code?: string;
}
export class SecurityInviteBody extends SecurityReason {
  @IsIn(["STAFF", "GUARDIAN", "STUDENT"]) type = "STAFF";
  @IsUUID() profileId!: string;
}
export class SecurityAcceptBody {
  @Matches(/^[a-f0-9]{64}$/) token!: string;
  @IsString() @MinLength(14) @MaxLength(128) password!: string;
}
export class SecurityAlertBody extends SecurityVersion {
  @IsIn(["INVESTIGATING", "RESOLVED", "FALSE_POSITIVE"]) state!: string;
}
export class SecurityExport extends SecurityReason {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsIn(["users", "audit", "sessions"]) section!: string;
  @IsIn(["XLSX", "PDF"]) format!: string;
  @IsOptional() @IsUUID() approvalId?: string;
}
export class SecurityEmergency extends SecurityVersion {
  @IsBoolean() enabled!: boolean;
}
export class SecurityImportConfirm extends SecurityVersion {
  @IsUUID() id!: string;
}
