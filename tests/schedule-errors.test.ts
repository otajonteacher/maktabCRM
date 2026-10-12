import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { scheduleDbError } from "../apps/api/src/schedule-rules";
const error = (message: string, meta: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError(message, {
    code: "P2004",
    clientVersion: "synthetic",
    meta,
  });
describe("safe schedule database error classification", () => {
  it("maps an actual guard diagnostic without returning adapter details", () => {
    const value = scheduleDbError(
      error("Constraint failed", {
        driverAdapterError: {
          cause: { originalCode: "23514", originalMessage: "SCHEDULE_ROOM" },
        },
      }),
    );
    expect(value?.getResponse()).toEqual({
      code: "SCHEDULE_ROOM",
      message:
        "Xona shu vaqtda boshqa darsga band. Boshqa xona yoki vaqtni tanlang.",
    });
  });
  it("does not misclassify audit action names or caller-supplied reasons in an invocation", () => {
    expect(
      scheduleDbError(
        error(
          "after SCHEDULE_TIMES_CHANGED reason SCHEDULE_ROOM BellSchedule",
          { database_error: "AuditEvent check constraint failed" },
        ),
      ),
    ).toBeNull();
    expect(
      scheduleDbError(
        error("Constraint failed", {
          database_error: "SCHEDULE_TIMES_CHANGED",
        }),
      ),
    ).toBeNull();
  });
  it("maps only the specific bell-period exclusion constraint", () => {
    expect(
      scheduleDbError(
        error("Failure", {
          database_error:
            "BellSchedule_schoolId_academicYearId_shift_daterange_excl",
        }),
      )?.code,
    ).toBe("SCHEDULE_OVERLAP");
    expect(
      scheduleDbError(
        error("Failure", {
          database_error: "BellSchedule other constraint failed",
        }),
      ),
    ).toBeNull();
  });
});
