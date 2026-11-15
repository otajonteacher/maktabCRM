import { Transform, Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ArrayMaxSize,
} from "class-validator";
import { ReportQuery } from "./reports-dto";
import { studioTabs } from "./report-studio-types";
const boolean = ({ value }: { value: unknown }) =>
  value === "true" ? true : value === "false" ? false : value;
export class StudioQuery extends ReportQuery {
  @IsOptional() @Transform(boolean) @IsBoolean() teachingOnly?: boolean;
  @IsOptional()
  @IsIn([
    ...new Set(Object.values(studioTabs).flatMap((t) => t.map((x) => x[0]))),
  ])
  tab?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() examId?: string;
  @IsOptional() @IsUUID() walletId?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(11) grade?: number;
  @IsOptional()
  @IsIn(["TEACHER", "OIBDO", "MMIBDO", "ACCOUNTANT", "CASHIER", "OTHER"])
  staffType?: string;
  @IsOptional() @IsIn(["previous", "year"]) compare?: "previous" | "year";
}
export class StudioExport extends StudioQuery {
  @IsIn(["xlsx", "pdf", "print"]) format!: "xlsx" | "pdf" | "print";
  @Transform(boolean) @IsBoolean() masked = true;
  @Transform(boolean) @IsBoolean() background = false;
}
export class StudioSave extends StudioQuery {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(1, 80)
  title!: string;
  @Transform(boolean) @IsBoolean() masked = true;
}
export class StudioShare {
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID("4", { each: true })
  recipientIds!: string[];
  @Type(() => Number) @IsInt() @Min(1) @Max(168) hours = 24;
}
export class StudioRecalculate extends StudioQuery {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(5, 300)
  reason!: string;
}
export class StudioId {
  @IsUUID() id!: string;
}
export class StudioSharedQuery {
  @IsOptional() @IsString() @Length(64, 64) token?: string;
}
export class StudioOpenSaved {
  @IsOptional() @IsUUID() shareId?: string;
  @IsOptional() @IsString() @Length(64, 64) token?: string;
}
export class StudioAction extends StudioQuery {
  @IsIn([
    "ATTENDANCE_PARENT",
    "ATTENDANCE_MISSING",
    "FINANCE_DEBT",
    "RISK_HOMEROOM",
  ])
  action!:
    | "ATTENDANCE_PARENT"
    | "ATTENDANCE_MISSING"
    | "FINANCE_DEBT"
    | "RISK_HOMEROOM";
  @IsUUID() key!: string;
  @IsOptional() @IsString() @Length(64, 64) fingerprint?: string;
  @Transform(boolean) @IsBoolean() confirmed = false;
}
