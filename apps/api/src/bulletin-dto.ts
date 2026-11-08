import { Type, Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { categories, rules } from "./bulletin-types";
const trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class BulletinSelector {
  @IsIn(["ALL", "GUARDIAN", "STUDENT", "STAFF"]) profileKind = "GUARDIAN";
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
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID("all", { each: true })
  ids: string[] = [];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(11) grade?: number;
  @IsOptional() @IsIn(["PRIMARY", "MIDDLE", "SENIOR"]) stage?: string;
  @IsOptional() @IsIn(["DEBT", "ATTENDANCE", "RISK"]) smart?: string;
}
export class BulletinQuery {
  @IsIn(["MESSAGE", "ANNOUNCEMENT"]) kind = "MESSAGE";
  @IsIn([
    "sent",
    "scheduled",
    "automatic",
    "templates",
    "delivery",
    "settings",
    "active",
    "draft",
    "archive",
    "calendar",
  ])
  tab = "sent";
  @IsOptional() @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month?: string;
  @IsOptional() @IsIn(categories) category?: string;
  @IsOptional() @IsIn(["PLATFORM", "SMS"]) channel?: string;
  @IsOptional()
  @IsIn([
    "DRAFT",
    "PENDING",
    "PUBLISHED",
    "CANCELLED",
    "REJECTED",
    "DELIVERED",
    "PARTIAL",
    "FAILED",
    "READ",
    "UNREAD",
  ])
  status?: string;
  @IsOptional() @trim() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(["uz", "ru"]) language?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
export class BulletinWrite {
  @IsUUID() key!: string;
  @IsIn(["MESSAGE", "ANNOUNCEMENT"]) kind!: string;
  @IsIn(categories) category!: string;
  @trim() @IsString() @Length(1, 200) title!: string;
  @trim() @IsString() @Length(1, 4000) body!: string;
  @ValidateNested() @Type(() => BulletinSelector) selector!: BulletinSelector;
  @IsBoolean() sms = false;
  @IsBoolean() telegram = false;
  @IsISO8601({ strict: true }) publishAt!: string;
  @IsOptional() @IsISO8601({ strict: true }) expiresAt?: string;
  @IsBoolean() pinned = false;
  @IsBoolean() banner = false;
  @IsBoolean() requireAck = false;
  @IsOptional() @IsISO8601({ strict: true }) eventAt?: string;
  @IsOptional() @IsUUID() templateId?: string;
  @IsOptional() @IsUUID() attachmentId?: string;
  @IsOptional() @Matches(/^[a-f0-9]{64}$/) fingerprint?: string;
  @IsInt() @Min(0) version = 0;
}
export class BulletinDecision {
  @IsUUID() key!: string;
  @IsInt() @Min(0) version!: number;
  @trim() @IsString() @Length(5, 300) reason!: string;
  @IsOptional() @Matches(/^[a-f0-9]{64}$/) fingerprint?: string;
}
export class BulletinTemplateBody {
  @IsOptional() @IsUUID() id?: string;
  @trim() @IsString() @Length(1, 100) name!: string;
  @IsIn(categories) category!: string;
  @IsIn(["uz", "ru"]) language!: string;
  @trim() @IsString() @Length(1, 4000) body!: string;
  @IsInt() @Min(0) version!: number;
  @trim() @IsString() @Length(5, 300) reason!: string;
}
export class BulletinSettingsBody {
  @IsInt() @Min(0) @Max(1439) quietStart!: number;
  @IsInt() @Min(0) @Max(1439) quietEnd!: number;
  @IsInt() @Min(1) @Max(20) dailyLimit!: number;
  @IsInt() @Min(1) @Max(1000) approvalThreshold!: number;
  @IsInt() @Min(60) @Max(1440) dedupeMinutes!: number;
  @Matches(/^\d{1,8}(\.\d{1,2})?$/) smsUnitPrice!: string;
  @IsInt() @Min(0) version!: number;
  @trim() @IsString() @Length(5, 300) reason!: string;
}
export class BulletinRuleBody {
  @IsIn(rules.map((r) => r[0])) key!: string;
  @IsBoolean() enabled!: boolean;
  @IsBoolean() sms!: boolean;
  @IsBoolean() quiet!: boolean;
  @IsInt() @Min(1) @Max(20) dailyLimit!: number;
  @IsOptional() @IsUUID() templateId?: string;
  @IsInt() @Min(0) version!: number;
  @trim() @IsString() @Length(5, 300) reason!: string;
}
export class BulletinPreferenceBody {
  @IsBoolean() attendance!: boolean;
  @IsBoolean() grades!: boolean;
  @IsBoolean() discipline!: boolean;
  @IsBoolean() announcements!: boolean;
  @IsBoolean() cabinet!: boolean;
  @IsBoolean() sms!: boolean;
  @IsInt() @Min(0) version!: number;
}
export class BulletinPermissionBody {
  @IsBoolean() canSend!: boolean;
  @IsBoolean() canApprove!: boolean;
  @IsBoolean() canExport!: boolean;
  @IsInt() @Min(0) version!: number;
  @trim() @IsString() @Length(5, 300) reason!: string;
}
export class BulletinExport extends BulletinQuery {
  @IsIn(["xlsx", "pdf"]) format!: string;
  @IsBoolean() masked = true;
  @IsOptional() @IsUUID() postId?: string;
  @IsOptional() @IsIn(["all", "unread", "failed"]) recipients?: string;
}
export class BulletinInboxQuery {
  @IsIn(["all", "messages", "announcements"]) tab = "all";
  @IsInt() @Type(() => Number) @Min(1) @Max(10000) page = 1;
}
export class BulletinContacts extends BulletinSelector {
  @IsIn(categories) category = "GENERAL";
  @IsString() @MaxLength(100) search = "";
  @IsInt() @Min(1) @Max(10000) page = 1;
}
export class BulletinStatusBody {
  @IsInt() @Min(1) @Max(1000) page = 1;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) date?: string;
}
export class BulletinContextQuery {
  @IsUUID() studentId!: string;
  @IsIn(["ATTENDANCE", "GRADES", "DISCIPLINE", "FINANCE", "GENERAL", "URGENT"])
  category = "ATTENDANCE";
}
export class BulletinBudgetQuery {
  @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month!: string;
}
