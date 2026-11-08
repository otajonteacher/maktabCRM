import { ForbiddenException } from "@nestjs/common";
import { Prisma, Communication, CommunicationRecipient } from "@prisma/client";
import { AuthRequest } from "./security";
import { BulletinTx, baseSettings } from "./bulletin-types";
import { bulletinAccess } from "./bulletin-access";
import { nextOpen } from "./bulletin-policy";
import { CommunityError } from "./community-core";
import { digest } from "./crypto";
/** Legacy clients cannot bypass the new review, opt-out or pacing boundary. */
export async function legacyBulletinPolicy(
  tx: BulletinTx,
  r: AuthRequest,
  c: Communication,
  recipients: CommunicationRecipient[],
) {
  const a = await bulletinAccess(tx, r),
    s =
      (await tx.bulletinSettings.findUnique({
        where: { schoolId: r.actor.schoolId },
      })) ?? baseSettings;
  if (
    !a.send ||
    ((recipients.length > s.approvalThreshold || c.pinned) && !a.approve)
  )
    throw new ForbiddenException(
      "Axborotnoma orqali oldindan ko‘rib, tasdiqqa yuboring.",
    );
  if (nextOpen(c.publishAt, s) > c.publishAt)
    throw new CommunityError(
      "Tinch soatlar. Axborotnoma orqali xabarni ertalabga rejalashtiring.",
      409,
    );
  const preferences = await tx.bulletinPreference.findMany({
    where: {
      schoolId: r.actor.schoolId,
      userId: { in: recipients.flatMap((p) => (p.userId ? [p.userId] : [])) },
    },
  });
  if (
    preferences.some(
      (p) =>
        !p.announcements ||
        (c.channel !== "SMS" && !p.cabinet) ||
        (c.channel !== "PLATFORM" && !p.sms),
    )
  )
    throw new CommunityError(
      "Qabul qiluvchi sozlamalari o‘zgargan. Axborotnoma orqali qayta oldindan ko‘ring.",
      409,
    );
  if (!recipients.length) return;
  const rows = await tx.$queryRaw<
    { key: string; n: number; duplicate: boolean }[]
  >(
    Prisma.sql`SELECT p."recipientKey" AS key,count(*) FILTER(WHERE (COALESCE(p."availableAt",m."publishAt") AT TIME ZONE 'Asia/Tashkent')::date=(${c.publishAt} AT TIME ZONE 'Asia/Tashkent')::date)::int AS n,bool_or(abs(EXTRACT(EPOCH FROM (COALESCE(p."availableAt",m."publishAt")-${c.publishAt})))<${s.dedupeMinutes * 60} AND ((m.title=${c.title} AND m.body=${c.body}) OR p."contentHash"=${digest("bulletin-content:" + c.title + "\n" + c.body)})) AS duplicate FROM "CommunicationRecipient" p JOIN "Communication" m ON m.id=p."communicationId" AND m."schoolId"=p."schoolId" LEFT JOIN "BulletinPost" b ON b."currentId"=m.id AND b."schoolId"=m."schoolId" WHERE p."schoolId"=${r.actor.schoolId} AND p."recipientKey" IN (${Prisma.join(recipients.map((p) => p.recipientKey))}) AND m.status='PUBLISHED' AND m.id<>${c.id}::uuid AND p."suppressedReason" IS NULL AND NOT COALESCE(b.mandatory,false) AND COALESCE(p."availableAt",m."publishAt") BETWEEN ${new Date(c.publishAt.getTime() - 86400000)} AND ${new Date(c.publishAt.getTime() + 86400000)} GROUP BY p."recipientKey"`,
  );
  if (rows.some((p) => p.n >= s.dailyLimit || p.duplicate))
    throw new CommunityError(
      "Kunlik limit yoki takror bloki. Axborotnoma orqali yangi vaqtni oldindan ko‘ring.",
      409,
    );
}
