const dateFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'});
const minuteFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tashkent',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function schoolClock(now=new Date()){const date=dateFormatter.format(now),time=minuteFormatter.format(now);return {date,time,minute:Number(time.slice(0,2))*60+Number(time.slice(3))}}
