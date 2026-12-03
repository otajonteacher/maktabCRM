import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { FinanceCommand } from './finance-dto';

const notes = [200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50];
export class CashCount {
  @IsIn(notes) note!: number;
  @IsInt() @Min(0) @Max(10000) count!: number;
}
export class CashQuery {
  @IsOptional() @IsUUID() walletId?: string;
  @IsOptional() @IsIn(['TODAY','WEEK','MONTH']) period?: string;
  @IsOptional() @IsIn(['INCOME','HANDOVER','PETTY','BOOK','SHIFT']) view?: string;
  @IsOptional() @IsString() @MaxLength(80) q?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() classId?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
export class CashShift extends FinanceCommand {
  @IsUUID() walletId!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(notes.length) @ArrayUnique((row: CashCount) => row?.note)
  @ValidateNested({ each: true }) @Type(() => CashCount) denominations?: CashCount[];
}
export class CashOrder extends CashShift {
  @IsIn(['OTHER','PETTY','HANDOVER','ACCOUNTANT_RECEIPT']) kind!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) amount!: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(90) party?: string;
  @IsOptional() @IsUUID() attachmentId?: string;
}
export class CashDecision extends FinanceCommand {
  @IsIn(['ACCEPT','RETURN']) result!: string;
  @IsOptional() @IsUUID() counterpartWalletId?: string;
}
export class CashWalletPolicy extends FinanceCommand {
  @IsUUID() walletId!: string;
  @IsInt() @Min(0) version!: number;
  @IsOptional() @Matches(/^\d{1,10}(\.\d{1,2})?$/) cashLimit?: string;
  @IsBoolean() pettyCash!: boolean;
}

export class PayoutQuery {
  @IsOptional() @IsUUID() walletId?: string;
  @IsOptional() @IsIn(['SALARY','ADVANCE','REFUND']) kind?: string;
  @IsOptional() @IsIn(['OPEN','PAID','CLOSED']) tab?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
export class PayoutAssign extends FinanceCommand {
  @IsIn(['SALARY','ADVANCE','REFUND']) kind!: string;
  @IsUUID() walletId!: string;
  @IsUUID() cashierId!: string;
  @IsUUID() recipientId!: string;
  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @Matches(/^\d{1,10}(\.\d{1,2})?$/) amount?: string;
}
export class PayoutDecision extends FinanceCommand {
  @IsIn(['ACCEPT','RETURN']) result!: string;
}
export class AdvanceSettlement extends FinanceCommand {
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) spent!: string;
  @IsUUID() attachmentId!: string;
}
