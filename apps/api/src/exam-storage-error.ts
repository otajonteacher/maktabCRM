import { HttpException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

/** Translate schema mismatches without returning ORM, SQL or connection details. */
export function examStorageError(error: unknown, path: string) {
  if (
    !/^\/api\/(?:exams|exam-studio)(?:\/|\?|$)/.test(path) ||
    !(error instanceof Prisma.PrismaClientKnownRequestError)
  )
    return null;
  const missing =
    ["P2021", "P2022"].includes(error.code) ||
    (error.code === "P2010" &&
      ["42P01", "42703"].includes(String(error.meta?.code)));
  if (!missing) return null;
  return new HttpException(
    {
      code: "EXAM_STORAGE_UPGRADE_REQUIRED",
      message:
        "Imtihon bo‘limi uchun bazani yangilash kerak. Administratorga murojaat qiling.",
    },
    503,
  );
}
