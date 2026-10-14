import { describe, expect, it } from "vitest";
import {
  changeBellTime,
  copyBellDay,
  bellDaysDiffer,
  DraftTime,
  Bell,
  occupiedBellClasses,
} from "../apps/web/src/lib/schedule";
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

describe("opt-in shared school day times", () => {
  it("detects differing days and copies all periods/pauses to five or six days without mutating the input", () => {
    const original = JSON.stringify(slots);
    expect(bellDaysDiffer(slots, 1, 5)).toBe(true);
    const linked = copyBellDay(changeBellTime(slots, 1, 1, "break", 30), 1, 6);
    expect(linked).toHaveLength(18);
    expect(bellDaysDiffer(linked, 3, 6)).toBe(false);
    expect(
      linked.filter((s) => s.weekday === 6).map((s) => s.startMinute),
    ).toEqual([510, 585, 645]);
    expect(JSON.stringify(slots)).toBe(original);
  });
  it("retains copied times after unlinking while subsequent edits affect just one day", () => {
    const linked = copyBellDay(slots, 1, 5),
      independent = changeBellTime(linked, 2, 1, "break", 0);
    expect(
      independent.find((s) => s.weekday === 2 && s.ordinal === 2)?.startMinute,
    ).toBe(555);
    expect(
      independent.find((s) => s.weekday === 1 && s.ordinal === 2)?.startMinute,
    ).toBe(565);
    expect(bellDaysDiffer(independent, 1, 5)).toBe(true);
  });
});

describe("class choices for successive break profiles", () => {
  const profile = (changes: Partial<Bell>): Bell => ({
    id: "a",
    academicYearId: "y",
    name: "1-navbat",
    shift: "MORNING",
    weekDays: 5,
    startDate: "2026-10-14",
    endDate: "2026-11-01",
    version: 0,
    allClasses: false,
    classes: [
      {
        classId: "c1",
        schoolClass: {
          id: "c1",
          code: "1A",
          grade: 1,
          label: "A",
          academicYearId: "y",
        },
      },
    ],
    slots: [],
    ...changes,
  });
  it("reserves only dedicated overlapping classes in the same actual shift", () => {
    const profiles = [
      profile({}),
      profile({ id: "default", allClasses: true, classes: [] }),
      profile({
        id: "other-shift",
        shift: "AFTERNOON",
        classes: [
          {
            classId: "c2",
            schoolClass: {
              id: "c2",
              code: "1B",
              grade: 1,
              label: "B",
              academicYearId: "y",
            },
          },
        ],
      }),
    ];
    expect([
      ...occupiedBellClasses(profiles, "MORNING", "2026-10-14", "2026-10-31"),
    ]).toEqual(["c1"]);
    expect([
      ...occupiedBellClasses(profiles, "AFTERNOON", "2026-10-14", "2026-10-31"),
    ]).toEqual(["c2"]);
  });
  it("allows an adjacent new date range and ignores cancelled profiles", () => {
    expect(
      occupiedBellClasses([profile({})], "MORNING", "2026-11-01", "2026-12-01")
        .size,
    ).toBe(0);
    expect(
      occupiedBellClasses(
        [profile({ startDate: "2026-10-14", endDate: "2026-10-14" })],
        "MORNING",
        "2026-10-14",
        "2026-12-01",
      ).size,
    ).toBe(0);
    expect(
      occupiedBellClasses(
        [profile({ startDate: "2026-10-31" })],
        "MORNING",
        "2026-10-14",
        "2026-10-31",
      ).has("c1"),
    ).toBe(true);
  });
  it("keeps the edited profile's classes selectable but blocks other profiles", () => {
    expect(
      occupiedBellClasses(
        [profile({})],
        "MORNING",
        "2026-10-14",
        "2026-10-31",
        "a",
      ).size,
    ).toBe(0);
  });
});
