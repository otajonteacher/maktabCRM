import { describe, expect, it, vi } from "vitest";
import { schoolToday } from "../apps/api/src/student-rules";
describe("school date formatter reuse", () => {
  it("reads the new date across Tashkent midnight instead of caching yesterday", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-10-12T18:59:59Z"));
      expect(schoolToday()).toBe("2026-10-12");
      vi.setSystemTime(new Date("2026-10-12T19:00:00Z"));
      expect(schoolToday()).toBe("2026-10-13");
    } finally {
      vi.useRealTimers();
    }
  });
});
