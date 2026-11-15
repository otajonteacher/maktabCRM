import { Type, Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
export class SubDay {
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    date!: string;
}
export class SubQuery extends SubDay {
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    from?: string;
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    to?: string;
    @IsOptional()
    @IsString()
    @MaxLength(80)
    q?: string;
    @IsOptional()
    @IsIn(['SICK', 'TRIP', 'LEAVE', 'PERSONAL', 'OTHER'])
    reason?: string;
    @IsOptional()
    @IsIn(['ACTIVE', 'PENDING', 'COMPLETED', 'CANCELLED', 'ALL', 'DRAFT', 'CONFIRMED'])
    status?: string;
    @IsOptional()
    @IsUUID()
    teacherId?: string;
    @IsOptional()
    @IsUUID()
    classId?: string;
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10000)
    page = 1;
}
export class AbsenceInput {
    @IsUUID()
    teacherId!: string;
    @IsIn(['SICK', 'TRIP', 'LEAVE', 'PERSONAL', 'OTHER'])
    reason!: string;
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    startDate!: string;
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    endDate!: string;
    @IsArray()
    @ArrayMaxSize(30)
    @ArrayUnique()
    @IsInt({ each: true })
    @Min(1, { each: true })
    @Max(30, { each: true })
    ordinals: number[] = [];
    @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
    @IsString()
    @MaxLength(500)
    note = '';
}
export class AbsenceCreate extends AbsenceInput {
    @IsUUID()
    requestKey!: string;
}
export class SubVersion {
    @IsInt()
    @Min(1)
    version!: number;
    @IsString()
    @MaxLength(500)
    reason = '';
}
export class AbsenceEdit extends AbsenceInput {
    @IsInt()
    @Min(1)
    version!: number;
}
export class SubSource extends SubDay {
    @IsUUID()
    sourceId!: string;
    @IsUUID()
    absenceId!: string;
}
export class SubChoice extends SubSource {
    @IsInt()
    @Min(0)
    version = 0;
    @IsIn(['TEACHER', 'CANCEL', 'SUBJECT', 'MOVE'])
    decision!: string;
    @IsOptional()
    @IsUUID()
    teacherId?: string;
    @IsOptional()
    @IsUUID()
    subjectId?: string;
    @IsOptional()
    @IsUUID()
    roomId?: string;
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    targetDate?: string;
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(30)
    ordinal?: number;
    @IsBoolean()
    acknowledgeLimit = false;
    @IsBoolean()
    notifyParents = false;
    @IsString()
    @MaxLength(500)
    note = '';
}
export class SubMine extends SubDay { @IsIn(["day","month"]) window: "day"|"month" = "day"; }
export class SubReply extends SubVersion { @IsIn(["ACCEPTED","DECLINED"]) decision!:"ACCEPTED"|"DECLINED"; }
export class SubConfirm extends SubVersion {
    @IsBoolean() teacherAcceptance = false;
    @IsBoolean()
    acknowledgeLimit = false;
}
export class SubNoticeQuery {
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10000)
    page = 1;
}
