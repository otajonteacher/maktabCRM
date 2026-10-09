export type Audit = {id: string; actorName: string; actorRole: string; action: string; entityId: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; reason: string | null; createdAt: string};
export type AuditPage = {items: Audit[]; nextCursor: string | null};
export const actionNames: Record<string, string> = {
  DIRECTOR_CREATED: 'Direktor yaratildi', MFA_ENABLED: 'Autentifikator ulandi', LOGIN: 'Tizimga kirdi',
  RECOVERY_LOGIN: 'Zaxira kodi bilan kirdi', LOGOUT: 'Tizimdan chiqdi', LOGIN_DENIED: 'Kirish rad etildi',
  ACCESS_DENIED: 'Amalga ruxsat rad etildi', SCHOOL_UPDATED: 'Maktab sozlamalari o‘zgardi',
  ACADEMIC_YEAR_CREATED: 'O‘quv yili yaratildi', ACADEMIC_YEAR_UPDATED: 'O‘quv yili o‘zgardi',
  TERM_CREATED: 'Chorak yaratildi', TERM_UPDATED: 'Chorak o‘zgardi',
  SUBJECT_CREATED: 'Fan yaratildi', SUBJECT_UPDATED: 'Fan o‘zgardi',
  ROOM_CREATED: 'Xona yaratildi', ROOM_UPDATED: 'Xona o‘zgardi',
  SUBJECT_DELETED: 'Fan o‘chirildi', ROOM_DELETED: 'Xona o‘chirildi',
  CLASS_CREATED: 'Sinf yaratildi', CLASS_UPDATED: 'Sinf o‘zgardi',
};
export const roleNames: Record<string, string> = {DIRECTOR: 'Direktor', ASSISTANT: 'Yordamchi admin', TEACHER: 'O‘qituvchi', ACCOUNTANT: 'Buxgalter', PARENT: 'Ota-ona', STUDENT: 'O‘quvchi', ANONYMOUS: 'Kirish urinishi'};
export const fieldNames: Record<string, string> = {name: 'Nom', shortName: 'Qisqa nom', slogan: 'Shior', color: 'Rang', startDate: 'Boshlanish sanasi', endDate: 'Tugash sanasi', status: 'Holat', code: 'Kod', order: 'Chorak tartibi', capacity: 'Sig‘im', type: 'Xona turi', active: 'Faollik', grade: 'Sinf bosqichi', label: 'Sinf belgisi', shift: 'Smena', mainRoomId: 'Asosiy xona IDsi', academicYearId: 'O‘quv yili IDsi'};
const valueNames: Record<string, string> = {DRAFT:'Qoralama', ACTIVE:'Faol', CLOSED:'Yopilgan', ARCHIVED:'Arxiv', PLANNED:'Rejalashtirilgan', OPEN:'Ochiq', MORNING:'1-smena', AFTERNOON:'2-smena', FULL_DAY:'To‘liq kun', GENERAL:'Dars xonasi', LAB:'Laboratoriya', SPORT:'Sport xonasi', OTHER:'Boshqa'};
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Ha' : 'Yo‘q';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
export function changes(event: Audit) {
  function formatted(key: string, value: unknown) {
    if (['status','shift','type'].includes(key) && typeof value === 'string') return valueNames[value] ?? value;
    if (['startDate','endDate'].includes(key) && typeof value === 'string') return value.slice(0,10).split('-').reverse().join('.');
    return displayValue(value);
  }
  const keys=new Set([...Object.keys(event.before??{}),...Object.keys(event.after??{})]);
  return [...keys].filter(key => !['id','version'].includes(key)&&JSON.stringify(event.before?.[key]) !== JSON.stringify(event.after?.[key])).map(key => ({key, label: fieldNames[key] ?? key, before: formatted(key,event.before?.[key]), after: formatted(key,event.after?.[key])}));
}
export function changeSummary(event: Audit) {return changes(event).map(row => `${row.label}: ${row.before} → ${row.after}`).join(' · ') || '—';}
