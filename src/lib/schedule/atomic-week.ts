/**
 * Atomic Schedule↔Pairings week apply via a single Postgres RPC transaction.
 * Auth/validation still run in Hub TypeScript; all durable writes for a week
 * mutation happen inside faircard_apply_week_schedule_revision.
 */
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import type { ScheduleMatchup } from "@/lib/schedule/types";
import type { LeagueEnrollmentIssue } from "@/lib/schedule/enrollment-types";

export type AtomicApplyResult =
  | {
      ok: true;
      scheduleRevision: number;
      pairingCount: number;
      unpublishedForReview: boolean;
      message?: string;
    }
  | {
      ok: false;
      message: string;
      requiresPublishedConfirm?: boolean;
      revisionConflict?: boolean;
      protected?: boolean;
      expectedRevision?: number;
      actualRevision?: number;
      enrollment?: LeagueEnrollmentIssue;
    };

export type WeekMatchupPayload = {
  id: string;
  pairing_id?: string | null;
  session_index: number;
  slot_index: number;
  tee_time: string | null;
  partnership_a_id: string | null;
  partnership_b_id: string | null;
  division_id?: string | null;
  team_a_id?: string | null;
  team_b_id?: string | null;
  is_bye: boolean;
  label: string | null;
  participants: Array<{
    id: string;
    side: "a" | "b";
    partnership_id: string | null;
    original_golfer_id: string | null;
    actual_golfer_id: string | null;
    guest_golfer_id: string | null;
    is_substitute: boolean;
    replaced_golfer_id: string | null;
    handicap_snapshot: number | null;
    display_first_name: string;
    display_last_name: string;
  }>;
};

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export function matchupsToPayload(
  matchups: ScheduleMatchup[]
): WeekMatchupPayload[] {
  return [...matchups]
    .sort((a, b) => a.slot_index - b.slot_index)
    .map((m) => ({
      id: m.id,
      pairing_id: m.pairing_id,
      session_index: m.session_index,
      slot_index: m.slot_index,
      tee_time: m.tee_time,
      partnership_a_id: m.partnership_a_id,
      partnership_b_id: m.partnership_b_id,
      division_id: m.division_id,
      team_a_id: m.team_a_id,
      team_b_id: m.team_b_id,
      is_bye: m.is_bye,
      label: m.label,
      participants: m.participants
        .filter((p) => p.actual_golfer_id || p.guest_golfer_id)
        .map((p) => ({
          id: p.id,
          side: p.side,
          partnership_id: p.partnership_id,
          original_golfer_id: p.original_golfer_id,
          actual_golfer_id: p.actual_golfer_id,
          guest_golfer_id: p.guest_golfer_id,
          is_substitute: p.is_substitute,
          replaced_golfer_id: p.replaced_golfer_id,
          handicap_snapshot: p.handicap_snapshot,
          display_first_name: p.first_name,
          display_last_name: p.last_name,
        })),
    }));
}

function mapRpcError(message: string, hint?: string | null): AtomicApplyResult {
  const text = `${message} ${hint ?? ""}`;
  if (text.includes("published_confirm_required")) {
    return {
      ok: false,
      requiresPublishedConfirm: true,
      message:
        "Published Pairings exist for this week. Saving the Schedule will update groups and return them to draft so you can review and republish before scoring.",
    };
  }
  if (text.includes("schedule_revision_conflict")) {
    const expected = hint?.match(/expected=(\d+)/)?.[1];
    const actual = hint?.match(/actual=(\d+)/)?.[1];
    return {
      ok: false,
      revisionConflict: true,
      expectedRevision: expected ? Number(expected) : undefined,
      actualRevision: actual ? Number(actual) : undefined,
      message:
        "This week’s schedule was updated by someone else. Reload the week to see the latest assignments, then re-apply your changes.",
    };
  }
  if (text.includes("week_protected")) {
    return {
      ok: false,
      protected: true,
      message:
        hint?.trim() ||
        "This week is protected. Use audited correction workflows.",
    };
  }
  if (text.includes("duplicate_golfer") || text.includes("duplicate_guest")) {
    return {
      ok: false,
      message: "A golfer or guest appears more than once in this week.",
    };
  }
  if (text.includes("faircard_fail_point:")) {
    return { ok: false, message: text.trim() };
  }
  if (text.includes("faircard_auth:")) {
    return { ok: false, message: "Not authorized for this league." };
  }
  if (text.includes("faircard_enrollment")) {
    return {
      ok: false,
      message:
        hint?.trim() ||
        "This schedule includes golfers who are not enrolled in this league.",
    };
  }
  return {
    ok: false,
    message: hint?.trim() || message || "Could not save the week schedule.",
  };
}

function isScheduleMatchupArray(
  matchups: ScheduleMatchup[] | WeekMatchupPayload[]
): matchups is ScheduleMatchup[] {
  if (matchups.length === 0) return true;
  const firstPart = matchups[0]?.participants?.[0] as
    | { first_name?: string; display_first_name?: string }
    | undefined;
  return Boolean(firstPart && "first_name" in firstPart) || !firstPart;
}

export async function applyWeekScheduleRevision(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  expectedRevision: number;
  matchups: ScheduleMatchup[] | WeekMatchupPayload[];
  confirmPublishedResync?: boolean;
  allowProtected?: boolean;
  /** Staging/test only — never set from UI. */
  failPoint?: string | null;
  /** When set, only matchups for this division are replaced. */
  divisionScope?: string | null;
}): Promise<AtomicApplyResult> {
  const supabase = requireSupabase();
  const matchupsJson = isScheduleMatchupArray(options.matchups)
    ? matchupsToPayload(options.matchups)
    : options.matchups;

  const { data, error } = await supabase.rpc(
    "faircard_apply_week_schedule_revision",
    {
      p_manager_id: options.session.id,
      p_league_id: options.leagueId,
      p_event_id: options.eventId,
      p_expected_revision: options.expectedRevision,
      p_matchups: matchupsJson,
      p_confirm_published: Boolean(options.confirmPublishedResync),
      p_allow_protected: Boolean(options.allowProtected),
      p_fail_point: options.failPoint ?? null,
      p_division_scope: options.divisionScope ?? null,
    }
  );

  if (error) {
    console.error("applyWeekScheduleRevision:", error);
    const mapped = mapRpcError(error.message, error.hint);
    if (
      !mapped.ok &&
      `${error.message} ${error.hint ?? ""}`.includes("faircard_enrollment")
    ) {
      const { eventScheduleEnrollmentIssue } = await import(
        "@/lib/schedule/enrollment"
      );
      const enrollment = await eventScheduleEnrollmentIssue(
        options.leagueId,
        options.eventId
      );
      if (enrollment) {
        return { ...mapped, message: enrollment.message, enrollment };
      }
    }
    return mapped;
  }

  const row = data as Record<string, unknown> | null;
  if (!row || row.ok !== true) {
    return { ok: false, message: "Schedule apply returned no result." };
  }

  const unpublished = row.unpublished_for_review === true;
  const pairingCount = Number(row.pairing_count ?? 0);
  return {
    ok: true,
    scheduleRevision: Number(row.schedule_revision ?? options.expectedRevision + 1),
    pairingCount,
    unpublishedForReview: unpublished,
    message: unpublished
      ? `Schedule saved and ${pairingCount} pairing group(s) updated. Groups are draft — review and republish before scoring.`
      : `Synchronized ${pairingCount} pairing group(s) from the Schedule.`,
  };
}

export async function applySeasonScheduleRevisions(options: {
  session: ManagerSession;
  leagueId: string;
  weeks: Array<{
    eventId: string;
    expectedRevision: number;
    matchups: ScheduleMatchup[];
  }>;
  confirmPublishedResync?: boolean;
  failPoint?: string | null;
}): Promise<AtomicApplyResult & { weekResults?: unknown }> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc(
    "faircard_apply_season_schedule_revisions",
    {
      p_manager_id: options.session.id,
      p_league_id: options.leagueId,
      p_weeks: options.weeks.map((w) => ({
        event_id: w.eventId,
        expected_revision: w.expectedRevision,
        matchups: matchupsToPayload(w.matchups),
      })),
      p_confirm_published: Boolean(options.confirmPublishedResync),
      p_fail_point: options.failPoint ?? null,
    }
  );

  if (error) {
    console.error("applySeasonScheduleRevisions:", error);
    return mapRpcError(error.message, error.hint);
  }

  return {
    ok: true,
    scheduleRevision: 0,
    pairingCount: 0,
    unpublishedForReview: false,
    weekResults: data,
    message: "Season schedule saved and Pairings synchronized.",
  };
}

export async function publishLeaguePairingsAtomic(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  expectedRevision: number;
  publish: boolean;
}): Promise<AtomicApplyResult> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc("faircard_publish_league_pairings", {
    p_manager_id: options.session.id,
    p_league_id: options.leagueId,
    p_event_id: options.eventId,
    p_expected_revision: options.expectedRevision,
    p_publish: options.publish,
  });

  if (error) {
    console.error("publishLeaguePairingsAtomic:", error);
    const mapped = mapRpcError(error.message, error.hint);
    if (
      !mapped.ok &&
      `${error.message} ${error.hint ?? ""}`.includes("faircard_enrollment")
    ) {
      const { eventScheduleEnrollmentIssue } = await import(
        "@/lib/schedule/enrollment"
      );
      const enrollment = await eventScheduleEnrollmentIssue(
        options.leagueId,
        options.eventId
      );
      if (enrollment) {
        return { ...mapped, message: enrollment.message, enrollment };
      }
    }
    return mapped;
  }

  const row = data as Record<string, unknown> | null;
  return {
    ok: true,
    scheduleRevision: Number(row?.schedule_revision ?? options.expectedRevision + 1),
    pairingCount: 0,
    unpublishedForReview: !options.publish,
    message: options.publish ? "Pairings published." : "Pairings saved as draft.",
  };
}

export async function loadEventScheduleRevision(
  eventId: string
): Promise<number> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("league_events")
    .select("schedule_revision")
    .eq("id", eventId)
    .maybeSingle();
  if (error) {
    console.error("loadEventScheduleRevision:", error);
    throw new Error("Could not load schedule revision.");
  }
  return Number(data?.schedule_revision ?? 1);
}
