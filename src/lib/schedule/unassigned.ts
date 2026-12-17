import type { WeekScheduleView } from "@/lib/schedule/types";

/** Enrolled golfers not currently assigned to a tee time this week. */
export function computeUnassignedGolferIds(
  week: WeekScheduleView,
  enrolledGolferIds: string[]
): string[] {
  const assigned = new Set<string>();
  for (const m of week.matchups) {
    for (const p of m.participants) {
      if (p.actual_golfer_id) assigned.add(p.actual_golfer_id);
    }
  }
  return enrolledGolferIds.filter((id) => !assigned.has(id));
}
