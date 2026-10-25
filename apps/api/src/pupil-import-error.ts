import {HttpException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {SettingsError} from './settings-rules';

const failures={
 PUPIL_IMPORT_TIMEOUT:[503,'Importni saqlash vaqti tugadi. Qisman yozuv qolmaydi. Import holatini qayta ochib, yana urinib ko‘ring.'],
 PUPIL_IMPORT_SCHEMA:[503,'Ilova va baza versiyalari mos emas. Yangilash va baza migratsiyasini bajarish kerak.'],
 PUPIL_IMPORT_PERMISSION:[503,'Import uchun baza ruxsati yetishmayapti. Baza migratsiyasini tekshiring.'],
 PUPIL_IMPORT_CAPACITY:[409,'Sinfdagi bo‘sh o‘rinlar o‘zgargan. Faylni qayta tekshiring.'],
 PUPIL_IMPORT_SESSION:[403,'Import sessiyasi yaroqsiz. Qayta kiring va faylni tekshiring.'],
 PUPIL_IMPORT_RULE:[409,'Baza import qatorlarini qabul qilmadi. Faylni qayta tekshiring va xato kodini administratorga bering.'],
 PUPIL_IMPORT_AUDIT:[500,'Import auditi saqlanmadi. O‘quvchilar qisman saqlanmaydi. Xato kodini administratorga bering.'],
 PUPIL_IMPORT_SAVE_FAILED:[500,'Import saqlanmadi. Holatini qayta oching; muammo takrorlansa xato kodini administratorga bering.'],
} as const;
type Code=keyof typeof failures;
class PupilImportFailure extends SettingsError {
 constructor(readonly diagnostic:Code){super(failures[diagnostic][1]+' Xato kodi: '+diagnostic,failures[diagnostic][0])}
 override getResponse(){return {code:this.diagnostic,message:this.message}}
}
export function pupilImportFailure(error:unknown,stage:string){
 if(error instanceof HttpException)return error;
 if(stage==='AUDIT')return new PupilImportFailure('PUPIL_IMPORT_AUDIT');
 if(error instanceof Prisma.PrismaClientKnownRequestError){
  const meta=error.meta as {code?:unknown;message?:unknown;driverAdapterError?:{cause?:{originalCode?:unknown}}}|undefined;
  const dbCode=meta?.code??meta?.driverAdapterError?.cause?.originalCode;
  // Only fixed categories leave the server; SQL, file values and messages do not.
  const message=typeof meta?.message==='string'?meta.message:'';
  if(error.code==='P2028'||['57014','55P03','40P01','40001'].includes(String(dbCode)))return new PupilImportFailure('PUPIL_IMPORT_TIMEOUT');
  if(['42883','42703','42P01'].includes(String(dbCode))||dbCode==='P0001'&&message.includes('Invalid import size'))return new PupilImportFailure('PUPIL_IMPORT_SCHEMA');
  if(dbCode==='42501')return new PupilImportFailure('PUPIL_IMPORT_PERMISSION');
  if(dbCode==='P0001'&&message.includes('Class capacity exceeded'))return new PupilImportFailure('PUPIL_IMPORT_CAPACITY');
  if(dbCode==='P0001'&&message.includes('User administration denied'))return new PupilImportFailure('PUPIL_IMPORT_SESSION');
  if(dbCode==='P0001'&&message.includes('Required pupil import audit missing'))return new PupilImportFailure('PUPIL_IMPORT_AUDIT');
  if(['23503','23505','23514','23P01','P0001'].includes(String(dbCode)))return new PupilImportFailure('PUPIL_IMPORT_RULE');
 }
 return new PupilImportFailure('PUPIL_IMPORT_SAVE_FAILED');
}
