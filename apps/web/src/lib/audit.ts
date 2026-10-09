export type Audit = {id: string; actorName: string; actorRole: string; action: string; entityId: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; createdAt: string};
export type AuditPage = {items: Audit[]; nextCursor: string | null};
export const actionNames: Record<string, string> = {
  DIRECTOR_CREATED: 'Direktor yaratildi', MFA_ENABLED: 'Autentifikator ulandi', LOGIN: 'Tizimga kirdi',
  RECOVERY_LOGIN: 'Zaxira kodi bilan kirdi', LOGOUT: 'Tizimdan chiqdi', LOGIN_DENIED: 'Kirish rad etildi',
  ACCESS_DENIED: 'Amalga ruxsat rad etildi', SCHOOL_UPDATED: 'Maktab sozlamalari o‘zgardi',
};
export const roleNames: Record<string, string> = {DIRECTOR: 'Direktor', ASSISTANT: 'Yordamchi admin', TEACHER: 'O‘qituvchi', ACCOUNTANT: 'Buxgalter', PARENT: 'Ota-ona', STUDENT: 'O‘quvchi', ANONYMOUS: 'Kirish urinishi'};
export const fieldNames: Record<string, string> = {name: 'Nom', shortName: 'Qisqa nom', slogan: 'Shior', color: 'Rang'};
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
export function changes(event: Audit) {
  return Object.entries(event.after ?? {}).filter(([key, value]) => JSON.stringify(event.before?.[key]) !== JSON.stringify(value)).map(([key, value]) => ({key, label: fieldNames[key] ?? key, before: displayValue(event.before?.[key]), after: displayValue(value)}));
}
export function changeSummary(event: Audit) {return changes(event).map(row => `${row.label}: ${row.before} → ${row.after}`).join(' · ') || '—';}
