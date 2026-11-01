/** Presentation lifecycle. Persisted workflow and permissions stay unchanged. */
export function examListState(
  exam: { status: string; startsAt: Date; endsAt: Date },
  now = new Date(),
): string {
  if (exam.status === "PLANNED") {
    if (exam.startsAt > now) return "PLANNED";
    return exam.endsAt > now ? "RUNNING" : "GRADING";
  }
  return exam.status === "APPROVED" ? "GRADING" : exam.status;
}
