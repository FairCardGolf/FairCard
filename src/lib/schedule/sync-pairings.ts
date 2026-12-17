/**
 * Schedule → Pairings synchronization.
 * Durable writes go through faircard_apply_week_schedule_revision (single txn).
 * This module keeps consistency checks and a thin re-sync helper.
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { loadWeekSchedule } from "@/lib/schedule/store";
import { applyWeekScheduleRevision } from "@/lib/schedule/atomic-week";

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
      scheduleRevision?: number;
    }
  | {
      ok: false;
      message: string;
      requiresPublishedConfirm?: boolean;
      protected?: boolean;
      revisionConflict?: boolean;
    };

/**
 * Re-materialize draft Pairings from the authoritative Schedule week inside
 * one database transaction (lock + revision + sync).
 */
export async function syncPairingsFromWeekSchedule(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  confirmPublishedResync?: boolean;
  force?: boolean;
  failPoint?: string | null;
}): Promise<SyncPairingsResult> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) return { ok: false, message: "League week not found." };

  const week = await loadWeekSchedule(
    options.session,
    options.leagueId,
    options.eventId
  );

  const applied = await applyWeekScheduleRevision({
    session: options.session,
    leagueId: options.leagueId,
    eventId: options.eventId,
    expectedRevision: week.schedule_revision,
    matchups: week.matchups,
    confirmPublishedResync: options.confirmPublishedResync,
    allowProtected: Boolean(options.force),
    failPoint: options.failPoint,
  });

  if (!applied.ok) {
    return {
      ok: false,
      message: applied.message,
      requiresPublishedConfirm: applied.requiresPublishedConfirm,
      protected: applied.protected,
      revisionConflict: applied.revisionConflict,
    };
  }

  return {
    ok: true,
    pairingCount: applied.pairingCount,
    unpublishedForReview: applied.unpublishedForReview,
    message: applied.message,
    scheduleRevision: applied.scheduleRevision,
  };
}

/**
 * Compare Schedule participants vs published Pairings golfers/guests.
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
