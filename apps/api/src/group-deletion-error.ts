import {SettingsError} from './settings-rules';
// Deferred constraints can arrive as adapter errors at COMMIT, outside Prisma's
// normal query-error wrapper. Read only bounded, exact diagnostic fields.
export function groupDeletionError(error:unknown):SettingsError|null {
 const visited=new Set<object>();
 function matches(value:unknown,depth=0):boolean {
  if(!value||typeof value!=='object'||depth>4||visited.has(value))return false;
  visited.add(value);const v=value as Record<string,unknown>;
  if(v.originalMessage==='CLASS_GROUP_MINIMUM_TWO'||v.message==='CLASS_GROUP_MINIMUM_TWO'||v.constraint==='CLASS_GROUP_MINIMUM_TWO')return true;
  return ['cause','meta','driverAdapterError','error'].some(k=>matches(v[k],depth+1));
 }
 return matches(error)?new SettingsError('Sinf guruhlaridan bittasini qoldirib bo‘lmaydi. Ikkala guruh foydalanilmagan bo‘lsa, o‘chirish oynasidan foydalaning.',409):null;
}
