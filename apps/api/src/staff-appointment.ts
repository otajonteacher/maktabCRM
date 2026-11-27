import { securityRoles } from "./security-catalog";

export const staffTypes = {
  TEACHER: securityRoles.TEACHER[0],
  HOMEROOM: securityRoles.HOMEROOM[0],
  MMIBDO: "MMIBDO‘",
  OIBDO: "O‘IBDO‘",
  ACCOUNTANT: securityRoles.ACCOUNTANT[0],
  CASHIER: securityRoles.CASHIER[0],
  RECEPTION: securityRoles.RECEPTION[0],
  ADMIN: securityRoles.ADMIN[0],
  AUDITOR: securityRoles.AUDITOR[0],
  LIMITED: securityRoles.LIMITED[0],
  OTHER: "Boshqa",
} as const;

export const ordinaryStaffTypes = ["TEACHER", "LIMITED", "OTHER"];
export const newStaffTypes = ["HOMEROOM", "RECEPTION", "ADMIN", "AUDITOR", "LIMITED"];
export const isTeachingStaffType = (type: string) => type === "TEACHER" || type === "HOMEROOM";
export const isSensitiveStaffAppointment = (type: unknown) =>
  typeof type === "string" && Object.hasOwn(staffTypes, type) && !ordinaryStaffTypes.includes(type);

export function staffCabinetRole(type: string, kind?: string) {
  if (type === "HOMEROOM") return "HOMEROOM";
  if (type === "TEACHER" || kind === "TEACHER") return "TEACHER";
  if (type === "MMIBDO" || type === "OIBDO") return "DEPUTY";
  if (["ACCOUNTANT", "CASHIER", "RECEPTION", "ADMIN", "AUDITOR"].includes(type)) return type;
  return "LIMITED";
}
