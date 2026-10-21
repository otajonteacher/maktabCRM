import {formatMoney} from './finance';
export function remainingDays(end:string,today:string){return Math.max(0,Math.ceil((new Date(end.slice(0,10)+'T00:00:00Z').getTime()-new Date(today+'T00:00:00Z').getTime())/86400000))}
export function compactMoney(value:string){
 // Exact decimal rounding for display; floating point is only used by charts.
 const negative=value.startsWith('-'),[whole,fraction='']=value.replace(/^-/, '').split('.'),minor=BigInt(whole||'0')*BigInt(100)+BigInt(fraction.padEnd(2,'0').slice(0,2));
 for(const [unit,label]of [[BigInt(100000000000),'mlrd'],[BigInt(100000000),'mln']] as const){if(minor>=unit){const rounded=(minor*BigInt(10)+unit/BigInt(2))/unit;return (negative?'−':'')+String(rounded/BigInt(10))+(rounded%BigInt(10)?','+String(rounded%BigInt(10)):'')+' '+label}}
 return formatMoney(value);
}
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
export function dashboardMonth(month:string){return months[Number(month.slice(5,7))-1]+' '+month.slice(0,4)}
export function dashboardDay(date:string,short=false){const day=new Date(date+'T12:00:00Z').getUTCDay();return short?['Yak','Dush','Sesh','Chor','Pay','Jum','Shan'][day]+' '+Number(date.slice(8,10)):['Yakshanba','Dushanba','Seshanba','Chorshanba','Payshanba','Juma','Shanba'][day]+', '+Number(date.slice(8,10))+'-'+months[Number(date.slice(5,7))-1]+' '+date.slice(0,4)}
export function dashboardScore(value:number){return value.toFixed(1).replace('.',',')}
