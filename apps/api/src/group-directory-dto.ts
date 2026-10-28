import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
export class DirectoryQuery {
    @IsOptional() @IsIn([25,50,75,100]) limit = 25;
    @IsOptional()
    @IsUUID()
    yearId?: string;
    @IsOptional()
    @IsString()
    @MaxLength(100)
    q?: string;
    @IsOptional()
    @IsUUID()
    subjectId?: string;
    @IsOptional()
    @IsUUID()
    classId?: string;
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(11)
    grade?: number;
    @IsOptional()
    @IsUUID()
    teacherId?: string;
    @IsOptional()
    @IsIn(['INTERNAL_GROUP', 'LEVEL_GROUP'])
    type?: string;
    @IsOptional()
    @IsIn(['ACTIVE', 'ARCHIVED', 'ALL'])
    status: 'ACTIVE' | 'ARCHIVED' | 'ALL' = 'ACTIVE';
    @IsOptional()
    @IsIn(['ALL', 'MISSING', 'FULL'])
    quick: 'ALL' | 'MISSING' | 'FULL' = 'ALL';
    @IsOptional()
    @IsIn(['TABLE', 'TEACHER', 'STUDENT'])
    view: 'TABLE' | 'TEACHER' | 'STUDENT' = 'TABLE';
    @IsOptional()
    @IsIn(['LOW', 'NORMAL', 'HIGH'])
    load?: string;
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(2000)
    page = 1;
}
export class DirectoryVersion {
    @IsUUID()
    id!: string;
    @IsInt()
    @Min(0)
    version!: number;
}
export class DirectoryChange {
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ArrayUnique((v: DirectoryVersion) => v?.id)
    @ValidateNested({ each: true })
    @Type(() => DirectoryVersion)
    groups!: DirectoryVersion[];
    @IsOptional()
    @IsUUID()
    teacherId?: string | null;
    @IsOptional()
    @IsUUID()
    roomId?: string | null;
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(500)
    capacity?: number;
    @IsOptional()
    @IsBoolean()
    archive?: boolean;
    @IsString()
    @MaxLength(300)
    reason = 'Guruhlar ro‘yxatidan tahrirlash';
}
export class DirectoryExport extends DirectoryQuery {
    @IsOptional()
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ArrayUnique()
    @IsUUID('4', { each: true })
    groupIds?: string[];
    @IsOptional()
    @IsIn(['XLSX', 'PRINT'])
    format: 'XLSX' | 'PRINT' = 'XLSX';
}
export class DirectoryHistory {
    @IsOptional()
    @IsString()
    @MaxLength(100)
    q?: string;
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(2000)
    page = 1;
}
export class DirectoryLoad {
    @IsInt()
    @Min(1)
    @Max(99)
    low!: number;
    @IsInt()
    @Min(2)
    @Max(100)
    high!: number;
    @IsInt()
    @Min(0)
    version!: number;
}
