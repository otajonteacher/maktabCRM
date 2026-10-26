import { IsArray, ArrayMinSize, ArrayMaxSize, ArrayUnique, IsUUID, IsIn, IsInt, Min, Max, IsOptional, IsString, MaxLength, IsBoolean, Matches, IsDateString, ValidateIf } from 'class-validator';
export class ClassGroupBulk {
    @IsUUID()
    yearId!: string;
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(20)
    @ArrayUnique()
    @IsUUID('all', { each: true })
    subjectIds!: string[];
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ArrayUnique()
    @IsUUID('all', { each: true })
    classIds!: string[];
    @IsInt()
    @Min(2)
    @Max(4)
    count!: number;
    @IsOptional()
    @IsUUID()
    termId?: string;
    @IsIn(['ALPHABETICAL', 'RANDOM', 'NONE'])
    method!: 'ALPHABETICAL' | 'RANDOM' | 'NONE';
}
export class ClassGroupConfirm {
    @IsString()
    @MaxLength(16000)
    token!: string;
}
export class ClassGroupOperation {
    @IsIn(['ADD', 'REDISTRIBUTE', 'FILL', 'MOVE'])
    kind!: 'ADD' | 'REDISTRIBUTE' | 'FILL' | 'MOVE';
    @IsIn(['ALPHABETICAL', 'RANDOM', 'GRADES', 'MINIMAL', 'NONE', 'FILL'])
    method!: 'ALPHABETICAL' | 'RANDOM' | 'GRADES' | 'MINIMAL' | 'NONE' | 'FILL';
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    date!: string;
    @IsBoolean()
    keepManual!: boolean;
    @IsOptional()
    @IsUUID()
    studentId?: string;
    @IsOptional()
    @IsUUID()
    targetGroupId?: string | null;
    @IsOptional()
    @IsIn(['UNASSIGNED', 'REMOVED'])
    removal?: 'UNASSIGNED' | 'REMOVED';
    @IsOptional()
    @IsUUID()
    teacherId?: string | null;
    @ValidateIf((_, value) => value !== undefined)
    @IsString()
    @MaxLength(100)
    level?: string;
}
export class ClassGroupPatch {
    @IsInt()
    @Min(0)
    version!: number;
    @ValidateIf((_, value) => value !== undefined)
    @IsInt()
    @Min(1)
    @Max(500)
    capacity?: number;
    @ValidateIf((_, value) => value !== undefined)
    @IsString()
    @MaxLength(100)
    level?: string;
    @IsOptional()
    @IsUUID()
    teacherId?: string | null;
}
export class ClassGroupSubjectPatch {
    @IsBoolean()
    splitGroups!: boolean;
    @IsInt()
    @Min(0)
    version!: number;
}
export class ClassGroupHistory {
    @IsOptional()
    @IsString()
    @MaxLength(100)
    q?: string;
    @IsOptional()
    @IsUUID()
    groupId?: string;
    @IsOptional()
    @IsIn(['ASSIGNED', 'MOVED', 'UNASSIGNED', 'REMOVED', 'NEW_CLASS', 'DEPARTED'])
    kind?: string;
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    from?: string;
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    to?: string;
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(10000)
    page = 1;
}
