import { Prisma } from "@prisma/client";
export const approvedExcuses: Prisma.StudentExcuseWhereInput = {
  status: { in: ["APPROVED", "ENDED"] },
  cancelledAt: null,
};
export function excuseCovers(
  e: {
    startDate: Date;
    endDate: Date;
    endedOn: Date | null;
    endedOrdinal: number | null;
    ordinals: number[];
  },
  date: Date,
  ordinal: number,
) {
  return (
    e.startDate <= date &&
    e.endDate >= date &&
    (!e.endedOn ||
      e.endedOn > date ||
      (e.endedOn.getTime() === date.getTime() &&
        e.endedOrdinal !== null &&
        ordinal < e.endedOrdinal)) &&
    (!e.ordinals.length || e.ordinals.includes(ordinal))
  );
}
export const excuseAt = (
  date: Date,
  ordinal: number,
): Prisma.StudentExcuseWhereInput => ({
  ...approvedExcuses,
  startDate: { lte: date },
  endDate: { gte: date },
  AND: [
    {
      OR: [
        { endedOn: null },
        { endedOn: { gt: date } },
        { endedOn: date, endedOrdinal: { gt: ordinal } },
      ],
    },
    { OR: [{ ordinals: { isEmpty: true } }, { ordinals: { has: ordinal } }] },
  ],
});
