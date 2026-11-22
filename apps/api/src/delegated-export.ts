import { AuthRequest } from "./security";
import { SecurityModule, maskedPhone } from "./security-catalog";
// Binary exports bypass JSON projection. Apply the same private-field choices
// before encoding a file for an explicitly delegated employee.
export function employeeExportTable(
  r: AuthRequest,
  module: SecurityModule,
  table: string[][],
) {
  const grant = r.permissions?.find((g) => g.module === module);
  if (r.actor.role === "DIRECTOR" || !grant?.delegated || !table.length)
    return table;
  const fields = grant.fields;
  const privateColumn = (title: string, value: string) => {
    const name = title.toLocaleLowerCase(),
      phone = module === "staff" ? "staffPhone" : "guardianPhone";
    if (name.includes("telefon"))
      return fields[phone] === "HIDDEN" ? "" : maskedPhone(value);
    if (name.includes("telegram") || name.includes("email"))
      return fields[phone] === "VISIBLE" ? value : "";
    if (name.includes("tug"))
      return fields.birthDate === "VISIBLE"
        ? value
        : fields.birthDate === "MASKED" && value
          ? value.slice(0, 4) + "-••-••"
          : "";
    if (name.includes("manzil"))
      return fields.address === "VISIBLE"
        ? value
        : fields.address === "MASKED"
          ? "Niqoblangan"
          : "";
    if (name.includes("pasport") || name.includes("hujjat raqami"))
      return fields.document === "VISIBLE"
        ? value
        : fields.document === "MASKED"
          ? "••••"
          : "";
    if (/maosh|oylik|ish haqi|stavka/.test(name) && fields.salary !== "VISIBLE")
      return "";
    if (name.includes("qarz") && fields.debt !== "VISIBLE") return "";
    if (name === "login" && /^\+?\d{9,15}$/.test(value))
      return maskedPhone(value);
    return value;
  };
  for (let i = 1; i < table.length; i++)
    table[i] = table[i].map((v, c) => privateColumn(table[0][c] ?? "", v));
  return table;
}
