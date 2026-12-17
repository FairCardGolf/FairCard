/**
 * Schedule → Pairings synchronization.
 * Schedule (league_event_matchups / participants) is authoritative for weekly
 * assignments. Draft Pairings are materialized for Live Scoring publish flow.
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { loadWeekSchedule } from "@/lib/schedule/store";
import type { ScheduleMatchup, ScheduleParticipant } from "@/lib/schedule/types";

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export type SyncPairingsResult =
  | {
      ok: true;
      pairingCount: number;
      unpublishedForReview: boolean;
      message?: string;
    }
  | {
      ok: false;
      message: string;
      requiresPublishedConfirm?: boolean;
      protected?: boolean;
    };

async function eventIsProtected(
  eventId: string
): Promise<{ protected: boolean; reason?: string }> {
  const supabase = requireSupabase();
  const { data: event } = await supabase
    .from("league_events")
    .select("competition_phase, started_at, finalized_at, status")
    .eq("id", eventId)
    .maybeSingle();

  if (event?.finalized_at || event?.competition_phase === "finalized") {
    return {
      protected: true,
      reason:
        "This week is finalized. Use audited correction workflows — Pairings were not auto-synced.",
    };
  }
  if (
    event?.started_at ||
    event?.competition_phase === "in_progress" ||
    event?.competition_phase === "ready_to_finalize"
  ) {
    return {
      protected: true,
      reason:
        "This week has started (handicaps locked). Pairings were not auto-synced. Use audited substitute/correction workflows.",
    };
  }

  const { count: cards } = await supabase
    .from("league_scorecards")
    .select("id", { count: "exact", head: true })
    .eq("league_event_id", eventId);
  if ((cards ?? 0) > 0) {
    return {
      protected: true,
      reason:
        "This week already has scorecards. Pairings were not auto-synced to protect historical records.",
    };
  }

  const { count: snaps } = await supabase
    .from("league_event_handicap_snapshots")
    .select("id", { count: "exact", head: true })
    .eq("league_event_id", eventId);
  if ((snaps ?? 0) > 0) {
    return {
      protected: true,
      reason:
        "This week has handicap locks. Pairings were not auto-synced.",
    };
  }

  return { protected: false };
}

function displayName(p: ScheduleParticipant): string {
  const first = p.first_name?.trim() ?? "";
  const last = p.last_name?.trim() ?? "";
  const base = `${first} ${last}`.trim() || "Golfer";
  return p.is_substitute ? `${base} (SUB)` : base;
}

/**
 * Materialize / update draft Pairings from the authoritative Schedule week.
 * Idempotent. Uses league_events row lock for concurrency.
 */
export async function syncPairingsFromWeekSchedule(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  /** Required when published pairings will be unpublished for review. */
  confirmPublishedResync?: boolean;
  /** When true, skip protected-week check (never used for scored weeks). */
  force?: boolean;
}): Promise<SyncPairingsResult> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) return { ok: false, message: "League week not found." };

  const protection = await eventIsProtected(options.eventId);
  if (protection.protected && !options.force) {
    return {
      ok: false,
      protected: true,
      message: protection.reason ?? "Week is protected from automatic sync.",
    };
  }

  const week = await loadWeekSchedule(
    options.session,
    options.leagueId,
    options.eventId
  );
  const supabase = requireSupabase();

  // Serialize concurrent syncs for this event.
  const { error: lockErr } = await supabase.rpc("faircard_lock_league_event", {
    p_event_id: options.eventId,
  });
  // RPC may not exist yet — fall back to touch update on event row.
  if (lockErr) {
    await supabase
      .from("league_events")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", options.eventId);
  }

  const { data: existingPairings, error: pairErr } = await supabase
    .from("league_pairings")
    .select("id, group_number, status, tee_time, starting_hole, label, published_at")
    .eq("league_event_id", options.eventId)
    .order("group_number", { ascending: true });
  if (pairErr) {
    console.error("syncPairings load:", pairErr);
    return { ok: false, message: "Could not load existing pairings." };
  }

  const wasPublished = (existingPairings ?? []).some(
    (p) => p.status === "published"
  );
  if (wasPublished && !options.confirmPublishedResync) {
    return {
      ok: false,
      requiresPublishedConfirm: true,
      message:
        "Published Pairings exist for this week. Saving the Schedule will update groups and return them to draft so you can review and republish before scoring.",
    };
  }

  const sortedMatchups = [...week.matchups].sort(
    (a, b) => a.slot_index - b.slot_index
  );

  const pairingById = new Map(
    (existingPairings ?? []).map((p) => [String(p.id), p])
  );
  const usedPairingIds = new Set<string>();
  const now = new Date().toISOString();
  const startingHole = league.starting_hole || 1;

  // Prefer matchup.pairing_id; else reuse by group_number; else create.
  const unusedByGroup = new Map<number, string>();
  for (const p of existingPairings ?? []) {
    unusedByGroup.set(Number(p.group_number), String(p.id));
  }

  type Planned = { matchup: ScheduleMatchup; pairingId: string; created: boolean };
  const planned: Planned[] = [];

  for (const matchup of sortedMatchups) {
    let pairingId =
      matchup.pairing_id && pairingById.has(matchup.pairing_id)
        ? matchup.pairing_id
        : null;

    if (!pairingId) {
      const byGroup = unusedByGroup.get(matchup.slot_index);
      if (byGroup && !usedPairingIds.has(byGroup)) {
        pairingId = byGroup;
      }
    }

    if (!pairingId) {
      for (const p of existingPairings ?? []) {
        const id = String(p.id);
        if (!usedPairingIds.has(id)) {
          pairingId = id;
          break;
        }
      }
    }

    let created = false;
    if (!pairingId) {
      pairingId = randomUUID();
      created = true;
    }
    usedPairingIds.add(pairingId);
    planned.push({ matchup, pairingId, created });
  }

  // Park reused pairings at high group numbers to avoid unique conflicts.
  let temp = 9000;
  for (const item of planned) {
    if (item.created) continue;
    const { error } = await supabase
      .from("league_pairings")
      .update({ group_number: temp++, updated_at: now })
      .eq("id", item.pairingId)
      .eq("league_event_id", options.eventId);
    if (error) {
      console.error("syncPairings park:", error);
      return { ok: false, message: "Could not reorder pairing groups." };
    }
  }

  for (const item of planned) {
    const { matchup, pairingId, created } = item;
    if (created) {
      const { error: insErr } = await supabase.from("league_pairings").insert({
        id: pairingId,
        league_event_id: options.eventId,
        group_number: matchup.slot_index,
        starting_hole: startingHole,
        tee_time: matchup.tee_time,
        status: "draft",
        label: matchup.label || `Group ${matchup.slot_index}`,
        published_at: null,
        created_at: now,
        updated_at: now,
      });
      if (insErr) {
        console.error("syncPairings create:", insErr);
        return {
          ok: false,
          message:
            insErr.code === "23505"
              ? "Pairing group conflict — refresh and try again."
              : "Could not create pairing group from schedule.",
        };
      }
    } else {
      const { error: updErr } = await supabase
        .from("league_pairings")
        .update({
          group_number: matchup.slot_index,
          starting_hole: startingHole,
          tee_time: matchup.tee_time,
          label: matchup.label || `Group ${matchup.slot_index}`,
          status: "draft",
          published_at: null,
          updated_at: now,
        })
        .eq("id", pairingId)
        .eq("league_event_id", options.eventId);
      if (updErr) {
        console.error("syncPairings update:", updErr);
        return {
          ok: false,
          message: "Could not update pairing from schedule.",
        };
      }
    }

    if (matchup.pairing_id !== pairingId) {
      await supabase
        .from("league_event_matchups")
        .update({
          pairing_id: pairingId,
          updated_at: now,
        })
        .eq("id", matchup.id)
        .eq("league_event_id", options.eventId);
    }

    const playerSync = await syncPairingPlayers({
      eventId: options.eventId,
      pairingId,
      matchup,
    });
    if (!playerSync.ok) return playerSync;
  }

  // Remove orphan pairings not linked to any current matchup (no scorecards path already gated).
  for (const p of existingPairings ?? []) {
    const id = String(p.id);
    if (usedPairingIds.has(id)) continue;
    await supabase.from("league_pairing_players").delete().eq("pairing_id", id);
    await supabase
      .from("league_pairings")
      .delete()
      .eq("id", id)
      .eq("league_event_id", options.eventId);
  }

  // Ensure every remaining pairing is draft when we unpublished.
  if (wasPublished) {
    await supabase
      .from("league_pairings")
      .update({ status: "draft", published_at: null, updated_at: now })
      .eq("league_event_id", options.eventId);
  }

  return {
    ok: true,
    pairingCount: sortedMatchups.length,
    unpublishedForReview: wasPublished,
    message: wasPublished
      ? `Schedule saved and ${sortedMatchups.length} pairing group(s) updated. Groups are draft — review and republish before scoring.`
      : `Synchronized ${sortedMatchups.length} pairing group(s) from the Schedule.`,
  };
}

async function syncPairingPlayers(options: {
  eventId: string;
  pairingId: string;
  matchup: ScheduleMatchup;
}): Promise<SyncPairingsResult | { ok: true }> {
  const supabase = requireSupabase();
  const { data: existing } = await supabase
    .from("league_pairing_players")
    .select("*")
    .eq("pairing_id", options.pairingId);

  const byParticipant = new Map<string, Record<string, unknown>>();
  const byGolfer = new Map<string, Record<string, unknown>>();
  const byGuest = new Map<string, Record<string, unknown>>();
  for (const row of existing ?? []) {
    if (row.matchup_participant_id) {
      byParticipant.set(String(row.matchup_participant_id), row);
    }
    if (row.player_id) byGolfer.set(String(row.player_id), row);
    if (row.guest_golfer_id) byGuest.set(String(row.guest_golfer_id), row);
  }

  const keepIds = new Set<string>();
  let teamSlot = 1;

  for (const part of options.matchup.participants) {
    // Prefer actual player; guests use guest_golfer_id with null player_id
    const isGuest = Boolean(part.guest_golfer_id);
    const golferId = part.actual_golfer_id;
    if (!isGuest && !golferId) continue;

    let row =
      byParticipant.get(part.id) ||
      (golferId ? byGolfer.get(golferId) : undefined) ||
      (part.guest_golfer_id
        ? byGuest.get(part.guest_golfer_id)
        : undefined);

    const payload = {
      pairing_id: options.pairingId,
      league_event_id: options.eventId,
      player_id: isGuest ? null : golferId,
      guest_golfer_id: part.guest_golfer_id,
      original_golfer_id: part.original_golfer_id,
      is_substitute: part.is_substitute,
      replaced_golfer_id: part.replaced_golfer_id,
      handicap_snapshot: part.handicap_snapshot,
      matchup_participant_id: part.id,
      partnership_id: part.partnership_id,
      display_name: displayName(part),
      team_slot: teamSlot,
    };
    teamSlot += 1;

    if (row) {
      const { error } = await supabase
        .from("league_pairing_players")
        .update(payload)
        .eq("id", String(row.id));
      if (error) {
        console.error("syncPairingPlayers update:", error);
        return {
          ok: false,
          message:
            error.code === "23505"
              ? "Duplicate golfer in pairings while syncing from Schedule."
              : "Could not sync pairing players from Schedule.",
        };
      }
      keepIds.add(String(row.id));
    } else {
      const id = randomUUID();
      const { error } = await supabase.from("league_pairing_players").insert({
        id,
        ...payload,
      });
      if (error) {
        console.error("syncPairingPlayers insert:", error);
        return {
          ok: false,
          message:
            error.code === "23505"
              ? "Duplicate golfer assignment blocked while syncing Pairings."
              : "Could not create pairing players from Schedule.",
        };
      }
      keepIds.add(id);
    }
  }

  for (const row of existing ?? []) {
    if (keepIds.has(String(row.id))) continue;
    await supabase.from("league_pairing_players").delete().eq("id", String(row.id));
  }

  return { ok: true };
}

/**
 * Compare Schedule participants vs published Pairings golfers/guests.
 * Returns null when consistent (or when no schedule participants yet).
 */
export async function findSchedulePairingsInconsistency(
  eventId: string
): Promise<{
  consistent: boolean;
  hasSchedule: boolean;
  hasPublishedPairings: boolean;
  onlyInSchedule: string[];
  onlyInPairings: string[];
  message?: string;
}> {
  const supabase = requireSupabase();
  const { data: parts } = await supabase
    .from("league_event_matchup_participants")
    .select("actual_golfer_id, guest_golfer_id")
    .eq("league_event_id", eventId);

  const scheduleKeys = new Set<string>();
  for (const p of parts ?? []) {
    if (p.actual_golfer_id) scheduleKeys.add(`g:${p.actual_golfer_id}`);
    if (p.guest_golfer_id) scheduleKeys.add(`guest:${p.guest_golfer_id}`);
  }

  const { data: published } = await supabase
    .from("league_pairings")
    .select("id")
    .eq("league_event_id", eventId)
    .eq("status", "published");

  const publishedIds = (published ?? []).map((p) => String(p.id));
  const pairingKeys = new Set<string>();
  if (publishedIds.length) {
    const { data: players } = await supabase
      .from("league_pairing_players")
      .select("player_id, guest_golfer_id")
      .in("pairing_id", publishedIds);
    for (const pl of players ?? []) {
      if (pl.player_id) pairingKeys.add(`g:${pl.player_id}`);
      if (pl.guest_golfer_id) pairingKeys.add(`guest:${pl.guest_golfer_id}`);
    }
  }

  const onlyInSchedule = [...scheduleKeys].filter((k) => !pairingKeys.has(k));
  const onlyInPairings = [...pairingKeys].filter((k) => !scheduleKeys.has(k));
  const hasSchedule = scheduleKeys.size > 0;
  const hasPublishedPairings = publishedIds.length > 0;

  if (!hasSchedule) {
    // Legacy Pairings-only weeks remain valid.
    return {
      consistent: true,
      hasSchedule: false,
      hasPublishedPairings,
      onlyInSchedule: [],
      onlyInPairings: [],
    };
  }

  if (!hasPublishedPairings) {
    return {
      consistent: false,
      hasSchedule: true,
      hasPublishedPairings: false,
      onlyInSchedule: [...scheduleKeys],
      onlyInPairings: [],
      message:
        "Schedule assignments exist but Pairings are not published. Publish Pairings from the schedule-synced groups before starting the week or scoring.",
    };
  }

  const consistent =
    onlyInSchedule.length === 0 && onlyInPairings.length === 0;
  return {
    consistent,
    hasSchedule: true,
    hasPublishedPairings: true,
    onlyInSchedule,
    onlyInPairings,
    message: consistent
      ? undefined
      : "Schedule and published Pairings assignments differ. Update the Schedule (or republish Pairings after sync) before Start Week / scoring.",
  };
}
