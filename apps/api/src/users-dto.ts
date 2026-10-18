import {Transform,Type} from 'class-transformer';
import {IsBoolean,IsIn,IsInt,IsOptional,IsString,IsUUID,Matches,Max,MaxLength,Min,MinLength,ValidateIf} from 'class-validator';
export const userRoles=['DIRECTOR','ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT'] as const;
export const createRoles=['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT'] as const;
const Trim=()=>Transform(({value})=>typeof value==='string'?value.trim():value);
export class UsersQuery {
 @IsOptional() @Trim() @IsString() @MaxLength(80) q?:string;
 @IsOptional() @IsIn(userRoles) role?:typeof userRoles[number];
 @IsOptional() @IsIn(['ACTIVE','BLOCKED']) state?:string;
 @IsOptional() @IsUUID() userId?:string;
 @Type(()=>Number) @IsInt() @Min(1) @Max(10000) page=1;
}
export class ProfileQuery {
 @IsIn(['TEACHER','ASSISTANT','PARENT','STUDENT']) role!:string;
 @IsOptional() @Trim() @IsString() @MaxLength(80) q?:string;
 @Type(()=>Number) @IsInt() @Min(1) @Max(10000) page=1;
}
export class UserReason {
 @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!:string;
}
export class CreateUser extends UserReason {
 @IsOptional() @IsBoolean() includeCard?:boolean;
 @IsIn(createRoles) role!:typeof createRoles[number];
 @ValidateIf(o=>o.role!=='ACCOUNTANT'||o.profileId!==undefined) @IsUUID() profileId?:string;
 @ValidateIf(o=>o.role==='ACCOUNTANT'||o.name!==undefined) @Trim() @IsString() @MinLength(1) @MaxLength(200) name?:string;
 @Transform(({value})=>typeof value==='string'?value.trim().toLowerCase():value) @Matches(/^[a-z0-9_.-]{3,64}$/) login!:string;
 @IsString() @MinLength(14) @MaxLength(128) password!:string;
}
export class UserVersion extends UserReason { @IsInt() @Min(0) version!:number; }
export class UserState extends UserVersion { @IsBoolean() active!:boolean; }
export class UserPermission extends UserVersion {
 @IsInt() @Min(0) journalVersion!:number;
 @IsInt() @Min(0) financeVersion!:number;
 @IsBoolean() journalRead!:boolean;
 @IsBoolean() journalCorrect!:boolean;
 @IsBoolean() journalExport!:boolean;
 @IsBoolean() journalReopen!:boolean;
 @IsBoolean() financeRead!:boolean;
 @IsBoolean() financeWrite!:boolean;
 @IsBoolean() financeExport!:boolean;
}
export class AdminProof extends UserVersion {
 @IsString() @MinLength(1) @MaxLength(128) currentPassword!:string;
 @Matches(/^\d{6}$/) code!:string;
}
export class ResetUserPassword extends AdminProof { @IsString() @MinLength(14) @MaxLength(128) password!:string; }
export class OwnPassword {
 @IsOptional() @IsString() @MinLength(1) @MaxLength(128) currentPassword?:string;
 @IsString() @MinLength(14) @MaxLength(128) password!:string;
 @IsOptional() @Matches(/^\d{6}$/) code?:string;
}
