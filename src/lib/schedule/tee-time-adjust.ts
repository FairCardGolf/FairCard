import { addMinutesToTime } from "@/lib/leagues/tee-times";

export type TeeSlot = {
  id: string;
  teeTime: string;
  /** Session index — slots in different sessions are not auto-chained */
  sessionIndex: number;
};

/**
 * When a tee time changes, cascade following times in the same session
 * using the configured interval. Intentional breaks between sessions are preserved.
 */
export function cascadeTeeTimesAfterChange(options: {
  slots: TeeSlot[];
  changedSlotId: string;
  newTeeTime: string;
  intervalMinutes: number;
}): { slots: TeeSlot[]; cascadedIds: string[] } {
  const slots = options.slots.map((s) => ({ ...s }));
  const idx = slots.findIndex((s) => s.id === options.changedSlotId);
  if (idx < 0) return { slots, cascadedIds: [] };

  const session = slots[idx].sessionIndex;
  slots[idx].teeTime = options.newTeeTime;
  const cascadedIds: string[] = [];

  let cursor = options.newTeeTime;
  for (let i = idx + 1; i < slots.length; i += 1) {
    if (slots[i].sessionIndex !== session) break;
    cursor = addMinutesToTime(cursor, options.intervalMinutes);
    slots[i].teeTime = cursor;
    cascadedIds.push(slots[i].id);
  }

  return { slots, cascadedIds };
}

/** Detect overlapping tee times within a session. */
export function findTeeTimeConflicts(
  slots: TeeSlot[]
): Array<{ a: string; b: string; teeTime: string }> {
  const bySession = new Map<number, TeeSlot[]>();
  for (const s of slots) {
    const list = bySession.get(s.sessionIndex) ?? [];
    list.push(s);
    bySession.set(s.sessionIndex, list);
  }
  const conflicts: Array<{ a: string; b: string; teeTime: string }> = [];
  for (const list of bySession.values()) {
    const seen = new Map<string, string>();
    for (const s of list) {
      const prior = seen.get(s.teeTime);
      if (prior) {
        conflicts.push({ a: prior, b: s.id, teeTime: s.teeTime });
      } else {
        seen.set(s.teeTime, s.id);
      }
    }
  }
  return conflicts;
}

/**
 * Bulk date shift: preserve weekly spacing (7-day steps) when applying a
 * new date to the first of a range of weeks.
 */
export function shiftWeekDatesPreservingSpacing(options: {
  /** Existing dates sorted by week order */
  dates: string[];
  /** Index of the week whose date is being changed */
  startIndex: number;
  /** New date for that week (YYYY-MM-DD) */
  newDate: string;
  /** How far to apply: this week only / following / all */
  scope: "this" | "following" | "all";
}): string[] {
  const out = [...options.dates];
  if (options.scope === "this") {
    out[options.startIndex] = options.newDate;
    return out;
  }

  const from =
    options.scope === "all" ? 0 : Math.max(0, options.startIndex);
  // Anchor: if changing week W to newDate, weeks after keep +7 day spacing
  // relative to the changed week. Weeks before (scope=all) keep prior spacing
  // relative to the new anchor by shifting the whole chain.
  if (options.scope === "following" || options.scope === "all") {
    const anchorOld = parseYmd(options.dates[options.startIndex]);
    const anchorNew = parseYmd(options.newDate);
    const deltaDays = Math.round(
      (anchorNew.getTime() - anchorOld.getTime()) / (24 * 60 * 60 * 1000)
    );
    for (let i = from; i < out.length; i += 1) {
      if (options.scope === "following" && i < options.startIndex) continue;
      out[i] = addDaysYmd(options.dates[i], deltaDays);
    }
  }
  return out;
}

function parseYmd(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function addDaysYmd(value: string, days: number): string {
  const dt = parseYmd(value);
  dt.setUTCDate(dt.getUTCDate() + days);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
