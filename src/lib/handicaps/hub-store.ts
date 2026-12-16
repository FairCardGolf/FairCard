/**
 * Data loaders for the Manager Hub Handicaps page.
 */
import type { ManagerSession } from "@/lib/session";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { listPendingHandicapReviews } from "@/lib/clubhouse/golfers";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export type HandicapsSummary = {
  approvedGolfers: number;
  pendingApprovals: number;
  averageClubhouseHandicap: number | null;
  activeHandicapLocks: number;
  /** Locks are individual competition snapshots, not unique golfers */
  activeLocksUnit: "competition_snapshots";
};

export async function getHandicapsSummary(
  session: ManagerSession
): Promise<HandicapsSummary> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  const supabase = requireSupabase();

  const { data: members } = await supabase
    .from("clubhouse_memberships")
    .select("golfer_id, handicap_review_status, status")
    .eq("clubhouse_id", clubhouse.id)
    .eq("status", "active");

  const golferIds = (members ?? []).map((m) => String(m.golfer_id));
  let approved = 0;
  let avg: number | null = null;
  if (golferIds.length) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, faircard_handicap, handicap_status")
      .in("id", golferIds);
    const approvedList = (golfers ?? []).filter(
      (g) =>
        g.faircard_handicap != null &&
        g.handicap_status !== "pending_review"
    );
    approved = approvedList.length;
    if (approvedList.length) {
      const sum = approvedList.reduce(
        (s, g) => s + Number(g.faircard_handicap),
        0
      );
      avg = Math.round((sum / approvedList.length) * 10) / 10;
    }
  }

  const pending = await listPendingHandicapReviews(session);

  const { data: clubLeagues } = await supabase
    .from("leagues")
    .select("id")
    .eq("clubhouse_id", clubhouse.id);
  const clubLeagueIds = (clubLeagues ?? []).map((l) => l.id);

  let activeLeagueLocks = 0;
  if (clubLeagueIds.length) {
    const { data: activeEvents } = await supabase
      .from("league_events")
      .select("id")
      .in("league_id", clubLeagueIds)
      .neq("competition_phase", "finalized");
    const activeEventIds = (activeEvents ?? []).map((e) => e.id);
    if (activeEventIds.length) {
      const { count } = await supabase
        .from("league_event_handicap_snapshots")
        .select("id", { count: "exact", head: true })
        .in("league_event_id", activeEventIds)
        .not("golfer_id", "is", null);
      activeLeagueLocks = count ?? 0;
    }
  }

  const { data: tournaments } = await supabase
    .from("tournaments")
    .select("id, finalized_at, status")
    .eq("clubhouse_id", clubhouse.id)
    .is("finalized_at", null)
    .neq("status", "archived");

  let activeTournamentLocks = 0;
  const tIds = (tournaments ?? []).map((t) => t.id);
  if (tIds.length) {
    const { count } = await supabase
      .from("tournament_handicap_snapshots")
      .select("id", { count: "exact", head: true })
      .in("tournament_id", tIds);
    activeTournamentLocks = count ?? 0;
  }

  void leagueLocks;

  return {
    approvedGolfers: approved,
    pendingApprovals: pending.length,
    averageClubhouseHandicap: avg,
    activeHandicapLocks: activeLeagueLocks + activeTournamentLocks,
    activeLocksUnit: "competition_snapshots",
  };
}

export type HandicapGolferRow = {
  golferId: string;
  firstName: string;
  lastName: string;
  currentHandicap: number | null;
  previousHandicap: number | null;
  latestChange: number | null;
  recordedRounds: number;
  lastRoundPlayed: string | null;
  lastHandicapUpdate: string | null;
  status: string;
  hasActiveLock: boolean;
};

export async function listHandicapGolfers(
  session: ManagerSession,
  options?: { search?: string; limit?: number; offset?: number }
): Promise<{ rows: HandicapGolferRow[]; total: number }> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  const supabase = requireSupabase();

  const { data: members } = await supabase
    .from("clubhouse_memberships")
    .select("golfer_id, handicap_review_status")
    .eq("clubhouse_id", clubhouse.id)
    .eq("status", "active");

  const ids = (members ?? []).map((m) => String(m.golfer_id));
  if (!ids.length) return { rows: [], total: 0 };

  const { data: golfers } = await supabase
    .from("golfers")
    .select(
      "id, first_name, last_name, faircard_handicap, handicap_status, rounds_played"
    )
    .in("id", ids);

  const search = (options?.search ?? "").trim().toLowerCase();
  let list = [...(golfers ?? [])];
  if (search) {
    list = list.filter((g) =>
      `${g.first_name} ${g.last_name}`.toLowerCase().includes(search)
    );
  }
  list.sort((a, b) =>
    String(a.last_name).localeCompare(String(b.last_name), undefined, {
      sensitivity: "base",
    })
  );

  const total = list.length;
  const offset = options?.offset ?? 0;
  const limit = options?.limit ?? 100;
  const page = list.slice(offset, offset + limit);

  const rows: HandicapGolferRow[] = [];
  for (const g of page) {
    const { data: hist } = await supabase
      .from("handicap_history")
      .select("previous_handicap, new_handicap, changed_at")
      .eq("golfer_id", g.id)
      .order("changed_at", { ascending: false })
      .limit(1);
    const latest = hist?.[0];
    const { data: lastRound } = await supabase
      .from("golf_rounds")
      .select("played_on")
      .eq("golfer_id", g.id)
      .eq("status", "completed")
      .is("voided_at", null)
      .order("played_on", { ascending: false })
      .limit(1);

    rows.push({
      golferId: String(g.id),
      firstName: String(g.first_name),
      lastName: String(g.last_name),
      currentHandicap:
        g.faircard_handicap == null ? null : Number(g.faircard_handicap),
      previousHandicap:
        latest?.previous_handicap == null
          ? null
          : Number(latest.previous_handicap),
      latestChange:
        latest && latest.new_handicap != null && latest.previous_handicap != null
          ? Number(latest.new_handicap) - Number(latest.previous_handicap)
          : null,
      recordedRounds: Number(g.rounds_played ?? 0),
      lastRoundPlayed: lastRound?.[0]?.played_on
        ? String(lastRound[0].played_on)
        : null,
      lastHandicapUpdate: latest?.changed_at
        ? String(latest.changed_at)
        : null,
      status: String(g.handicap_status ?? ""),
      hasActiveLock: false,
    });
  }

  return { rows, total };
}

export async function listActiveHandicapLocks(session: ManagerSession) {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  const supabase = requireSupabase();

  const locks: Array<{
    golferId: string;
    golferName: string;
    competitionName: string;
    competitionType: "league" | "tournament";
    detail: string;
    startedAt: string | null;
    frozenIndex: number;
    playingHandicap: number | null;
    currentFaircard: number | null;
    status: string;
  }> = [];

  const { data: leagues } = await supabase
    .from("leagues")
    .select("id, name")
    .eq("clubhouse_id", clubhouse.id);
  const leagueMap = new Map((leagues ?? []).map((l) => [l.id, l.name]));

  const leagueIds = [...leagueMap.keys()];
  if (leagueIds.length) {
    const { data: events } = await supabase
      .from("league_events")
      .select("id, league_id, week_number, competition_phase, started_at")
      .in("league_id", leagueIds)
      .neq("competition_phase", "finalized");
    for (const ev of events ?? []) {
      const { data: snaps } = await supabase
        .from("league_event_handicap_snapshots")
        .select(
          "golfer_id, frozen_handicap_index, playing_handicap, locked_at"
        )
        .eq("league_event_id", ev.id)
        .not("golfer_id", "is", null);
      for (const s of snaps ?? []) {
        const { data: g } = await supabase
          .from("golfers")
          .select("first_name, last_name, faircard_handicap")
          .eq("id", s.golfer_id)
          .maybeSingle();
        locks.push({
          golferId: String(s.golfer_id),
          golferName: g
            ? `${g.first_name} ${g.last_name}`
            : String(s.golfer_id),
          competitionName: String(leagueMap.get(ev.league_id) ?? "League"),
          competitionType: "league",
          detail: `Week ${ev.week_number}`,
          startedAt: ev.started_at ? String(ev.started_at) : null,
          frozenIndex: Number(s.frozen_handicap_index),
          playingHandicap:
            s.playing_handicap == null ? null : Number(s.playing_handicap),
          currentFaircard:
            g?.faircard_handicap == null
              ? null
              : Number(g.faircard_handicap),
          status: String(ev.competition_phase),
        });
      }
    }
  }

  const { data: tournaments } = await supabase
    .from("tournaments")
    .select("id, name, status, started_at, finalized_at")
    .eq("clubhouse_id", clubhouse.id)
    .is("finalized_at", null);
  for (const t of tournaments ?? []) {
    const { data: snaps } = await supabase
      .from("tournament_handicap_snapshots")
      .select("golfer_id, tournament_handicap, playing_handicap, locked_at")
      .eq("tournament_id", t.id);
    for (const s of snaps ?? []) {
      const { data: g } = await supabase
        .from("golfers")
        .select("first_name, last_name, faircard_handicap")
        .eq("id", s.golfer_id)
        .maybeSingle();
      locks.push({
        golferId: String(s.golfer_id),
        golferName: g ? `${g.first_name} ${g.last_name}` : String(s.golfer_id),
        competitionName: String(t.name),
        competitionType: "tournament",
        detail: String(t.status),
        startedAt: t.started_at ? String(t.started_at) : null,
        frozenIndex: Number(s.tournament_handicap),
        playingHandicap:
          s.playing_handicap == null ? null : Number(s.playing_handicap),
        currentFaircard:
          g?.faircard_handicap == null ? null : Number(g.faircard_handicap),
        status: String(t.status),
      });
    }
  }

  return locks;
}

export async function listHandicapProcessingIssues(session: ManagerSession) {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  const supabase = requireSupabase();

  const { data: leagues } = await supabase
    .from("leagues")
    .select("id, name")
    .eq("clubhouse_id", clubhouse.id);
  const leagueIds = (leagues ?? []).map((l) => l.id);
  if (!leagueIds.length) return [];

  const { data: cards } = await supabase
    .from("league_scorecards")
    .select(
      "id, golfer_id, league_id, league_event_id, handicap_process_status, handicap_ineligibility_reason, updated_at"
    )
    .in("league_id", leagueIds)
    .in("handicap_process_status", [
      "error",
      "awaiting_ratings",
      "skipped_incomplete",
    ])
    .limit(100);

  const issues = [];
  for (const c of cards ?? []) {
    const intentional =
      c.handicap_process_status === "skipped_incomplete" ||
      String(c.handicap_ineligibility_reason ?? "")
        .toLowerCase()
        .includes("scramble");
    const { data: g } = await supabase
      .from("golfers")
      .select("first_name, last_name")
      .eq("id", c.golfer_id)
      .maybeSingle();
    issues.push({
      scorecardId: String(c.id),
      golferName: g ? `${g.first_name} ${g.last_name}` : "Unknown",
      leagueId: String(c.league_id),
      eventId: String(c.league_event_id),
      status: String(c.handicap_process_status),
      reason: String(c.handicap_ineligibility_reason || "Processing issue"),
      isError: !intentional && c.handicap_process_status === "error",
      isExpectedIneligible: intentional,
      updatedAt: String(c.updated_at),
    });
  }
  return issues;
}
