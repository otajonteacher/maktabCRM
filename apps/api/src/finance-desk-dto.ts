import { Type, Transform } from "class-transformer";
import {
  IsString,
  IsBoolean,
  IsUUID,
  IsOptional,
  IsIn,
  IsInt,
  Min,
  Max,
  MinLength,
  MaxLength,
  Matches,
  IsISO8601,
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  ValidateNested,
  ArrayUnique,
} from "class-validator";
import { FinanceCommand, FinancePaymentBody } from "./finance-dto";
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class DeskQuery {
  @Matches(/^20\d\d-(0[1-9]|1[0-2])$/) month!: string;
  @IsOptional() @IsIn(["SUMMARY"]) studentView?: string;
  @IsOptional() @IsIn(["TODAY", "REVERSED"]) paymentView?: string;
  @IsOptional() @IsUUID() walletId?: string;
  @IsOptional() @IsUUID() yearId?: string;
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional()
  @IsIn([
    "ALL",
    "DRAFT",
    "PENDING",
    "APPROVED",
    "RETURNED",
    "PAID",
    "CLOSED",
    "ISSUED",
    "ACTIVE",
    "ENDED",
    "EXPIRED",
    "OVERDUE",
    "UNPAID",
    "CASH",
    "BANK",
    "TERMINAL",
    "PAYMENT",
    "REFUND",
    "EXPENSE",
    "PAYROLL",
  ])
  status?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) category?: string;
  @IsOptional() @IsIn(["ALL", "1-7", "8-30", "31-60", "60+"]) age?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @IsOptional() @IsIn(["XLSX", "PDF"]) format?: string;
  @IsOptional() @IsIn(["DATE_DESC", "NAME_ASC", "AMOUNT_DESC"]) sort?: string;
}
export class DeskWallet extends FinanceCommand {
  @Trim() @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsIn(["CASH", "BANK"]) kind!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) opening = "0";
  @IsOptional() @Matches(/^\d{1,10}(\.\d{1,2})?$/) cashLimit?: string;
  @IsOptional() @IsBoolean() pettyCash?: boolean;
  @Matches(/^20\d\d-\d\d-\d\d$/) @IsISO8601({ strict: true }) date!: string;
}
export class DeskGrant extends FinanceCommand {
  @IsBoolean() active = true;
  @IsInt() @Min(0) version = 0;
  @IsUUID() userId!: string;
  @IsUUID() walletId!: string;
}
export class DeskBudget extends FinanceCommand {
  @Matches(/^20\d\d-(0[1-9]|1[0-2])$/) month!: string;
  @Trim() @IsString() @MinLength(2) @MaxLength(100) category!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) amount!: string;
  @IsInt() @Min(0) version = 0;
}
export class DeskExpense extends FinanceCommand {
  @IsOptional() @IsUUID() id?: string;
  @IsInt() @Min(0) version = 0;
  @Trim() @IsString() @MinLength(2) @MaxLength(100) category!: string;
  @Trim() @IsString() @MinLength(2) @MaxLength(200) recipient!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) amount!: string;
  @IsUUID() walletId!: string;
  @Matches(/^20\d\d-\d\d-\d\d$/) @IsISO8601({ strict: true }) date!: string;
  @IsOptional() @IsUUID() attachmentId?: string;
  @IsIn(["DRAFT", "PENDING"]) status = "DRAFT";
}
export class DeskDecision extends FinanceCommand {
  @IsInt() @Min(0) version!: number;
  @IsIn(["SUBMIT", "APPROVE", "RETURN", "PAY", "CLOSE", "REOPEN"])
  action!: string;
  @IsOptional() @IsUUID() walletId?: string;
  @IsOptional()
  @Matches(/^20\d\d-\d\d-\d\d$/)
  @IsISO8601({ strict: true })
  date?: string;
  @Trim() @IsString() @MaxLength(150) reference = "";
}
export class DeskSalary extends FinanceCommand {
  @IsUUID() staffId!: string;
  @Matches(/^20\d\d-(0[1-9]|1[0-2])$/) month!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) base!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) extra = "0";
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) deduction = "0";
  @IsInt() @Min(0) version = 0;
}
export class DeskCalculate extends FinanceCommand {
  @Matches(/^20\d\d-(0[1-9]|1[0-2])$/) month!: string;
  @IsInt() @Min(0) version = 0;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(10)
  @IsUUID("all", { each: true })
  adviceIds: string[] = [];
}
export class DeskPayment extends FinancePaymentBody {
  @IsOptional() @Matches(/^\d{1,10}(\.\d{1,2})?$/) tendered?: string;
  @IsUUID() walletId = "";
}
export class DeskTransfer extends FinanceCommand {
  @IsUUID() fromId!: string;
  @IsUUID() toId!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) amount!: string;
  @Matches(/^20\d\d-\d\d-\d\d$/) @IsISO8601({ strict: true }) date!: string;
}
export class DeskReminder extends FinanceCommand {
  @IsBoolean() sms = false;
  @Matches(/^20\d\d-(0[1-9]|1[0-2])$/) month!: string;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID("all", { each: true })
  studentIds: string[] = [];
  @Matches(/^[a-f0-9]{64}$/) fingerprint!: string;
}

export class DeskSalaryRate extends FinanceCommand {
  @IsUUID() staffId!: string;
  @Matches(/^20\d\d-(0[1-9]|1[0-2])$/) month!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) base!: string;
  @IsInt() @Min(0) revision = 0;
}

class DeskInstallment {
  @Matches(/^20\d\d-\d\d-\d\d$/) @IsISO8601({ strict: true }) due!: string;
  @Matches(/^\d{1,10}(\.\d{1,2})?$/) amount!: string;
}

export class DeskPaymentPlan extends FinanceCommand {
  @IsUUID() studentId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(24) @ValidateNested({ each: true })
  @Type(() => DeskInstallment) installments!: DeskInstallment[];
}

export class DeskCashierRequest extends FinanceCommand {
  @IsIn(["PAYMENT_REVERSAL", "CASH_DIFFERENCE"]) kind!: string;
  @IsUUID() walletId!: string;
  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @Matches(/^-?\d{1,10}(\.\d{1,2})?$/) difference?: string;
}

export class DeskCashierDecision extends FinanceCommand {
  @IsIn(["APPROVE", "RETURN"]) action!: string;
}
