import { describe, expect, it } from "vitest";
import { changeBellTime, DraftTime } from "../apps/web/src/lib/schedule";
const slots: DraftTime[] = [
  { weekday: 1, ordinal: 1, startMinute: 510, endMinute: 555 },
  { weekday: 1, ordinal: 2, startMinute: 565, endMinute: 615 },
  { weekday: 1, ordinal: 3, startMinute: 625, endMinute: 670 },
  { weekday: 2, ordinal: 1, startMinute: 510, endMinute: 555 },
];
describe("editable pauses and lesson times", () => {
  it("moves only the following lessons of the selected day, preserving their different durations and pauses", () => {
    const changed = changeBellTime(slots, 1, 1, "break", 30);
    expect(
      changed.slice(0, 3).map((s) => [s.startMinute, s.endMinute]),
    ).toEqual([
      [510, 555],
      [585, 635],
      [645, 690],
    ]);
    expect(changed[3]).toEqual(slots[3]);
    expect(slots[1].startMinute).toBe(565);
  });
  it("accepts manual start/end changes and recomputes the following tail", () => {
    const end = changeBellTime(slots, 1, 1, "endMinute", 570);
    expect(end.slice(0, 3).map((s) => [s.startMinute, s.endMinute])).toEqual([
      [510, 570],
      [580, 630],
      [640, 685],
    ]);
    const start = changeBellTime(slots, 1, 2, "startMinute", 590);
    expect(start.slice(0, 3).map((s) => [s.startMinute, s.endMinute])).toEqual([
      [510, 555],
      [590, 640],
      [650, 695],
    ]);
  });
  it("accepts adjacent periods and rejects overlap, inverted times, non-integers and day overflow", () => {
    expect(changeBellTime(slots, 1, 1, "break", 0)[1].startMinute).toBe(555);
    for (const [key, value] of [
      ["startMinute", 550],
      ["endMinute", 560],
      ["break", NaN],
      ["break", 1.5],
      ["break", 1000],
    ] as const)
      expect(() => changeBellTime(slots, 1, 2, key, value)).toThrow();
  });
  it("changes a fourth-period long break without imposing that break on other periods", () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({
      weekday: 1,
      ordinal: i + 1,
      startMinute: 510 + i * 55,
      endMinute: 555 + i * 55,
    }));
    const next = changeBellTime(nine, 1, 4, "break", 40);
    expect(next[3]).toEqual(nine[3]);
    expect(next[4].startMinute).toBe(760);
    expect(next[8].startMinute).toBe(980);
    expect(next[5].startMinute - next[4].endMinute).toBe(10);
  });
});
