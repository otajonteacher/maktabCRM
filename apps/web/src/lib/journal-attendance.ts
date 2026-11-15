import type { JournalColumn } from "./journal";
export function currentAttendanceColumn<
  T extends Pick<JournalColumn, "key" | "date" | "startMinute" | "cancelled">,
>(columns: T[], now: string): T | null {
  const clock = new Date(now),
    date = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Tashkent",
    }).format(clock),
    time = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Tashkent",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(clock),
    minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return (
    [...columns]
      .filter(
        (c) =>
          !c.cancelled &&
          (c.date < date || (c.date === date && c.startMinute <= minute)),
      )
      .sort(
        (a, b) => b.date.localeCompare(a.date) || b.startMinute - a.startMinute,
      )[0] ?? null
  );
}
