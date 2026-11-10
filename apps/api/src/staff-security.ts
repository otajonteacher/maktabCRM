import { Prisma } from "@prisma/client";
import { Database } from "./database";
import { HttpException } from "@nestjs/common";
export async function staffCredentialState(
  db: Database | Prisma.TransactionClient,
  id: string,
) {
  return db.staffAccountSecurity.findUnique({
    where: { userId: id },
    select: { temporaryExpiresAt: true, lockedUntil: true },
  });
}
export async function staffCredentialAllowed(
  db: Database | Prisma.TransactionClient,
  user: { id: string; mustChangePassword: boolean; role?:string; schoolId?:string },
) {
  if(user.role&&['TEACHER','ASSISTANT','ACCOUNTANT'].includes(user.role)){
    const day=new Date(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date())+'T00:00:00Z');
    if(!await db.staffProfile.count({where:{userId:user.id,...(user.schoolId?{schoolId:user.schoolId}:{}),active:true,employmentStatus:{not:'LEFT'},startDate:{lte:day},OR:[{endDate:null},{endDate:{gte:day}}]}}))return false;
  }
  const s = await staffCredentialState(db, user.id),
    now = new Date();
  return (
    !(s?.lockedUntil && s.lockedUntil > now) &&
    !(
      user.mustChangePassword &&
      s?.temporaryExpiresAt &&
      s.temporaryExpiresAt <= now
    )
  );
}
export function expiredCredential() {
  return new HttpException(
    {
      code: "TEMP_PASSWORD_EXPIRED",
      message:
        "Xodim hisobi yoki vaqtinchalik kirish muddati yaroqsiz. Maktab ma’muriyatiga murojaat qiling.",
    },
    403,
  );
}
