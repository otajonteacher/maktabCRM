import { HttpException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
export const scheduleMessages = {
  SUBSTITUTION_DEPENDENCY_LOCK: 'Bu o‘zgarish tasdiqlangan kelgusi zamenani yaroqsiz qiladi. Avval Zamena sahifasida uni bekor qiling yoki boshqa o‘qituvchi/xona tanlang.',
  SUBSTITUTION_SCHEDULE_LOCK: 'Bu jadvalga zamena bog‘langan. Avval tegishli zamena qoralama yoki tasdiqlarini bekor qiling.',
  SCHEDULE_ROOM_REQUIREMENT:'Xonaning turi yoki sig‘imi darsga mos emas. Informatika kompyuter xonasida, sport esa sport zalida o‘tilsin.',
  SCHEDULE_DAY_OFF:'O‘qituvchining dam kuniga dars joylashtirilgan. Boshqa kunni tanlang.',
  SCHEDULE_WEEKLY_HOURS:'Darslar soni fan rejasidagi haftalik soatdan oshgan.',
  SCHEDULE_LEVEL_SYNC: "Daraja guruhlari barcha sinflarda bir vaqtda o‘tilishi shart. Guruhlar uchun bir xil hafta kuni va dars vaqtini tanlang.",
  SCHEDULE_TIMES_IN_USE:
    "Bu vaqt tartibiga kelgusi darslar bog‘langan. Avval ularni yangi vaqt tartibiga o‘tkazing yoki yakunlang. Tarix saqlanadi.",
  SCHEDULE_TERM:
    "Chorak tanlang. U o‘quv yiliga mos, yopilmagan va dars davrini to‘liq qamrab olgan bo‘lsin. Yopilgan yoki tugagan chorak faqat ko‘riladi.",
  SCHEDULE_COPY_STALE:
    "Oldindan ko‘rishdan keyin jadval yoki manbalar o‘zgargan. Ro‘yxatni qayta tekshiring va tasdiqlang.",
  SCHEDULE_COPY_EMPTY:
    "Tanlangan sanada nusxa olish uchun dars yo‘q. Avvalgi chorakdagi jadval amal qilgan sanani tanlang.",
  SCHEDULE_PROFILE:
    "Sinfning vaqt tartibi mos emas yoki shu davrda alohida tartibi mavjud. Bog‘langan darslarni yangi tartibga moslang/yakunlang. Daraja darsida barcha sinflarning haqiqiy vaqti mos bo‘lsin.",
  SCHEDULE_SOURCE:
    "Faol fan rejasi, sinf/guruh, o‘qituvchi va xona tanlang. Davr hamda smena biriktiruvlarga mos bo‘lsin. Manbani o‘zgartirishdan oldin bog‘liq kelgusi darslarni yakunlang.",
  SCHEDULE_TEACHER:
    "O‘qituvchi shu vaqtda boshqa darsga band. Kun yoki vaqtni o‘zgartiring.",
  SCHEDULE_ROOM:
    "Xona shu vaqtda boshqa darsga band. Boshqa xona yoki vaqtni tanlang.",
  SCHEDULE_PUPIL:
    "Sinf, guruh yoki o‘quvchining boshqa darsi shu vaqtga to‘g‘ri kelmoqda.",
  SCHEDULE_HISTORY:
    "O‘tgan tarix tahrirlanmaydi. O‘zgarish sanasi bugundan oldin bo‘lmasin va tanlangan davr ichida bo‘lsin.",
  SCHEDULE_TIMES:
    "Vaqtlar ketma-ket, ustma-ust tushmaydigan va 5/6 kunlik tartibga mos bo‘lsin. Har bir o‘qish kuniga kamida bitta vaqt kiriting.",
  SCHEDULE_OVERLAP:
    "Tanlangan sinflar yoki umumiy smena uchun shu davrda vaqt tartibi mavjud. Uni yangi davrdan tahrirlang. Boshqa tanaffus navbati uchun alohida sinflarni tanlang.",
  SCHEDULE_LIMIT:
    "Jadval hajmi chegaradan oshdi. Davrni qisqartiring yoki yozuvlarni alohida ko‘ring.",
} as const;
export class ScheduleError extends HttpException {
  constructor(
    readonly code: keyof typeof scheduleMessages,
    status = 409,
  ) {
    super({ code, message: scheduleMessages[code] }, status);
  }
}
export function scheduleDbError(error: unknown): ScheduleError | null {
  const visited=new Set<object>();
  function diagnostic(v:unknown,depth=0):keyof typeof scheduleMessages|null {
    if(!v||typeof v!=='object'||depth>5||visited.has(v))return null;
    visited.add(v);const r=v as Record<string,unknown>;
    for(const text of [r.originalMessage,r.message])if(typeof text==='string'&&Object.hasOwn(scheduleMessages,text))return text as keyof typeof scheduleMessages;
    for(const key of ['cause','meta','driverAdapterError','error']){const result=diagnostic(r[key],depth+1);if(result)return result;}
    return null;
  }
  const guard=diagnostic(error);if(guard)return new ScheduleError(guard);
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  // Inspect PostgreSQL/adapter diagnostics only. Prisma's formatted message can
  // contain caller-supplied audit reasons or action names, not a DB guard code.
  const text = JSON.stringify(error.meta || {});
  for (const code of Object.keys(
    scheduleMessages,
  ) as (keyof typeof scheduleMessages)[])
    if (new RegExp("\\b" + code + "\\b").test(text))
      return new ScheduleError(code);
  if (
    text.includes(
      "BellSchedule_schoolId_academicYearId_shift_daterange_excl",
    ) ||
    text.includes("BellSchedule_default_no_overlap")
  )
    return new ScheduleError("SCHEDULE_OVERLAP");
  return null;
}
