import { Prisma } from '@prisma/client';
import { SettingsError } from './settings-rules';
// Shared by both student entry paths. Reusing a phone never edits the existing
// person's name or grants a cabinet, financial access, or message permission.
export async function guardianByPhone(tx:Prisma.TransactionClient,schoolId:string,phone:string){
 if(!phone)return null;
 const found=await tx.guardian.findMany({where:{schoolId,phone,mergedIntoId:null,deletedAt:null},take:2,select:{id:true,active:true}});
 if(found.length>1)throw new SettingsError('Bu raqam bilan takroriy ota-onalar bor. Avval Ota-onalar sahifasida tekshirib birlashtiring.',409);
 if(found[0]&&!found[0].active)throw new SettingsError('Bu telefonli ota-ona faol emas. Avval uning kartasini tekshiring.',409);
 return found[0]??null;
}
export const currentParentLink=(now=new Date())=>({validFrom:{lte:now},OR:[{validTo:null},{validTo:{gt:now}}],student:{status:{in:['ACTIVE','PROBATION'] as ('ACTIVE'|'PROBATION')[]}}});
