import {Type,Transform} from 'class-transformer';
import {ArrayMaxSize,ArrayUnique,IsArray,IsBoolean,IsIn,IsInt,IsOptional,IsString,IsUUID,Matches,Max,MaxLength,Min,MinLength,ValidateNested} from 'class-validator';
import {GuardianBody} from './students';
export class ParentSearch {
 @IsInt() @Min(1) @Max(100000) page=1;
 @IsIn([25,50,75,100]) limit=25;
 @IsString() @MaxLength(100) q='';
 @IsOptional() @IsUUID() classId?:string;
 @IsIn(['ALL','ACTIVE','INACTIVE']) status='ALL';
 @IsIn(['ALL','ACTIVE','NEVER','BLOCKED']) cabinet='ALL';
 @IsIn(['ALL','ONE','MULTIPLE','NONE']) children='ALL';
 @IsIn(['ALL','NEVER','MULTIPLE','BLOCKED','DUPLICATES']) quick='ALL';
}
export class ParentLink {
 @IsUUID() studentId!:string;
 @IsIn(['FATHER','MOTHER','GUARDIAN']) relationship!:'FATHER'|'MOTHER'|'GUARDIAN';
 @IsBoolean() contractOwner=false;
}
export class ParentCreate extends GuardianBody {
 @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^\+[1-9][0-9]{7,14}$/) declare phone:string;
 @IsOptional() @IsUUID() existingId?:string;
 @IsIn(['UZ','RU']) language='UZ';
 @IsArray() @ArrayMaxSize(50) @ArrayUnique((l:ParentLink)=>l.studentId) @ValidateNested({each:true}) @Type(()=>ParentLink) children:ParentLink[]=[];
 @IsBoolean() openCabinet=false;
}
export class ParentUpdate extends GuardianBody {
 @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^(?:|\+[1-9][0-9]{7,14}|\+?[0-9]{3}•{7}[0-9]{2})$/) declare secondaryPhone:string;
 @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^(?:\+[1-9][0-9]{7,14}|\+?[0-9]{3}•{7}[0-9]{2})$/) declare phone:string;
 @IsIn(['UZ','RU']) language='UZ';
 @IsInt() @Min(0) version!:number;
}
export class ParentVersion {@IsInt() @Min(0) version!:number;}
export class ParentAttach extends ParentLink {@IsInt() @Min(0) version!:number;}
export class ParentLinkEdit extends ParentAttach {@IsBoolean() cabinetAccess=false; @IsBoolean() livesWithChild=false; @IsString() @MaxLength(300) accessReason="";@IsBoolean() notifications!:boolean;}
export class ParentReason extends ParentVersion {@IsString() @MinLength(5) @MaxLength(300) reason!:string;}
export class ParentCabinet extends ParentReason {@IsBoolean() blocked!:boolean;}
export class ParentPreferences extends ParentVersion {
 @IsBoolean() attendance!:boolean; @IsBoolean() grades!:boolean; @IsBoolean() payments!:boolean; @IsBoolean() announcements!:boolean; @IsBoolean() marketing!:boolean;
}
export class ParentSelection {
 @IsArray() @ArrayUnique() @ArrayMaxSize(100) @IsUUID('4',{each:true}) ids:string[]=[];
}
export class ParentExport extends ParentSearch {@IsArray() @ArrayUnique() @ArrayMaxSize(100) @IsUUID('4',{each:true}) ids:string[]=[];}
export class ParentMerge extends ParentReason {@IsUUID() sourceId!:string;@IsInt() @Min(0) sourceVersion!:number;}
export class ParentPhone {@IsString() @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^\+[1-9][0-9]{7,14}$/) phone!:string;}
export class ParentCode extends ParentPhone {@IsString() @Matches(/^\d{6}$/) code!:string;}
export class ParentEmpty {}
