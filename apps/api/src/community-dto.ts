import {Type,Transform} from 'class-transformer';
import {ArrayMaxSize,ArrayMinSize,ArrayUnique,IsArray,IsBoolean,IsIn,IsInt,IsISO8601,IsOptional,IsString,IsUUID,Matches,Max,MaxLength,Min,MinLength,ValidateNested} from 'class-validator';
const Trim=()=>Transform(({value})=>typeof value==='string'?value.trim():value);
export class CommunityQuery {
 @Type(()=>Number) @IsInt() @Min(1) @Max(10000) page=1;
 @IsOptional() @IsIn(['MESSAGE','ANNOUNCEMENT']) kind?:string;
 @IsOptional() @IsIn(['PENALTY','REWARD']) pointKind?:string;
 @IsOptional() @IsString() @MaxLength(80) q?:string;
 @IsOptional() @IsUUID() lessonId?:string;
 @IsOptional() @IsUUID() studentId?:string;
 @IsOptional() @IsUUID() staffId?:string;
 @IsOptional() @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month?:string;
}
export class EmptyQuery {}
export class SmsStatusBody {
 @Type(()=>Number) @IsInt() @Min(1) @Max(10000) page=1;
 @IsOptional() @Matches(/^20\d{2}-(0[1-9]|1[0-2])-([0-2][0-9]|3[01])$/) @IsISO8601({strict:true}) date?:string;
}
export class CommunityVersion {@IsInt() @Min(0) version!:number; @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!:string}
export class CommunityPermissionBody extends CommunityVersion {@IsBoolean() canMessage!:boolean;@IsBoolean() canKpiRead!:boolean;@IsBoolean() canKpiWrite!:boolean}
export class AudienceBody {
 @IsIn(['SCHOOL','STAFF','TEACHERS','PARENTS','STUDENTS','CLASS','GROUP','SELECTED']) type!:string;
 @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all',{each:true}) ids!:string[];
 @IsOptional() @IsIn(['STAFF','GUARDIAN','STUDENT']) profileKind?:string;
}
export class CommunicationBody {
 @IsUUID() requestKey!:string;
 @IsIn(['MESSAGE','ANNOUNCEMENT']) kind!:string;
 @IsIn(['PLATFORM','SMS','BOTH']) channel!:string;
 @Trim() @IsString() @MinLength(1) @MaxLength(200) title!:string;
 @Trim() @IsString() @MinLength(1) @MaxLength(4000) body!:string;
 @ValidateNested() @Type(()=>AudienceBody) audience!:AudienceBody;
 @IsISO8601({strict:true}) publishAt!:string;
 @IsOptional() @IsISO8601({strict:true}) expiresAt?:string;
 @IsBoolean() pinned!:boolean;
}
export class CreateCommunicationBody extends CommunicationBody {@Matches(/^[a-f0-9]{64}$/) previewToken!:string}
export class SmsBudgetBody extends CommunityVersion {@Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month!:string;@IsInt() @Min(0) @Max(100000) limit!:number}
export class PointCriterionBody {
 @IsOptional() @IsUUID() id?:string;
 @IsInt() @Min(0) version!:number;
 @IsIn(['PENALTY','REWARD']) kind!:string;
 @Trim() @IsString() @MinLength(1) @MaxLength(200) name!:string;
 @IsInt() @Min(1) @Max(1000) points!:number;
 @IsBoolean() active!:boolean;
 @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!:string;
}
export class GivePoint {
 @IsUUID() requestKey!:string;@IsUUID() lessonId!:string;@IsUUID() studentId!:string;@IsUUID() criterionId!:string;
 @Trim() @IsString() @MaxLength(500) note!:string;
}
export class KpiCriterion {
 @Matches(/^[a-z][a-z0-9_]{0,39}$/) key!:string;
 @Trim() @IsString() @MinLength(1) @MaxLength(120) name!:string;
 @IsIn(['TEACHER','STAFF']) staffKind!:string;
 @IsString() @MaxLength(120) position!:string;
 @IsIn(['JOURNAL','ACHIEVEMENT','GROWTH','MANUAL']) source!:string;
 @IsInt() @Min(1) @Max(100) weight!:number;
 @IsInt() @Min(1) @Max(1000) maximum!:number;
}
export class KpiPolicyBody {
 @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) effectiveMonth!:string;
 @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({each:true}) @Type(()=>KpiCriterion) criteria!:KpiCriterion[];
 @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!:string;
}
class ManualKpiValue {@IsString() @MaxLength(40) key!:string;@IsInt() @Min(0) @Max(1000) value!:number;@Trim() @IsString() @MinLength(5) @MaxLength(500) evidence!:string}
export class EvaluateKpi {
 @IsUUID() staffId!:string;@Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month!:string;
 @IsInt() @Min(0) version!:number;
 @IsArray() @ArrayMaxSize(30) @ValidateNested({each:true}) @Type(()=>ManualKpiValue) manual!:ManualKpiValue[];
 @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!:string;
}
