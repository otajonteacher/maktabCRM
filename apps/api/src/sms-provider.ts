import {Injectable} from '@nestjs/common';
// Endpoint and HTTPS are fixed: user input never chooses a destination.
@Injectable()
export class SmsProvider {
 ready(){return process.env.SMS_PROVIDER==='eskiz'&&!!process.env.ESKIZ_TOKEN&&!!process.env.ESKIZ_SENDER}
 async request(path:string,body:URLSearchParams){
  const response=await fetch('https://notify.eskiz.uz/api/'+path,{method:'POST',headers:{authorization:'Bearer '+process.env.ESKIZ_TOKEN},body,redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok){await response.body?.cancel();throw Error('SMS_PROVIDER_UNAVAILABLE')}
  const reader=response.body?.getReader();if(!reader)throw Error('SMS_PROVIDER_RESPONSE');
  let size=0;const parts:Uint8Array[]=[];try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>262144)throw Error('SMS_PROVIDER_RESPONSE');parts.push(next.value)}}finally{await reader.cancel()}
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
 }
 async send(phone:string,text:string):Promise<{state:'ACCEPTED'|'FAILED'|'UNKNOWN';id?:string}>{
  if(!this.ready())return {state:'UNKNOWN'};
  try{const data=await this.request('message/sms/send',new URLSearchParams({mobile_phone:phone,message:text,from:process.env.ESKIZ_SENDER!}));
   if(data.status==='waiting'&&typeof data.id==='string'&&data.id.length<=160)return {state:'ACCEPTED',id:data.id};
   return {state:data.status==='fail'?'FAILED':'UNKNOWN'};
  }catch{return {state:'UNKNOWN'}}
 }
 async statuses(date:string,page:number){
  if(!this.ready())return [];
  const data=await this.request('message/sms/get-user-messages',new URLSearchParams({start_date:date+' 00:00',end_date:date+' 23:59',page_size:'100',count:String((page-1)*100)}));
  const rows=data?.data?.result;if(!Array.isArray(rows)||rows.length>100)throw Error('SMS_PROVIDER_RESPONSE');
  return rows.filter((r:unknown):r is {request_id:string;status:string;to:string}=>!!r&&typeof r==='object'&&typeof (r as any).request_id==='string'&&typeof (r as any).status==='string'&&typeof (r as any).to==='string').map(r=>({id:r.request_id,state:r.status==='DELIVRD'?'DELIVERED':['UNDELIV','EXPIRED','REJECTD','DELETED'].includes(r.status)?'FAILED':'ACCEPTED',phone:r.to}));
 }
}
