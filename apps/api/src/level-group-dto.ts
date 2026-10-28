import { Type } from 'class-transformer';
import { ArrayMinSize, ArrayMaxSize, IsArray, IsUUID, IsInt, Min, Max, IsString, MinLength, MaxLength, IsIn, IsOptional, ValidateNested, Matches, IsDateString, IsBoolean } from 'class-validator';
export class LevelName {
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
export class LevelAllocate {
    @IsIn(['MANUAL', 'GRADES', 'PREVIOUS', 'TEST', 'MOVE'])
    method!: 'MANUAL' | 'GRADES' | 'PREVIOUS' | 'TEST' | 'MOVE';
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
    @IsInt()
    @Min(1)
    @Max(500)
    capacity = 15;
}
export class LevelSubject {
    @IsBoolean()
    levelGroups!: boolean;
    @IsInt()
    @Min(0)
    version!: number;
}
