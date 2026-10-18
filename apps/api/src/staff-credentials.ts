import {randomInt} from 'node:crypto';
import {receiptPdf} from './finance-pdf';
import {config} from './config';

export function temporaryPassword(){
 const groups=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','@#%!?'];
 const alphabet=groups.join(''),chars=groups.map(g=>g[randomInt(g.length)]);
 while(chars.length<14)chars.push(alphabet[randomInt(alphabet.length)]);
 for(let i=chars.length-1;i>0;i--){const j=randomInt(i+1);[chars[i],chars[j]]=[chars[j],chars[i]]}
 return chars.join('');
}
export function teacherLoginStem(firstName:string){
 const alphabet:Record<string,string>={'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'yo','ж':'j','з':'z','и':'i','й':'y','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'x','ц':'ts','ч':'ch','ш':'sh','щ':'sh','ъ':'','ь':'','ы':'i','э':'e','ю':'yu','я':'ya','ў':'o','ғ':'g','қ':'q','ҳ':'h'};
 const name=[...firstName.toLowerCase()].map(c=>alphabet[c]??c).join('').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'').slice(0,48)||'xodim';
 return name+'teacher';
}
export type IssuedCard={id:string;name:string;login:string;role:string;version:number;password?:string};
const roles:Record<string,string>={TEACHER:'O‘qituvchi',ASSISTANT:'Yordamchi',ACCOUNTANT:'Buxgalter'};
export function staffCardsPdf(cards:IssuedCard[]){
 return receiptPdf([],{footer:'Maxfiy kirish kartalari · vakolatli xodimga shaxsan bering',maxLines:0,maxWrapped:0,cardGroups:cards.map(c=>[
  'MaktabCRM · '+(roles[c.role]||'Xodim'),c.name,'Login: '+c.login,
  c.password?'Vaqtinchalik parol: '+c.password:'Shaxsiy parol maxfiy saqlanadi.',
  'Kirish: '+config.origin+'/login',
  c.password?'Birinchi kirishda parolni almashtiring.':'Parol unutilsa, direktorga murojaat qiling.'
 ])});
}
