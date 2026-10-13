import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { ScheduleRange } from "./schedule-dto";
export class ScheduleImportScope extends ScheduleRange {
  @IsUUID() termId!: string;
  @IsUUID() classId!: string;
  @IsOptional() @IsUUID() roomId?: string;
}
export class ImportRoomChoice {
  @Matches(/^[PG]:[0-9a-f-]{36}$/i) sourceKey!: string;
  @IsUUID() roomId!: string;
}
export class ImportCellChoice {
  @Matches(/^\d{1,2}:[1-6]$/) cell!: string;
  @IsArray()
  @ArrayMaxSize(100)
  @Matches(/^[PG]:[0-9a-f-]{36}$/i, { each: true })
  sources!: string[];
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ImportRoomChoice)
  rooms!: ImportRoomChoice[];
}
export class ImportReviewBody {
  @IsInt() @Min(1) @Max(1) version!: number;
  @IsArray()
  @ArrayMaxSize(180)
  @ValidateNested({ each: true })
  @Type(() => ImportCellChoice)
  choices!: ImportCellChoice[];
}
export class ScheduleImportConfirm {
  @IsInt() @Min(1) @Max(1) version!: number;
}

export class ScheduleImportLookup {
  @IsUUID() termId!: string;
  @IsUUID() classId!: string;
}
