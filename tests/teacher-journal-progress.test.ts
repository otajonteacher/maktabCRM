import { describe, it, expect } from "vitest";
import { dailyAverage } from "../apps/web/src/lib/journal";
import { currentAttendanceColumn } from "../apps/web/src/lib/journal-attendance";
import { editRow } from "../apps/web/src/lib/attendance";
import { calculate } from "../apps/api/src/journal-rules";
import type { JournalColumn } from "../apps/web/src/lib/journal";
describe("teacher journal daily progress and independent lesson attendance", () => {
  it("shows daily average while the weighted quarter is still incomplete; a real zero remains visible", () => {
    const sources = [80, 90].map((score, i) => ({
      id: String(i),
      assessmentId: String(i),
      rootId: null,
      score,
      date: "2026-11-15",
      updatedAt: String(i),
      kind: "CURRENT",
      name: "Synthetic",
    }));
    const policy = {
      minimumCount: 1,
      retake: "LAST",
      rounding: "INTEGER",
      settings: { currentWeight: 40, controlWeight: 35, finalWeight: 25 },
    };
    const result = calculate(sources, policy);
    expect(result.value).toBeNull();
    expect(result.status).toBe("INCOMPLETE");
    expect(dailyAverage({ studentId: "pupil", ...result })).toBe(85);
    expect(
      dailyAverage({
        studentId: "pupil",
        ...calculate([{ ...sources[0], score: 0 }], policy),
      }),
    ).toBe(0);
    expect(dailyAverage(undefined)).toBeNull();
  });
  it("uses the server legacy mean without making it a final quarter result", () => {
    const r = {
      studentId: "p",
      average: 87.5,
      value: null,
      status: "INSUFFICIENT",
      count: 2,
    };
    expect(dailyAverage(r)).toBe(87.5);
    expect(r.value).toBeNull();
  });
  it("automatically selects the second lesson exactly at its Tashkent start, without selecting future lessons", () => {
    const columns = [
      { key: "first", date: "2026-11-16", startMinute: 480, cancelled: false },
      { key: "second", date: "2026-11-16", startMinute: 540, cancelled: false },
    ] as JournalColumn[];
    expect(currentAttendanceColumn(columns, "2026-11-16T03:59:59Z")?.key).toBe(
      "first",
    );
    expect(currentAttendanceColumn(columns, "2026-11-16T04:00:00Z")?.key).toBe(
      "second",
    );
    expect(currentAttendanceColumn(columns, "2026-11-16T02:59:59Z")).toBeNull();
  });
  it("keeps an unmarked next lesson blank instead of preselecting present or copying the previous lesson", () => {
    const pupil = {
      id: "p",
      studentNo: "S1",
      firstName: "Synthetic",
      lastName: "Pupil",
      classId: "c",
      classCode: "6-A",
      status: "UNKNOWN" as const,
      note: "",
      excuse: null,
      firstStatus: "PRESENT" as const,
      firstOrdinal: 1,
      previous: { status: "PRESENT" as const, note: "" },
    };
    expect(editRow(pupil).status).toBe("UNKNOWN");
  });
});
