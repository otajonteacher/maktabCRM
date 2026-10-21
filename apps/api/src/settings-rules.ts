import {HttpException} from '@nestjs/common';
export class SettingsError extends HttpException{constructor(message:string,status=400){super({code:'SETTINGS_INVALID',message},status)}}
const letters:Record<string,string>={'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'yo','ж':'j','з':'z','и':'i','й':'y','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'x','ц':'ts','ч':'ch','ш':'sh','щ':'sh','ъ':'','ы':'i','ь':'','э':'e','ю':'yu','я':'ya','ў':'o','қ':'q','ғ':'g','ҳ':'h'};
export function latinWords(name:string){return name.normalize('NFKC').toLowerCase().replace(/[а-яёўқғҳъь]/g,s=>letters[s]??'').replace(/[‘’ʻʼ`ʹ'\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean)}
export function catalogCode(name:string,kind:'subjects'|'rooms'){
 const words=latinWords(name);if(!words.length)throw new SettingsError('Nomda lotinga o‘giriladigan harf yoki raqam bo‘lsin.');
 if(kind==='rooms'){const number=words.findIndex(w=>/^\d+[a-z]?$/.test(w));if(number>=0){let part=words[number];if(/^\d+$/.test(part)&&/^[a-z]$/.test(words[number+1]||''))part+=words[number+1];return ('room'+part).slice(0,35)}return words.join('_').slice(0,35)}
 return (words.length===1?words[0].slice(0,5):words.slice(0,2).map(w=>w.slice(0,3)).join('_')).slice(0,35);
}
export function calendarStatus(term:{startDate:Date;endDate:Date},today:string){return today<term.startDate.toISOString().slice(0,10)?'PLANNED':today>term.endDate.toISOString().slice(0,10)?'ENDED':'CURRENT'}
export function effectiveTerm<T extends {autoCalendar?:boolean;startDate:Date;endDate:Date;status:string}>(term:T,today:string):T{if(!term.autoCalendar||term.status==='CLOSED')return term;const phase=calendarStatus(term,today);return {...term,status:phase==='CURRENT'?'OPEN':phase==='ENDED'?'CLOSED':'PLANNED'}}
export function termLocked(term:{autoCalendar?:boolean;startDate:Date;endDate:Date;status:string;academicYear?:{status:string}},state:{closedAt:Date|null;reopenedUntil?:Date|null}|null,today:string,now=new Date()){
 if(term.autoCalendar&&term.academicYear&&term.academicYear.status!=='ACTIVE')return true;
 if(state?.closedAt)return true;if(term.autoCalendar&&(calendarStatus(term,today)!=='CURRENT'||term.status==='CLOSED'))return !(state?.reopenedUntil&&state.reopenedUntil>now);
 return term.status==='CLOSED'&&!state;
}
