import { Type, Transform } from "class-transformer";
import {
  ArrayMaxSize,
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
  MinLength,
} from "class-validator";
import { StaffDirectoryFilter } from "./staff-directory";
import { AdminProof, UserReason } from "./users-dto";
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class StaffHubQuery extends StaffDirectoryFilter {
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @Type(() => Number) @IsIn([25, 50, 75, 100]) limit = 25;
  @IsOptional() @IsIn(["birthdays"]) tab?: string;
}
export class StaffHubTargets extends UserReason {
  @IsIn(["MISSING", "SELECTED", "ONE"]) scope!: string;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  ids: string[] = [];
}
export class StaffIssue extends StaffHubTargets {
  @IsIn(["CODE", "NAME"]) loginMode = "CODE";
  @IsUUID() requestKey!: string;
  @IsBoolean() pdf = true;
  @IsBoolean() excel = true;
}
export class StaffProfileUpdate {
  @IsInt() @Min(0) version!: number;
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  birthDate?: string | null;
  @IsIn(["UNKNOWN", "MALE", "FEMALE"]) gender = "UNKNOWN";
  @Trim() @IsString() @MaxLength(400) address = "";
  @Trim() @Matches(/^(?:|\+[1-9]\d{7,14}|\+?\d{3}(?:[ •]){7,12}\d{2})$/) secondaryPhone = "";
  @Trim() @IsString() @MaxLength(150) email = "";
  @Trim() @Matches(/^(?:|@?[a-zA-Z0-9_]{3,64})$/) telegram = "";
  @Trim() @IsString() @MaxLength(150) emergencyName = "";
  @Trim() @Matches(/^(?:|\+[1-9]\d{7,14}|\+?\d{3}(?:[ •]){7,12}\d{2})$/) emergencyPhone = "";
  @Trim() @IsString() @MaxLength(300) education = "";
  @Trim() @IsString() @MaxLength(120) qualification = "";
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  attestationDate?: string | null;
  @IsInt() @Min(1) @Max(60) weeklyLimit = 18;
  @IsBoolean() birthdayHidden=false;
}
export class StaffProof extends AdminProof {
  @IsUUID() requestKey!: string;
}
export class StaffRoleChange extends AdminProof {
  @IsIn(["TEACHER", "DEPUTY", "ACCOUNTANT", "CASHIER", "LIMITED"])
  cabinetRole!: string;
}
export class StaffOrganisationBody {
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MaxLength(400) address = "";
  @Trim() @Matches(/^(?:|\+[1-9]\d{7,14})$/) phone = "";
}
export class StaffIds extends UserReason {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  ids: string[] = [];
  @IsBoolean() all = false;
}
export class StaffIdPrint extends StaffIds {
  @IsIn(["A4", "CR80"]) format = "A4";
  @IsBoolean() back = true;
}
export class StaffMessage extends StaffIds {
  @Trim() @IsString() @MinLength(1) @MaxLength(500) text!: string;
  @IsUUID() requestKey!: string;
}
export class StaffDocumentQuery {
  @Trim() @IsString() @MinLength(1) @MaxLength(120) title!: string;
}
export class StaffPhotoQuery {
  @Type(() => Number) @IsInt() @Min(0) version!: number;
}

export class StaffPointBody {
  @IsUUID() requestKey!: string;
  @IsIn(["REWARD", "PENALTY"]) kind!: string;
  @IsInt() @Min(1) @Max(1000) points!: number;
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @Trim() @IsString() @MinLength(5) @MaxLength(500) note!: string;
}
