/**
 * Recurring partnership tee time locks — position-based (first/last/index),
 * not wall-clock times. Opponents continue rotating; only the locked team's
 * tee slot is constrained.
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { ensureLeagueTeamNumbers } from "@/lib/schedule/store";
import type { GeneratedMatchup } from "@/lib/schedule/round-robin";

export type TeeLockPositionCode = "first" | "second" | "third" | "index" | "last";
export type TeeLockApplyScope = "entire_season" | "remaining" | "selected_week";

export type TeeTimeLock = {
  id: string;
  league_id: string;
  division_id: string | null;
  league_team_id: string;
  partnership_id: string;
  position_code: TeeLockPositionCode;
  position_index: number | null;
  apply_scope: TeeLockApplyScope;
  week_number: number | null;
  active: boolean;
  /** Weeks where this recurring lock is ignored without removing it. */
  skipped_weeks: number[];
  team_number?: number;
  partnership_name?: string;
};

export type TeeLockConflictParty = {
  lockId: string;
  leagueTeamId: string;
  partnershipId: string;
  partnershipName: string;
  teamNumber: number | null;
  positionCode: TeeLockPositionCode;
  positionLabel: string;
};

export type TeeLockConflict = {
  code:
    | "too_many_locks"
    | "same_position"
    | "incompatible_locks"
    | "position_out_of_range"
    | "wrong_division"
    | "duplicate_golfer"
    | "protected_week"
    | "bye_conflict";
  message: string;
  weekNumber?: number;
  weekDate?: string | null;
  divisionId?: string | null;
  divisionName?: string | null;
  parties?: TeeLockConflictParty[];
};

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

function normalizeSkippedWeeks(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((n: unknown) => Number(n))
    .filter((n): n is number => Number.isFinite(n) && n >= 1);
}

export function resolveLockSlotIndex(
  lock: Pick<TeeTimeLock, "position_code" | "position_index">,
  slotCount: number
): number | null {
  if (slotCount < 1) return null;
  switch (lock.position_code) {
    case "first":
      return 0;
    case "second":
      return slotCount >= 2 ? 1 : null;
    case "third":
      return slotCount >= 3 ? 2 : null;
    case "last":
      return slotCount - 1;
    case "index": {
      const idx = (lock.position_index ?? 0) - 1;
      return idx >= 0 && idx < slotCount ? idx : null;
    }
    default:
      return null;
  }
}

export function lockAppliesToWeek(
  lock: TeeTimeLock,
  weekNumber: number,
  options?: { currentWeekNumber?: number }
): boolean {
  if (!lock.active) return false;
  if ((lock.skipped_weeks ?? []).includes(weekNumber)) return false;
  if (lock.apply_scope === "entire_season") return true;
  if (lock.apply_scope === "selected_week") {
    return lock.week_number === weekNumber;
  }
  // remaining
  const current = options?.currentWeekNumber ?? weekNumber;
  return weekNumber >= current;
}

export function detectTeeLockConflicts(options: {
  locks: TeeTimeLock[];
  slotCount: number;
  weekNumber: number;
  currentWeekNumber?: number;
  teamDivisionIds?: Map<string, string | null>;
}): TeeLockConflict[] {
  const conflicts: TeeLockConflict[] = [];
  const active = options.locks.filter((l) =>
    lockAppliesToWeek(l, options.weekNumber, {
      currentWeekNumber: options.currentWeekNumber,
    })
  );
  if (active.length === 0) return conflicts;

  if (active.length > options.slotCount) {
    conflicts.push({
      code: "too_many_locks",
      message: `This week has ${options.slotCount} tee time(s) but ${active.length} active locks.`,
    });
  }

  const bySlot = new Map<number, TeeTimeLock[]>();
  for (const lock of active) {
    const slot = resolveLockSlotIndex(lock, options.slotCount);
    if (slot == null) {
      conflicts.push({
        code: "position_out_of_range",
        message: `Lock for team ${lock.team_number ?? lock.partnership_id} targets a tee position outside this week's schedule.`,
      });
      continue;
    }
    const list = bySlot.get(slot) ?? [];
    list.push(lock);
    bySlot.set(slot, list);

    if (options.teamDivisionIds && lock.division_id) {
      const teamDiv = options.teamDivisionIds.get(lock.league_team_id);
      if (teamDiv && teamDiv !== lock.division_id) {
        conflicts.push({
          code: "wrong_division",
          message: `Locked team ${lock.team_number ?? ""} is not in the lock's division.`,
        });
      }
    }
  }

  for (const [slot, locks] of bySlot) {
    if (locks.length <= 1) continue;
    // Two teams locked to the same tee are OK only when they play each other;
    // that is validated later when matchups are known. Flag as soft conflict here.
    conflicts.push({
      code: "same_position",
      message: `${locks.length} partnerships are locked to tee position ${slot + 1}. They may share it only when scheduled against each other.`,
    });
  }

  return conflicts;
}

/**
 * Reorder a week's generated matchups so locked partnerships occupy their
 * locked tee slots. Opponent rotation from the engine is preserved; only
 * tee-slot assignment changes. Does not lock the opponent.
 */
function partyFromLock(lock: TeeTimeLock): TeeLockConflictParty {
  return {
    lockId: lock.id,
    leagueTeamId: lock.league_team_id,
    partnershipId: lock.partnership_id,
    partnershipName: lock.partnership_name ?? `Team ${lock.team_number ?? "?"}`,
    teamNumber: lock.team_number ?? null,
    positionCode: lock.position_code,
    positionLabel: formatLockPosition(lock),
  };
}

/**
 * Detect when two locked partnerships play each other but require different
 * tee positions (e.g. first vs last). Both locks cannot be honored that week.
 */
export function detectIncompatibleLockMatchups(options: {
  matchups: GeneratedMatchup[];
  locks: TeeTimeLock[];
  partnershipToTeamId: Map<string, string>;
  weekNumber: number;
  currentWeekNumber?: number;
  weekDate?: string | null;
  divisionId?: string | null;
  divisionName?: string | null;
}): TeeLockConflict[] {
  const active = options.locks.filter((l) =>
    lockAppliesToWeek(l, options.weekNumber, {
      currentWeekNumber: options.currentWeekNumber,
    })
  );
  const byTeam = new Map(active.map((l) => [l.league_team_id, l]));
  const out: TeeLockConflict[] = [];

  for (const m of options.matchups) {
    if (m.isBye || !m.partnershipBId) continue;
    const teamA = options.partnershipToTeamId.get(m.partnershipAId);
    const teamB = options.partnershipToTeamId.get(m.partnershipBId);
    if (!teamA || !teamB) continue;
    const lockA = byTeam.get(teamA);
    const lockB = byTeam.get(teamB);
    if (!lockA || !lockB) continue;
    const slotA = resolveLockSlotIndex(lockA, options.matchups.length);
    const slotB = resolveLockSlotIndex(lockB, options.matchups.length);
    if (slotA == null || slotB == null) continue;
    if (slotA === slotB) continue;

    const parties = [partyFromLock(lockA), partyFromLock(lockB)];
    out.push({
      code: "incompatible_locks",
      weekNumber: options.weekNumber,
      weekDate: options.weekDate ?? null,
      divisionId: options.divisionId ?? lockA.division_id ?? lockB.division_id,
      divisionName: options.divisionName ?? null,
      parties,
      message: [
        `Week ${options.weekNumber}`,
        options.weekDate ? `(${options.weekDate})` : null,
        options.divisionName ? `· ${options.divisionName}` : null,
        `— ${parties[0].partnershipName} locked to ${parties[0].positionLabel}`,
        `and ${parties[1].partnershipName} locked to ${parties[1].positionLabel}`,
        `are scheduled against each other. Both locks cannot be honored this week.`,
      ]
        .filter(Boolean)
        .join(" "),
    });
  }
  return out;
}

export function applyTeeLocksToWeekMatchups(options: {
  matchups: GeneratedMatchup[];
  locks: TeeTimeLock[];
  partnershipToTeamId: Map<string, string>;
  weekNumber: number;
  currentWeekNumber?: number;
  weekDate?: string | null;
  divisionId?: string | null;
  divisionName?: string | null;
}): { matchups: GeneratedMatchup[]; conflicts: TeeLockConflict[] } {
  const week = options.matchups.map((m) => ({ ...m }));
  const conflicts = detectTeeLockConflicts({
    locks: options.locks,
    slotCount: week.length,
    weekNumber: options.weekNumber,
    currentWeekNumber: options.currentWeekNumber,
  });

  const incompatible = detectIncompatibleLockMatchups({
    matchups: week,
    locks: options.locks,
    partnershipToTeamId: options.partnershipToTeamId,
    weekNumber: options.weekNumber,
    currentWeekNumber: options.currentWeekNumber,
    weekDate: options.weekDate,
    divisionId: options.divisionId,
    divisionName: options.divisionName,
  });
  if (incompatible.length > 0) {
    return {
      matchups: week,
      conflicts: [...conflicts, ...incompatible],
    };
  }

  const active = options.locks.filter((l) =>
    lockAppliesToWeek(l, options.weekNumber, {
      currentWeekNumber: options.currentWeekNumber,
    })
  );

  for (const lock of active) {
    const targetSlot = resolveLockSlotIndex(lock, week.length);
    if (targetSlot == null) continue;

    const currentIndex = week.findIndex((m) => {
      const a = options.partnershipToTeamId.get(m.partnershipAId);
      const b = m.partnershipBId
        ? options.partnershipToTeamId.get(m.partnershipBId)
        : null;
      return a === lock.league_team_id || b === lock.league_team_id;
    });
    if (currentIndex < 0) {
      if (week.some((m) => m.isBye)) {
        conflicts.push({
          code: "bye_conflict",
          message: `Locked partnership (team ${lock.team_number ?? "?"}) is not scheduled this week (possible BYE).`,
          weekNumber: options.weekNumber,
          weekDate: options.weekDate ?? null,
          divisionId: options.divisionId ?? lock.division_id,
          divisionName: options.divisionName ?? null,
        });
      }
      continue;
    }
    if (currentIndex === targetSlot) continue;

    // If another lock already owns targetSlot and these two play each other,
    // leave them together.
    const atTarget = week[targetSlot];
    const a = options.partnershipToTeamId.get(atTarget.partnershipAId);
    const b = atTarget.partnershipBId
      ? options.partnershipToTeamId.get(atTarget.partnershipBId)
      : null;
    const sameMatchup =
      a === lock.league_team_id || b === lock.league_team_id;
    if (sameMatchup) continue;

    const tmp = week[targetSlot];
    week[targetSlot] = week[currentIndex];
    week[currentIndex] = tmp;
  }

  // Reassign teeSlotIndex to array order.
  week.forEach((m, i) => {
    m.teeSlotIndex = i;
  });

  // Hard-fail same-position locks that are NOT playing each other.
  const hard: TeeLockConflict[] = [];
  const occupied = new Map<number, string>();
  for (const lock of active) {
    const slot = resolveLockSlotIndex(lock, week.length);
    if (slot == null) continue;
    const m = week[slot];
    const a = options.partnershipToTeamId.get(m.partnershipAId);
    const b = m.partnershipBId
      ? options.partnershipToTeamId.get(m.partnershipBId)
      : null;
    const inSlot = a === lock.league_team_id || b === lock.league_team_id;
    if (!inSlot) {
      hard.push({
        code: "same_position",
        weekNumber: options.weekNumber,
        weekDate: options.weekDate ?? null,
        divisionId: options.divisionId ?? lock.division_id,
        divisionName: options.divisionName ?? null,
        parties: [partyFromLock(lock)],
        message: `Could not place locked team ${lock.team_number ?? "?"} into tee position ${slot + 1} without breaking another lock.`,
      });
      continue;
    }
    const prior = occupied.get(slot);
    if (prior && prior !== lock.league_team_id) {
      const bothInMatchup =
        (a === prior || b === prior) &&
        (a === lock.league_team_id || b === lock.league_team_id);
      if (!bothInMatchup) {
        const other = active.find((l) => l.league_team_id === prior);
        hard.push({
          code: "same_position",
          weekNumber: options.weekNumber,
          weekDate: options.weekDate ?? null,
          divisionId: options.divisionId ?? lock.division_id,
          divisionName: options.divisionName ?? null,
          parties: [
            partyFromLock(lock),
            ...(other ? [partyFromLock(other)] : []),
          ],
          message: `Two locked partnerships require tee position ${slot + 1} but are not scheduled against each other.`,
        });
      }
    } else {
      occupied.set(slot, lock.league_team_id);
    }
  }

  return {
    matchups: week,
    conflicts: [...conflicts.filter((c) => c.code !== "same_position"), ...hard],
  };
}

export async function listTeeTimeLocks(
  session: ManagerSession,
  leagueId: string,
  divisionId?: string | null
): Promise<TeeTimeLock[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  let query = supabase
    .from("league_tee_time_locks")
    .select("*")
    .eq("league_id", leagueId)
    .order("created_at", { ascending: true });
  if (divisionId) query = query.eq("division_id", divisionId);
  const { data, error } = await query;
  if (error) {
    console.error("listTeeTimeLocks:", error);
    throw new Error("Could not load tee time locks.");
  }

  const teams = await ensureLeagueTeamNumbers(session, leagueId, {
    divisionId: divisionId ?? null,
  });
  const byTeam = new Map(teams.map((t) => [t.league_team_id, t]));
  const byPartnership = new Map(teams.map((t) => [t.partnership_id, t]));

  return (data ?? []).map((row) => {
    const team =
      byTeam.get(String(row.league_team_id)) ??
      byPartnership.get(String(row.partnership_id));
    const skipped = normalizeSkippedWeeks(row.skipped_weeks);
    return {
      id: String(row.id),
      league_id: String(row.league_id),
      division_id: row.division_id ? String(row.division_id) : null,
      league_team_id: String(row.league_team_id),
      partnership_id: String(row.partnership_id),
      position_code: row.position_code as TeeLockPositionCode,
      position_index:
        row.position_index === null || row.position_index === undefined
          ? null
          : Number(row.position_index),
      apply_scope: row.apply_scope as TeeLockApplyScope,
      week_number:
        row.week_number === null || row.week_number === undefined
          ? null
          : Number(row.week_number),
      active: row.active === true,
      skipped_weeks: skipped,
      team_number: team?.team_number,
      partnership_name: team?.partnership_name,
    };
  });
}

export async function upsertTeeTimeLock(options: {
  session: ManagerSession;
  leagueId: string;
  divisionId?: string | null;
  leagueTeamId: string;
  partnershipId: string;
  positionCode: TeeLockPositionCode;
  positionIndex?: number | null;
  applyScope: TeeLockApplyScope;
  weekNumber?: number | null;
  active?: boolean;
  id?: string | null;
}): Promise<{ ok: true; lock: TeeTimeLock } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const supabase = requireSupabase();

  const teams = await ensureLeagueTeamNumbers(options.session, options.leagueId, {
    divisionId: options.divisionId ?? null,
  });
  const team = teams.find(
    (t) =>
      t.league_team_id === options.leagueTeamId ||
      t.partnership_id === options.partnershipId
  );
  if (!team?.league_team_id) {
    return { ok: false, message: "League team not found for this lock." };
  }

  const lockId = options.id ?? randomUUID();
  let skippedWeeks: number[] = [];
  if (options.id) {
    const { data: existing } = await supabase
      .from("league_tee_time_locks")
      .select("skipped_weeks")
      .eq("id", options.id)
      .eq("league_id", options.leagueId)
      .maybeSingle();
    skippedWeeks = normalizeSkippedWeeks(existing?.skipped_weeks);
  }

  const row = {
    id: lockId,
    league_id: options.leagueId,
    division_id: options.divisionId ?? team.division_id ?? null,
    league_team_id: team.league_team_id,
    partnership_id: team.partnership_id,
    position_code: options.positionCode,
    position_index:
      options.positionCode === "index"
        ? options.positionIndex ?? null
        : options.positionCode === "second"
          ? 2
          : options.positionCode === "third"
            ? 3
            : options.positionCode === "first"
              ? 1
              : null,
    apply_scope: options.applyScope,
    week_number:
      options.applyScope === "selected_week" ? options.weekNumber ?? null : null,
    active: options.active !== false,
    skipped_weeks: skippedWeeks,
    created_by_manager_id: options.session.id,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase.from("league_tee_time_locks").upsert(row, {
    onConflict: "id",
  });
  if (error) {
    console.error("upsertTeeTimeLock:", error);
    if (error.code === "23505") {
      return {
        ok: false,
        message: "That partnership already has an active tee time lock.",
      };
    }
    return { ok: false, message: "Could not save tee time lock." };
  }

  const locks = await listTeeTimeLocks(
    options.session,
    options.leagueId,
    options.divisionId
  );
  const lock = locks.find((l) => l.id === row.id);
  if (!lock) return { ok: false, message: "Lock saved but could not be reloaded." };
  return { ok: true, lock };
}

export async function deleteTeeTimeLock(options: {
  session: ManagerSession;
  leagueId: string;
  lockId: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("league_tee_time_locks")
    .delete()
    .eq("id", options.lockId)
    .eq("league_id", options.leagueId);
  if (error) {
    console.error("deleteTeeTimeLock:", error);
    return { ok: false, message: "Could not remove tee time lock." };
  }
  return { ok: true };
}

/**
 * Skip a recurring lock for one week only. Does not change position or remove
 * the lock for other weeks.
 */
export async function skipTeeTimeLockForWeek(options: {
  session: ManagerSession;
  leagueId: string;
  lockId: string;
  weekNumber: number;
}): Promise<{ ok: true; lock: TeeTimeLock } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  if (!Number.isFinite(options.weekNumber) || options.weekNumber < 1) {
    return { ok: false, message: "Week number is required." };
  }
  const supabase = requireSupabase();
  const { data: row, error: loadError } = await supabase
    .from("league_tee_time_locks")
    .select("*")
    .eq("id", options.lockId)
    .eq("league_id", options.leagueId)
    .maybeSingle();
  if (loadError || !row) {
    return { ok: false, message: "Tee time lock not found." };
  }
  const existing = normalizeSkippedWeeks(row.skipped_weeks);
  if (!existing.includes(options.weekNumber)) {
    existing.push(options.weekNumber);
  }
  existing.sort((a: number, b: number) => a - b);
  const { error } = await supabase
    .from("league_tee_time_locks")
    .update({
      skipped_weeks: existing,
      updated_at: new Date().toISOString(),
    })
    .eq("id", options.lockId)
    .eq("league_id", options.leagueId);
  if (error) {
    console.error("skipTeeTimeLockForWeek:", error);
    return { ok: false, message: "Could not save one-week lock override." };
  }
  const locks = await listTeeTimeLocks(options.session, options.leagueId);
  const lock = locks.find((l) => l.id === options.lockId);
  if (!lock) return { ok: false, message: "Override saved but lock reload failed." };
  return { ok: true, lock };
}

export function formatLockPosition(lock: TeeTimeLock): string {
  switch (lock.position_code) {
    case "first":
      return "First tee time";
    case "second":
      return "Second tee time";
    case "third":
      return "Third tee time";
    case "last":
      return "Last tee time";
    case "index":
      return `Tee time #${lock.position_index ?? "?"}`;
    default:
      return lock.position_code;
  }
}
