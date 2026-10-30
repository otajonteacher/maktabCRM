import {Body,CallHandler,Controller,ExecutionContext,Injectable,NestInterceptor,Post,Query,Req,Res,UploadedFile,UseGuards,UseInterceptors} from '@nestjs/common';
import {FileInterceptor} from '@nestjs/platform-express';
import {Response} from 'express';
import {defer,finalize,switchMap} from 'rxjs';
import {randomUUID} from 'node:crypto';
import {Authenticated,AuthRequest} from './security';
import {TimetableService,TimetableManagementGuard} from './timetable';
import {TimetableImportScope,TimetableSave} from './timetable-dto';
import {ImportUploadSlots} from './import-upload';
import {parseInWorker,templateParts,zipParts,XLSX_LIMIT} from './teacher-xlsx';
import {XLSX_MIME} from './xlsx-workbook';
import {ScheduleImportError} from './schedule-import';
import {TEntry,validateTimetable} from './timetable-engine';
import {SettingsError} from './settings-rules';
const normalized=(v:string)=>v.normalize('NFKC').replace(/[‘’ʻʼ`]/g,"'").trim().replace(/\s+/g,' ').toLocaleLowerCase('uz');
@Injectable()
export class TimetableUploadLimit implements NestInterceptor {
 constructor(private slots:ImportUploadSlots){}
 intercept(ctx:ExecutionContext,next:CallHandler){const r=ctx.switchToHttp().getRequest<AuthRequest & {file?:{buffer:Buffer}}>();let held=false;return defer(async()=>{await this.slots.reserve(r,'schedule');held=true;return true}).pipe(switchMap(()=>next.handle()),finalize(()=>{r.file?.buffer?.fill(0);if(held)this.slots.release(r)}))}
}
@Injectable()
export class TimetableImportService {
 constructor(private timetable:TimetableService){}
 template(r:AuthRequest,b:TimetableImportScope){return this.timetable.run(r,async tx=>{const c=await this.timetable.context(tx,r,b);this.timetable.checkEditable(c);this.timetable.checkVersion(c,b);const profile=c.profiles.find(p=>p.classId===b.classId)?.bell;if(!profile)throw new SettingsError('Avval tanlangan sinf smenasi uchun dars vaqtlarini saqlang.');const count=Math.max(...profile.slots.map(s=>s.ordinal));return zipParts(templateParts(Array.from({length:count},(_,n)=>[String(n+1),...Array(profile.weekDays).fill('')]),profile.weekDays===6?'schedule6':'schedule5'))})}
 async preview(r:AuthRequest,b:TimetableImportScope,file?:{originalname:string;size:number;buffer:Buffer}){
  if(!file?.buffer||!/^[^\x00-\x1f/\\]{1,190}\.xlsx$/i.test(file.originalname)||file.size>XLSX_LIMIT||file.size!==file.buffer.length)throw new ScheduleImportError('IMPORT_TYPE');
  const days=await this.timetable.run(r,async tx=>{const c=await this.timetable.context(tx,r,b);this.timetable.checkEditable(c);this.timetable.checkVersion(c,b);const p=c.profiles.find(p=>p.classId===b.classId)?.bell;if(!p)throw new SettingsError('Avval dars vaqtlarini saqlang.');return p.weekDays});
  let raw:string[][];try{raw=await parseInWorker(file.buffer,days===6?'schedule6':'schedule5')}catch{throw new ScheduleImportError('IMPORT_STRUCTURE')}
  if(raw.length>30)throw new ScheduleImportError('IMPORT_STRUCTURE');
  return this.timetable.run(r,async tx=>{const c=await this.timetable.context(tx,r,b);this.timetable.checkEditable(c);this.timetable.checkVersion(c,b);if(c.profiles.find(p=>p.classId===b.classId)?.bell?.weekDays!==days)throw new ScheduleImportError('IMPORT_CHANGED',409);
   const entries=[...(c.draft?.entries??c.seed) as unknown as TEntry[]],issues:{kind:'ERROR';code:string;message:string}[]=[],ordinals=new Set<number>();let cells=0,added=0,unchanged=0;
   for(const [index,values] of raw.entries()){
    const ordinal=Number(values[0]);if(!/^\d{1,2}$/.test(values[0])||ordinal<1||ordinal>30||ordinals.has(ordinal))throw new ScheduleImportError('IMPORT_STRUCTURE');ordinals.add(ordinal);
    for(let d=1;d<values.length;d++){const value=values[d].trim();if(!value)continue;cells++;const matches=c.sources.filter(s=>s.classIds.includes(b.classId)&&(normalized(s.subject.name)===normalized(value)||normalized(s.subject.code)===normalized(value)));
     const fail=(message:string)=>issues.push({kind:'ERROR',code:'IMPORT_CELL',message:`${index+2}-satr · ${d}-kun · ${ordinal}-dars: ${message}`});
     if(!matches.length||new Set(matches.map(s=>s.subject.id)).size!==1||matches.length>1&&matches.some(s=>s.mode!=='WHOLE_CLASS')){fail('Fan uchun mos amaldagi biriktirish topilmadi. “Fan va o‘qituvchi biriktirish”ni tekshiring.');continue}
     const existing=matches.find(s=>entries.some(e=>e.sourceId===s.id&&e.weekday===d&&s.slots.some(slot=>slot.weekday===d&&slot.ordinal===e.ordinal&&c.profiles.find(p=>p.classId===b.classId)?.bell?.slots.some(t=>t.weekday===d&&t.ordinal===ordinal&&t.startMinute===slot.startMinute&&t.endMinute===slot.endMinute))));
     const source=existing??matches.find(s=>entries.filter(e=>e.sourceId===s.id).length<s.hours)??matches[0],target=c.profiles.find(p=>p.classId===b.classId)?.bell?.slots.find(s=>s.weekday===d&&s.ordinal===ordinal),slot=source.slots.find(s=>s.weekday===d&&target&&s.startMinute===target.startMinute&&s.endMinute===target.endMinute);if(!slot){fail('Bu dars uchun sinflarning umumiy vaqti yo‘q.');continue}
     if(entries.some(e=>e.sourceId===source.id&&e.weekday===d&&e.ordinal===slot.ordinal)){unchanged++;continue}
     const rooms:{memberId:string;roomId:string}[]=[];
     for(const m of source.members){const type=source.requiredRoomType??c.policy.roomTypes.find(x=>x.subjectId===source.subject.id)?.type;const available=c.rooms.filter(room=>room.capacity>=m.capacity&&(!type||room.type===type)&&!rooms.some(x=>x.roomId===room.id)).sort((a,z)=>Number(z.id===m.roomId)-Number(a.id===m.roomId)||a.capacity-z.capacity||a.code.localeCompare(z.code));const room=available.find(room=>!entries.some(e=>{const s=c.sources.find(s=>s.id===e.sourceId),t=s?.slots.find(t=>t.weekday===e.weekday&&t.ordinal===e.ordinal);return t?.weekday===d&&t.startMinute<slot.endMinute&&slot.startMinute<t.endMinute&&e.rooms.some(x=>x.roomId===room.id)}))??available[0];rooms.push({memberId:m.id,roomId:room?.id??''})}
     entries.push({id:randomUUID(),sourceId:source.id,weekday:d,ordinal:slot.ordinal,manual:true,rooms});added++;
    }
   }
   if(!cells)throw new ScheduleImportError('IMPORT_EMPTY');
   if(entries.length>2000)throw new SettingsError('Qoralamada 2000 tadan ko‘p dars bo‘la olmaydi.',413);
   await this.timetable.record(tx,r,'TIMETABLE_IMPORT_PREVIEW',c.year.id,{classId:b.classId,cells,added,unchanged});
   return {entries,issues:[...issues,...validateTimetable(c,entries)],added,unchanged,cells,version:c.draft?.version??0,baseHash:c.draft?.baseHash??c.fingerprint};
  },true);
 }
 review(r:AuthRequest,b:TimetableSave){return this.timetable.run(r,async tx=>{const c=await this.timetable.context(tx,r,b);this.timetable.checkEditable(c);this.timetable.checkVersion(c,b);return {entries:b.entries,issues:validateTimetable(c,b.entries),version:b.version,baseHash:b.baseHash}})}
}
@Controller('timetable/import') @Authenticated() @UseGuards(TimetableManagementGuard)
export class TimetableImportController {
 constructor(private service:TimetableImportService){}
 @Post('template') async template(@Req()r:AuthRequest,@Body()b:TimetableImportScope,@Res()res:Response){const bytes=await this.service.template(r,b),clear=()=>bytes.fill(0);res.once('finish',clear);res.once('close',clear);res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="dars-jadvali-v1.xlsx"').send(bytes)}
 @Post('preview') @UseInterceptors(TimetableUploadLimit,FileInterceptor('file',{limits:{fileSize:XLSX_LIMIT,files:1,fields:0,parts:2,headerPairs:100}})) preview(@Req()r:AuthRequest,@Query()b:TimetableImportScope,@UploadedFile()file?:{originalname:string;size:number;buffer:Buffer}){return this.service.preview(r,b,file)}
 @Post('review') review(@Req()r:AuthRequest,@Body()b:TimetableSave){return this.service.review(r,b)}
}
