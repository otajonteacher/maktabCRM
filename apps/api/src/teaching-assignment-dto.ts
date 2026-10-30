import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsIn,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
export class TeachingPeriod {
  @IsUUID() yearId!: string;
}
export class TeachingPart {
  @IsUUID() teacherId!: string;
  @IsInt() @Min(1) @Max(30) hours!: number;
}
export class TeachingChoice extends TeachingPeriod {
  @IsBoolean() updatePlannedHours?: boolean = false;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  classIds!: string[];
  @IsUUID() subjectId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique((p: TeachingPart) => p.teacherId)
  @ValidateNested({ each: true })
  @Type(() => TeachingPart)
  parts!: TeachingPart[];
  @IsInt() @Min(1) @Max(30) plannedHours!: number;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate!: string;
}
export class TeachingSave extends TeachingChoice {
  @Matches(/^[a-f0-9]{64}$/) fingerprint!: string;
  @IsBoolean() acknowledgeOverload = false;
}
export class TeachingEnd extends TeachingPeriod {
  @IsUUID() id!: string;
  @IsInt() @Min(0) version!: number;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  effectiveDate!: string;
  @Matches(/^[a-f0-9]{64}$/) fingerprint!: string;
}
export class TeachingCopy extends TeachingPeriod {
  @IsIn(["SAME_GRADE", "NEXT_GRADE"]) mapping = "SAME_GRADE";
  @IsUUID() fromYearId!: string;
}
export class TeachingJob {
  @IsUUID() id!: string;
  @IsBoolean() acknowledgeOverload = false;
}

export class TeachingStaff extends TeachingPeriod {
  @IsUUID() teacherId!: string;
}
