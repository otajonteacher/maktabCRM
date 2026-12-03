import { Type, Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { moneyPattern, monthPattern } from './finance-rules';
const Trim = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
export class FinanceQuery {
    @IsOptional()
    @IsUUID()
    academicYearId?: string;
    @IsOptional()
    @IsUUID()
    classId?: string;
    @IsOptional()
    @IsUUID()
    studentId?: string;
    @IsOptional()
    @Matches(monthPattern)
    month?: string;
    @IsOptional()
    @Trim()
    @IsString()
    @MaxLength(80)
    q?: string;
    @IsOptional()
    @IsIn(['ALL', 'DEBT', 'ADVANCE', 'FREE', 'OVERDUE'])
    state?: string;
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(10000)
    page = 1;
}
export class FinanceCommand {
    @IsUUID()
    key!: string;
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
export class FinancePolicyBody extends FinanceCommand {
    @IsOptional() @IsBoolean() parentPaymentsVisible?: boolean;
    @IsInt()
    @Min(1)
    @Max(31)
    dueDay!: number;
    @IsInt()
    @Min(0)
    version!: number;
}
export class FinancePermissionBody extends FinanceCommand {
    @IsBoolean()
    canRead!: boolean;
    @IsBoolean()
    canWrite!: boolean;
    @IsBoolean()
    canExport!: boolean;
    @IsInt()
    @Min(0)
    version!: number;
}
export class FinanceServiceBody extends FinanceCommand {
    @Trim()
    @Matches(/^[A-Z][A-Z0-9_]{1,29}$/)
    code!: string;
    @Trim()
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    name!: string;
    @IsOptional()
    @IsBoolean()
    active?: boolean;
    @IsOptional()
    @IsInt()
    @Min(0)
    version?: number;
}
export class FinanceTariffBody extends FinanceCommand {
    @IsArray() @ArrayMinSize(1) @ArrayMaxSize(11) @ArrayUnique() @IsInt({each:true}) @Min(1,{each:true}) @Max(11,{each:true}) grades:number[]=[1,2,3,4,5,6,7,8,9,10,11];
    @IsOptional() @Matches(monthPattern) endMonth?:string;
    @IsUUID()
    serviceId!: string;
    @IsString()
    @Matches(moneyPattern)
    amount!: string;
    @Matches(monthPattern)
    startMonth!: string;
}
export class FinanceContractBody extends FinanceCommand {
    @IsUUID()
    studentId!: string;
    @IsUUID()
    academicYearId!: string;
    @IsUUID()
    payerId!: string;
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(24)
    @ArrayUnique()
    @Matches(monthPattern, { each: true })
    billMonths!: string[];
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(10)
    @ArrayUnique()
    @IsUUID('all', { each: true })
    serviceIds!: string[];
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(31)
    dueDay?: number;
    @IsOptional()
    @IsInt()
    @Min(0)
    version?: number;
}
export class FinanceContractStateBody extends FinanceCommand {
    @IsIn(['ACTIVE', 'ENDED'])
    status!: string;
    @IsInt()
    @Min(0)
    version!: number;
}
export class FinanceDiscountBody extends FinanceCommand {
    @IsOptional() @IsUUID() attachmentId?: string;
    @IsOptional() @IsBoolean() documented?: boolean;
    @IsUUID()
    contractId!: string;
    @IsUUID()
    serviceId!: string;
    @IsIn(['PERCENT', 'FIXED'])
    kind!: string;
    @IsString()
    @Matches(moneyPattern)
    value!: string;
    @Matches(monthPattern)
    fromMonth!: string;
    @Matches(monthPattern)
    toMonth!: string;
    @IsOptional()
    @IsBoolean()
    active?: boolean;
    @IsOptional()
    @IsInt()
    @Min(0)
    version?: number;
}
export class FinanceGenerateBody extends FinanceCommand {
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ArrayUnique()
    @IsUUID('all', { each: true })
    contractIds!: string[];
    @Matches(monthPattern)
    month!: string;
}
export class FinanceVersionItem {
    @IsUUID()
    id!: string;
    @IsInt()
    @Min(0)
    version!: number;
}
export class FinanceIssueBody extends FinanceCommand {
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => FinanceVersionItem)
    invoices!: FinanceVersionItem[];
}
export class FinanceAllocationItem {
    @IsUUID()
    invoiceId!: string;
    @IsString()
    @Matches(moneyPattern)
    amount!: string;
}
export class FinancePaymentBody extends FinanceCommand {
    @IsOptional() @IsUUID() walletId?: string;
    @IsUUID()
    studentId!: string;
    @Trim()
    @IsString()
    @MinLength(1)
    @MaxLength(200)
    payerName!: string;
    @IsString()
    @Matches(moneyPattern)
    amount!: string;
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    date!: string;
    @IsIn(['CASH', 'BANK', 'TERMINAL'])
    method!: string;
    @Trim()
    @IsString()
    @MaxLength(150)
    reference = '';
    @Trim()
    @IsString()
    @MaxLength(500)
    note = '';
    @IsBoolean()
    confirmed!: boolean;
    @IsArray()
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => FinanceAllocationItem)
    allocations: FinanceAllocationItem[] = [];
}
export class FinanceDraftBody extends FinanceCommand {
    @IsInt()
    @Min(0)
    version!: number;
    @IsIn(['CONFIRM', 'CANCEL'])
    action!: string;
    @IsArray()
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => FinanceAllocationItem)
    allocations: FinanceAllocationItem[] = [];
}
export class FinanceAllocateBody extends FinanceCommand {
    @IsUUID()
    fundingId!: string;
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => FinanceAllocationItem)
    allocations!: FinanceAllocationItem[];
}
export class FinanceAdjustmentBody extends FinanceCommand {
    @IsUUID()
    invoiceId!: string;
    @IsIn(['INCREASE', 'REDUCE'])
    direction!: string;
    @IsString()
    @Matches(moneyPattern)
    amount!: string;
}
export class FinanceSourceBody extends FinanceCommand {
    @IsUUID()
    sourceId!: string;
}
export class FinanceRefundBody extends FinanceSourceBody {
    @IsString()
    @Matches(moneyPattern)
    amount!: string;
}
export class FinanceOpeningBody extends FinanceCommand {
    @IsUUID()
    studentId!: string;
    @IsString()
    @Matches(moneyPattern)
    debt!: string;
    @IsString()
    @Matches(moneyPattern)
    advance!: string;
    @Matches(/^20\d{2}-\d{2}-\d{2}$/)
    @IsDateString({ strict: true })
    date!: string;
}
export class FinanceTargetBody extends FinanceCommand {
    @IsUUID()
    invoiceId!: string;
}
export class FinanceApprovalBody extends FinanceCommand {
    @IsIn(['TARIFF', 'DISCOUNT', 'CONTRACT', 'ADJUSTMENT', 'CANCEL_INVOICE', 'REVERSE', 'REFUND', 'OPENING'])
    kind!: string;
    @IsOptional()
    @IsUUID()
    targetId?: string;
    @IsObject()
    data!: Record<string, unknown>;
    @IsBoolean()
    approveNow = false;
}
export class FinanceDecisionBody extends FinanceCommand {
    @IsInt()
    @Min(0)
    version!: number;
    @IsIn(['APPROVE', 'REJECT'])
    action!: string;
}
export class FinanceExecuteBody extends FinanceCommand {
    @IsInt()
    @Min(0)
    version!: number;
    @Trim()
    @IsString()
    @MinLength(3)
    @MaxLength(150)
    reference!: string;
    @IsIn(['CASH', 'BANK', 'TERMINAL'])
    method!: string;
}
export class FinancePeriodBody extends FinanceCommand {
    @Matches(monthPattern)
    month!: string;
    @IsIn(['CLOSE', 'REOPEN'])
    action!: string;
    @IsInt()
    @Min(0)
    version!: number;
}
export class FinanceExportBody extends FinanceQuery {
    @Trim()
    @IsString()
    @MinLength(5)
    @MaxLength(300)
    reason!: string;
}
export class FinanceAccountBody extends FinanceCommand {
    @Trim()
    @Matches(/^[a-zA-Z0-9_.-]{3,64}$/)
    login!: string;
    @Trim()
    @IsString()
    @MinLength(1)
    @MaxLength(200)
    name!: string;
    @IsString()
    @MinLength(14)
    @MaxLength(128)
    password!: string;
}
export class FinanceAccountStateBody extends FinanceCommand {
    @IsBoolean()
    active!: boolean;
    @IsInt()
    @Min(0)
    version!: number;
}
