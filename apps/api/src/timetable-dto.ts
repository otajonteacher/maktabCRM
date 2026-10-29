import {Type,Transform} from 'class-transformer';
import {ArrayMaxSize,ArrayMinSize,ArrayUnique,IsArray,IsBoolean,IsDateString,IsIn,IsInt,IsOptional,IsString,IsUUID,Matches,Max,MaxLength,Min,MinLength,ValidateNested} from 'class-validator';
export class TimetableMeta {@IsOptional() @IsUUID() yearId?:string;}
export class TimetablePeriod {@IsUUID() yearId!:string;@IsOptional() @IsUUID() termId?:string;}
class PlacementRoom {@IsUUID() memberId!:string;@IsUUID() roomId!:string;}
export class TimetableEntry {
 @IsUUID() id!:string;@IsUUID() sourceId!:string;@IsInt() @Min(1) @Max(6) weekday!:number;@IsInt() @Min(1) @Max(30) ordinal!:number;
 @IsArray() @ArrayMaxSize(100) @ArrayMinSize(1) @ArrayUnique((r:PlacementRoom)=>r.memberId) @ValidateNested({each:true}) @Type(()=>PlacementRoom) rooms!:PlacementRoom[];
 @IsBoolean() manual!:boolean;
}
export class TimetableSave extends TimetablePeriod {@IsInt() @Min(0) version!:number;@Matches(/^[a-f0-9]{64}$/) baseHash!:string;@IsArray() @ArrayMaxSize(2000) @ArrayUnique((e:TimetableEntry)=>e.id) @ValidateNested({each:true}) @Type(()=>TimetableEntry) entries!:TimetableEntry[];}
export class TimetableReason extends TimetablePeriod {@IsInt() @Min(0) version!:number;@Transform(({value})=>typeof value==='string'?value.trim():value) @IsString() @MinLength(5) @MaxLength(300) reason!:string;}
export class TimetablePublish extends TimetableReason {@Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) effectiveDate!:string;@IsArray() @ArrayMaxSize(1000) @ArrayUnique() @IsUUID(undefined,{each:true}) classIds:string[]=[];}
export class TimetableAuto extends TimetableSave {
 @IsArray() @ArrayMaxSize(1000) @ArrayUnique() @IsUUID(undefined,{each:true}) classIds:string[]=[];
 @IsBoolean() onlyEmpty=false;@IsBoolean() dailyLimit=true;@IsBoolean() minimizeGaps=true;@IsBoolean() complexSubjects=true;@IsBoolean() subjectTwice=true;@IsBoolean() keepManual=true;
}
export class TimetableHours extends TimetablePeriod {@IsUUID() sourceId!:string;@IsInt() @Min(0) @Max(30) hours!:number;@IsArray() @ArrayMaxSize(1000) @ValidateNested({each:true}) @Type(()=>PlanVersion) plans!:PlanVersion[];}
class PlanVersion {@IsUUID() id!:string;@IsInt() @Min(0) version!:number;}
class DaysOff {@IsUUID() teacherId!:string;@IsArray() @ArrayMaxSize(6) @ArrayUnique() @IsInt({each:true}) @Min(1,{each:true}) @Max(6,{each:true}) days!:number[];}
class RoomRequirement {@IsUUID() subjectId!:string;@IsIn(['GENERAL','COMPUTER','SPORT','LAB','OTHER']) type!:string;}
export class TimetablePolicyBody extends TimetablePeriod {@IsInt() @Min(0) version!:number;@IsArray() @ArrayMaxSize(1000) @ArrayUnique((d:DaysOff)=>d.teacherId) @ValidateNested({each:true}) @Type(()=>DaysOff) daysOff!:DaysOff[];@IsArray() @ArrayMaxSize(1000) @ArrayUnique((r:RoomRequirement)=>r.subjectId) @ValidateNested({each:true}) @Type(()=>RoomRequirement) roomTypes!:RoomRequirement[];}
class TimeRow {@IsInt() @Min(1) @Max(30) ordinal!:number;@IsInt() @Min(0) @Max(1439) startMinute!:number;@IsInt() @Min(1) @Max(1440) endMinute!:number;}
class ShiftTimes {@IsIn(['MORNING','AFTERNOON']) shift!:'MORNING'|'AFTERNOON';@IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({each:true}) @Type(()=>TimeRow) rows!:TimeRow[];}
export class TimetableTimes extends TimetableReason {@IsBoolean() synchronizeDays!:boolean;@Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) effectiveDate!:string;@IsIn([5,6]) weekDays!:5|6;@IsArray() @ArrayMinSize(2) @ArrayMaxSize(2) @ArrayUnique((s:ShiftTimes)=>s.shift) @ValidateNested({each:true}) @Type(()=>ShiftTimes) shifts!:ShiftTimes[];@Matches(/^[a-f0-9]{64}$/) fingerprint!:string;}
export class TimetableMine {@Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) date!:string;@IsOptional() @IsUUID() studentId?:string;}
export class TimetableSubjects extends TimetablePeriod {
 @IsUUID() classId!:string; @IsInt() @Min(0) version!:number;
 @IsArray() @ArrayMaxSize(200) @ArrayUnique() @IsUUID(undefined,{each:true}) subjectIds!:string[];
}
export class TimetableAssignment extends TimetablePeriod {
 @IsOptional() @IsUUID() id?:string; @IsInt() @Min(0) version=0;
 @IsUUID() classId!:string; @IsUUID() subjectId!:string; @IsUUID() teacherId!:string;
 @IsInt() @Min(0) @Max(30) hours!:number;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) startDate!:string;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) endDate!:string;
}
export class TimetableImportScope extends TimetablePeriod {
 @IsUUID() classId!:string;
 @Type(()=>Number) @IsInt() @Min(0) version!:number;
 @Matches(/^[a-f0-9]{64}$/) baseHash!:string;
}
