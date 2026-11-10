import { ConflictException } from "@nestjs/common";
import { maskedPhone } from "./security-catalog";
// Called only after the domain has authorized and loaded the current record.
// A displayed mask preserves the existing value; it never sets a new number.
export function restoreMaskedPhone(value: string, current: string) {
  if (!value.includes("•")) return value;
  if (value.replace(/\s/g, "") !== maskedPhone(current).replace(/\s/g, ""))
    throw new ConflictException();
  return current;
}
