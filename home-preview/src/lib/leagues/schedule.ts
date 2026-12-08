import type { Weekday } from "@/lib/leagues/types";

const WEEKDAY_INDEX: Record<Weekday, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function parseDateOnly(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateOnly(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** First occurrence of `weekday` on or after `startDate` (YYYY-MM-DD). */
export function firstOccurrenceOnOrAfter(
  startDate: string,
  weekday: Weekday
): string {
  const date = parseDateOnly(startDate);
  const target = WEEKDAY_INDEX[weekday];
  const current = date.getUTCDay();
  const delta = (target - current + 7) % 7;
  date.setUTCDate(date.getUTCDate() + delta);
  return formatDateOnly(date);
}

export type ProposedEvent = {
  week_number: number;
  event_date: string;
  start_time: string;
  holes: number;
  status: "scheduled";
  notes: string;
};

/**
 * Build a weekly schedule from start date + recurring weekday.
 * If endDate is provided, weeks are capped by that date; otherwise uses weekCount.
 */
export function generateWeeklySchedule(options: {
  startDate: string;
  recurringDay: Weekday;
  startTime: string;
  holes: number;
  weekCount: number;
  endDate?: string | null;
}): ProposedEvent[] {
  const first = firstOccurrenceOnOrAfter(
    options.startDate,
    options.recurringDay
  );
  const end = options.endDate ? parseDateOnly(options.endDate) : null;
  const events: ProposedEvent[] = [];
  let cursor = parseDateOnly(first);

  for (let week = 1; week <= options.weekCount; week += 1) {
    if (end && cursor > end) break;
    events.push({
      week_number: week,
      event_date: formatDateOnly(cursor),
      start_time: options.startTime,
      holes: options.holes,
      status: "scheduled",
      notes: "",
    });
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }

  return events;
}

export function computeEndDateFromWeeks(
  startDate: string,
  recurringDay: Weekday,
  weekCount: number
): string {
  const events = generateWeeklySchedule({
    startDate,
    recurringDay,
    startTime: "12:00",
    holes: 18,
    weekCount,
  });
  return events[events.length - 1]?.event_date ?? startDate;
}

export function inferLeagueLifecycleStatus(options: {
  explicit: "draft" | "upcoming" | "active" | "completed" | "archived";
  startDate: string;
  endDate: string | null;
  today?: string;
}): "draft" | "upcoming" | "active" | "completed" | "archived" {
  if (options.explicit === "draft" || options.explicit === "archived") {
    return options.explicit;
  }
  if (options.explicit === "completed") return "completed";

  const today = options.today ?? formatDateOnly(new Date());
  if (options.startDate > today) return "upcoming";
  if (options.endDate && options.endDate < today) return "completed";
  return "active";
}

export function currentWeekFromEvents(
  events: Array<{ week_number: number; event_date: string; status: string }>,
  today = formatDateOnly(new Date())
): number {
  if (events.length === 0) return 0;
  const sorted = [...events].sort((a, b) => a.week_number - b.week_number);
  const upcoming = sorted.find(
    (e) => e.event_date >= today && e.status !== "cancelled"
  );
  if (upcoming) return upcoming.week_number;
  const lastCompleted = [...sorted]
    .reverse()
    .find((e) => e.status === "completed" || e.event_date < today);
  return lastCompleted?.week_number ?? sorted[0].week_number;
}

export function formatDisplayDate(isoDate: string): string {
  const date = parseDateOnly(isoDate);
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDisplayTime(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(":");
  const h = Number(hRaw);
  const m = Number(mRaw ?? "0");
  if (Number.isNaN(h)) return hhmm;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}
