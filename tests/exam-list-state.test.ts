import { describe, expect, it } from "vitest";
import { examListState } from "../apps/api/src/exam-list-state";

describe("examination list lifecycle", () => {
  const exam = {
    status: "PLANNED",
    startsAt: new Date("2026-11-05T04:50:00Z"),
    endsAt: new Date("2026-11-05T05:35:00Z"),
  };
  it("separates planned, running and awaiting grading at exact time boundaries without mutating workflow", () => {
    expect(examListState(exam, new Date("2026-11-05T04:49:59.999Z"))).toBe(
      "PLANNED",
    );
    expect(examListState(exam, exam.startsAt)).toBe("RUNNING");
    expect(examListState(exam, new Date("2026-11-05T05:34:59.999Z"))).toBe(
      "RUNNING",
    );
    expect(examListState(exam, exam.endsAt)).toBe("GRADING");
    expect(exam.status).toBe("PLANNED");
  });
  it("keeps unpublished approval distinct from published results and retains archive history", () => {
    const now = new Date("2026-11-06T00:00:00Z");
    expect(examListState({ ...exam, status: "APPROVED" }, now)).toBe("GRADING");
    for (const status of [
      "DRAFT",
      "GRADING",
      "PUBLISHED",
      "CANCELLED",
      "ARCHIVED",
    ])
      expect(examListState({ ...exam, status }, now)).toBe(status);
  });
});
