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
} from "class-validator";
export class ExcuseInput {
  @IsUUID() studentId!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate!: string;
  @IsIn(["ILLNESS", "FAMILY", "MEDICAL", "COMPETITION", "OTHER"])
  reason!: string;
  @IsArray()
  @ArrayMaxSize(12)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(12, { each: true })
  ordinals: number[] = [];
  @IsString() @MaxLength(300) note = "";
  @IsBoolean() notifyParents = true;
}
export class ExcuseCreate extends ExcuseInput {
  @IsUUID() requestKey!: string;
}
export class ExcuseQuery {
  @IsOptional() @IsUUID() classId?: string;
  @IsString() @MaxLength(100) q = "";
  @IsOptional()
  @IsIn(["ILLNESS", "FAMILY", "MEDICAL", "COMPETITION", "OTHER"])
  reason?: string;
  @IsIn(["PENDING", "ACTIVE", "HISTORY", "ALL"]) tab = "PENDING";
  @IsInt() @Min(1) @Max(10000) page = 1;
}
export class ExcuseDecision {
  @IsInt() @Min(0) version!: number;
  @IsString() @MaxLength(500) reason = "";
}

export class ExcuseEarlyReturn extends ExcuseDecision {
  @IsUUID() sourceId!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date!: string;
}
