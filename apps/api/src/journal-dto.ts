import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
const Trim = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
export class JournalQuery {
    @IsOptional()
    @IsUUID()
    academicYearId?: string;
    @IsOptional()
    @IsUUID()
    termId?: string;
    @IsOptional()
    @IsUUID()
    scopeId?: string;
    @IsOptional()
    @IsUUID()
    subjectId?: string;
    @IsOptional()
    @IsUUID()
    classId?: string;
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    from?: string;
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    to?: string;
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(80)
    q?: string;
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10000)
    page = 1;
}
export class OpenJournal {
    @IsUUID()
    sourceId!: string;
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    date!: string;
}
export class ReasonBody {
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
export class QuickMark extends OpenJournal {
    @IsUUID()
    studentId!: string;
    @IsInt()
    @Min(0)
    @Max(100)
    score!: number;
    @IsInt()
    @Min(-1)
    version!: number;
    @IsOptional()
    @IsUUID()
    assessmentId?: string;
    @IsOptional()
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason?: string;
}
export class JournalVersion {
    @IsInt()
    @Min(0)
    version!: number;
}
export class MarkInput {
    @IsUUID()
    studentId!: string;
    @IsIn(['SCORED', 'PENDING', 'NOT_SUBMITTED', 'VOIDED'])
    status!: string;
    @ValidateIf((_o, v) => v !== null)
    @IsInt()
    @Min(0)
    @Max(100)
    score!: number | null;
    @Trim()
    @IsString()
    @MaxLength(500)
    comment = '';
    @IsBoolean()
    visibleComment = false;
    @IsInt()
    @Min(-1)
    version!: number;
}
export class AttendanceInput {
    @IsUUID()
    studentId!: string;
    @IsIn(['UNKNOWN', 'PRESENT', 'ABSENT', 'LATE', 'EXCUSED'])
    attendance!: string;
    @Trim()
    @IsString()
    @MaxLength(500)
    attendanceNote = '';
}
export class SaveJournal extends JournalVersion {
    @IsUUID()
    assessmentId!: string;
    @Trim()
    @IsString()
    @MaxLength(500)
    topic!: string;
    @Trim()
    @IsString()
    @MaxLength(1000)
    privateNote = '';
    @IsOptional() @Trim() @IsString() @MaxLength(1000) homework?: string;
    @IsOptional()
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason?: string;
    @IsArray()
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => MarkInput)
    marks: MarkInput[] = [];
    @IsArray()
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => AttendanceInput)
    attendance: AttendanceInput[] = [];
}
export class AssessmentBody extends JournalVersion {
    @IsOptional() @Matches(/^[A-Z][A-Z0-9]{0,7}$/) typeCode?:string;
    @IsIn(['CURRENT', 'CONTROL'])
    kind!: string;
    @Trim()
    @IsString()
    @MinLength(1)
    @MaxLength(150)
    name!: string;
    @IsOptional()
    @IsUUID()
    rootId?: string;
    @IsOptional()
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason?: string;
}
export class PolicyBody extends ReasonBody {
    @IsOptional()
    @IsUUID()
    replacesId?: string;
    @IsUUID()
    academicYearId!: string;
    @IsUUID()
    subjectId!: string;
    @IsOptional()
    @IsUUID()
    classId?: string;
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    effectiveFrom!: string;
    @IsInt()
    @Min(1)
    @Max(100)
    minimumCount!: number;
    @IsIn(['INTEGER', 'ONE_DECIMAL'])
    rounding!: string;
    @IsIn(['EXACT', 'ROUNDED'])
    annualPrecision!: string;
    @IsIn(['LAST', 'BEST'])
    retake!: string;
}
export class GrantBody extends ReasonBody {
    @IsUUID()
    userId!: string;
    @IsDateString({ strict: true })
    expiresAt!: string;
}
export class TermJournalBody extends ReasonBody {
    @IsOptional() @IsDateString({strict:true}) expiresAt?:string;
    @IsInt()
    @Min(0)
    version!: number;
    @IsIn(['CLOSE', 'REOPEN'])
    action!: string;
}
export class CancelJournal extends ReasonBody {
    @IsInt()
    @Min(0)
    version!: number;
}
export class AccountBody {
    @IsIn(['TEACHER', 'PARENT', 'STUDENT'])
    role!: string;
    @IsUUID()
    profileId!: string;
    @Trim()
    @IsString()
    @Matches(/^[a-z0-9_.-]{3,64}$/)
    login!: string;
    @IsString()
    @MinLength(14)
    @MaxLength(128)
    password!: string;
}
export class PermissionBody extends JournalVersion {
    @IsOptional() @IsBoolean() canExport?:boolean;
    @IsBoolean()
    canRead!: boolean;
    @IsBoolean()
    canCorrect!: boolean;
    @IsBoolean()
    canReopen!: boolean;
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
export class AccountStateBody extends ReasonBody {
    @IsBoolean() active!:boolean;
    @IsInt() @Min(0) version!:number;
}

export class JournalTypeInput {
 @Matches(/^[A-Z][A-Z0-9]{0,7}$/) code!:string;
 @Trim() @IsString() @MinLength(1) @MaxLength(60) name!:string;
 @IsIn(['CURRENT','CONTROL','FINAL']) group!:string;
}
export class SchoolJournalPolicyBody extends ReasonBody {
 @IsUUID() academicYearId!:string;
 @IsUUID() termId!:string;
 @IsOptional() @IsUUID() baseId?:string;
 @IsInt() @Min(1) @Max(100) minimumCount!:number;
 @IsInt() @Min(0) @Max(100) currentWeight!:number;
 @IsInt() @Min(0) @Max(100) controlWeight!:number;
 @IsInt() @Min(0) @Max(100) finalWeight!:number;
 @IsInt() @Min(1) @Max(100) passingScore!:number;
 @IsInt() @Min(0) @Max(3) correctionDays!:number;
 @IsBoolean() notifyParents!:boolean;
 @IsBoolean() blockAbsent!:boolean;
 @IsArray() @ArrayMinSize(3) @ArrayMaxSize(20) @ValidateNested({each:true}) @Type(()=>JournalTypeInput) types!:JournalTypeInput[];
}
