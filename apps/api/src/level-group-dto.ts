import { Type } from 'class-transformer';
import { ArrayMinSize, ArrayMaxSize, IsArray, IsUUID, IsInt, Min, Max, IsString, MinLength, MaxLength, IsIn, IsOptional, ValidateNested, Matches, IsDateString, IsBoolean, ArrayUnique, ValidateIf } from 'class-validator';
export class LevelName {
    @ValidateIf((_, v) => v !== undefined)
    @IsInt()
    @Min(0)
    @Max(5000)
    seats?: number;
    @IsString()
    @MinLength(1)
    @MaxLength(60)
    name!: string;
    @IsInt()
    @Min(0)
    @Max(100)
    minimum!: number;
    @IsInt()
    @Min(0)
    @Max(100)
    maximum!: number;
}
export class LevelCreate {
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ArrayUnique()
    @IsUUID('4', { each: true })
    classIds!: string[];
    @IsUUID()
    yearId!: string;
    @IsUUID()
    subjectId!: string;
    @IsInt()
    @Min(1)
    @Max(11)
    gradeFrom!: number;
    @IsInt()
    @Min(1)
    @Max(11)
    gradeTo!: number;
    @IsOptional()
    @IsUUID()
    termId?: string;
    @IsInt()
    @Min(1)
    @Max(500)
    capacity = 15;
    @IsArray()
    @ArrayMinSize(2)
    @ArrayMaxSize(6)
    @ValidateNested({ each: true })
    @Type(() => LevelName)
    levels!: LevelName[];
    @IsIn(['MANUAL', 'GRADES', 'PREVIOUS', 'TEST'])
    method!: 'MANUAL' | 'GRADES' | 'PREVIOUS' | 'TEST';
}
export class LevelConfirm {
    @IsUUID()
    previewId!: string;
}
export class LevelQuota {
    @IsUUID()
    levelId!: string;
    @IsInt()
    @Min(0)
    @Max(5000)
    seats!: number;
}
export class LevelAllocate {
    @ValidateIf((_, v) => v !== undefined)
    @IsArray()
    @ArrayMinSize(2)
    @ArrayMaxSize(6)
    @ArrayUnique((v: LevelQuota) => v.levelId)
    @ValidateNested({ each: true })
    @Type(() => LevelQuota)
    quotas?: LevelQuota[];
    @IsIn(['MANUAL', 'GRADES', 'PREVIOUS', 'TEST', 'MOVE', 'BUDGET', 'ADD_GROUP'])
    method!: 'MANUAL' | 'GRADES' | 'PREVIOUS' | 'TEST' | 'MOVE' | 'BUDGET' | 'ADD_GROUP';
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    date!: string;
    @IsOptional()
    @IsUUID()
    studentId?: string;
    @IsOptional()
    @IsUUID()
    levelId?: string | null;
    @IsOptional()
    @IsUUID()
    groupId?: string | null;
}
export class LevelEdit {
    @IsInt()
    @Min(0)
    version!: number;
    @IsArray()
    @ArrayMinSize(2)
    @ArrayMaxSize(6)
    @ValidateNested({ each: true })
    @Type(() => LevelName)
    levels!: LevelName[];
}
export class LevelAddGroup {
    @IsUUID()
    levelId!: string;
}
export class LevelSubject {
    @IsBoolean()
    levelGroups!: boolean;
    @IsInt()
    @Min(0)
    version!: number;
}
