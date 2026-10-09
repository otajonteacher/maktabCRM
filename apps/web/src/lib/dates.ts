const months = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const shortMonths = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
function parts(date: Date) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(date).map(part => [part.type, part.value]));
}
export function schoolDate(date: Date, short = false) {
  const p = parts(date);
  return `${Number(p.day)} ${(short ? shortMonths : months)[Number(p.month) - 1]}`;
}
export function auditDate(value: string) {
  const p = parts(new Date(value));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
}
