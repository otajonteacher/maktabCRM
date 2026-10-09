export type StaffKind = "TEACHER" | "STAFF";
export type Staff = {
  id: string;
  employeeNo: string;
  lastName: string;
  firstName: string;
  middleName: string;
  kind: StaffKind;
  position: string;
  startDate: string;
  endDate: string | null;
  active: boolean;
  version: number;
  _count: { subjects: number };
};
export type StaffDetail = Staff & {
  phone: string;
  subjects: {
    subject: { id: string; code: string; name: string; active: boolean };
  }[];
};
export type StaffSummary = {
  total: number;
  teachers: number;
  others: number;
  archived: number;
};
export const staffName = (
  row: Pick<Staff, "lastName" | "firstName" | "middleName">,
) => [row.lastName, row.firstName, row.middleName].filter(Boolean).join(" ");
