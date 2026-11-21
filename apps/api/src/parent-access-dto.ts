import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
export class ParentAccessPreview {
  @IsArray()
  @ArrayMaxSize(10000)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  ids: string[] = [];
}
export class ParentCredentialTarget {
  @IsUUID() id!: string;
  @IsInt() @Min(0) version!: number;
}
export class ParentIssue {
  @IsUUID() requestKey!: string;
  @IsIn(["ISSUE", "RESET"]) mode: "ISSUE" | "RESET" = "ISSUE";
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(25)
  @ArrayUnique((r: ParentCredentialTarget) => r.id)
  @ValidateNested({ each: true })
  @Type(() => ParentCredentialTarget)
  parents!: ParentCredentialTarget[];
  @IsString() @MinLength(5) @MaxLength(300) reason = 'Ota-onalarga login va vaqtinchalik parol yaratish';
}
export class ParentPackageExport extends ParentAccessPreview {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(400)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  packageIds!: string[];
  @IsString() @MinLength(5) @MaxLength(300) reason = 'Ota-ona login kartalarini chop etib shaxsan tarqatish';
}
