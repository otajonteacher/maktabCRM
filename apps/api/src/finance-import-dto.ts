import { Transform } from "class-transformer";
import { IsIn, IsBoolean, Matches } from "class-validator";
import { FinanceCommand } from "./finance-dto";
import { financeKinds, FinanceImportKind } from "./finance-import-schema";
export class FinanceImportQuery {
  @IsIn(financeKinds) kind!: FinanceImportKind;
  @Transform(({ value }) =>
    value === true || value === "true"
      ? true
      : value === false || value === "false" || value === undefined
        ? false
        : value,
  )
  @IsBoolean()
  update = false;
}
export class FinanceImportConfirm extends FinanceCommand {
  @Matches(/^[a-f0-9]{64}$/) fingerprint!: string;
  @IsBoolean() repeatNew = false;
}
