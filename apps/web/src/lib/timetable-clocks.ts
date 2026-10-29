export type ClockRow={ordinal:number;start:string;end:string;pause:string};
export const clockMinutes=(v:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):NaN;
const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export function clockRows(count:number,start:string,duration:string,pause:string):ClockRow[]{const a=clockMinutes(start),d=Number(duration),p=Number(pause);if(!duration||!pause||!Number.isInteger(d)||d<5||d>180||!Number.isInteger(p)||p<0||p>180||!Number.isFinite(a)||count<1||count>30||a+count*d+(count-1)*p>=1440)throw Error('Vaqtlarni to‘g‘ri kiriting. Darslar kun chegarasidan chiqmasin.');return Array.from({length:count},(_,i)=>({ordinal:i+1,start:clock(a+i*(d+p)),end:clock(a+i*(d+p)+d),pause:i===count-1?'':pause}))}
export function changeClock(rows:ClockRow[],index:number,key:'start'|'end'|'pause',value:string){const copy=rows.map(r=>({...r}));copy[index][key]=value;
 const originalDuration=clockMinutes(rows[index].end)-clockMinutes(rows[index].start);
 if(key==='start'&&Number.isFinite(clockMinutes(value))&&originalDuration>0)copy[index].end=clock(clockMinutes(value)+originalDuration);
 const from=clockMinutes(copy[index].start),end=clockMinutes(copy[index].end);if(!Number.isFinite(from)||!Number.isFinite(end)||end<=from||end>=1440||key==='pause'&&(value===''||!/^\d+$/.test(value)||Number(value)>180))return copy;
 let at=end+Number(copy[index].pause||0);
 for(let i=index+1;i<copy.length;i++){const duration=clockMinutes(rows[i].end)-clockMinutes(rows[i].start);if(!Number.isFinite(at)||duration<=0||at+duration>=1440)throw Error('Keyingi darslar kun chegarasidan chiqmoqda. Tanaffus yoki vaqtni kamaytiring.');copy[i].start=clock(at);copy[i].end=clock(at+duration);at+=duration+Number(copy[i].pause||0)}return copy;
}
