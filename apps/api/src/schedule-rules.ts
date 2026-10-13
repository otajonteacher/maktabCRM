import { HttpException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
export const scheduleMessages = {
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
    "Shu smena uchun tanlangan davrda vaqt tartibi mavjud. Yangi davr orqali tahrirlang.",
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
