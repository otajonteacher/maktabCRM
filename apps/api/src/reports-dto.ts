import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
export const reportSections = ['overview', 'students', 'attendance', 'grades', 'lessons', 'finance'] as const;
export type ReportSection = typeof reportSections[number];
export class ReportQuery {
    @IsIn(reportSections)
    section: ReportSection = 'overview';
    @IsOptional()
    @IsUUID()
    academicYearId?: string;
    @IsOptional()
    @IsUUID()
    termId?: string;
    @IsOptional()
    @IsUUID()
    classId?: string;
    @IsOptional()
    @IsUUID()
    groupId?: string;
    @IsOptional()
    @IsUUID()
    subjectId?: string;
    @IsOptional()
    @IsUUID()
    teacherId?: string;
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    from?: string;
    @IsOptional()
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    to?: string;
    @IsOptional()
    @IsIn(['INCOMPLETE'])
    lessonState?: 'INCOMPLETE';
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10000)
    page = 1;
}
export class ReportExport extends ReportQuery {
    @IsIn(['xlsx', 'pdf'])
    format!: 'xlsx' | 'pdf';
}
