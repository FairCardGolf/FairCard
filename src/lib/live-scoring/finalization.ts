import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getTournamentForManager } from "@/lib/tournaments/store";
import { getFinalizationPreview } from "@/lib/tournaments/lifecycle";
import { getLeagueForManager } from "@/lib/leagues/store";

export type FinalizationReadiness = {
  ready: boolean;
  finalized: boolean;
  manageHref: string;
  blockers: string[];
  warnings: string[];
  completeScorecards: number;
  totalExpected: number;
  awaitingReview: number;
};

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export async function getTournamentFinalizationReadiness(
  session: ManagerSession,
  tournamentId: string
): Promise<FinalizationReadiness> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");

  const preview = await getFinalizationPreview(session, tournamentId).catch(
    () => null
  );
  const blockers = [...(preview?.blockers ?? [])];
  const warnings: string[] = [];

  const supabase = requireSupabase();
  const { data: cards } = await supabase
    .from("tournament_scorecards")
    .select("id, status, holes_completed")
    .eq("tournament_id", tournamentId);

  const awaitingReview = (cards ?? []).filter((c) =>
    ["submitted", "needs_review", "returned"].includes(String(c.status))
  ).length;
  const completeScorecards = (cards ?? []).filter((c) =>
    ["approved", "locked", "reviewed"].includes(String(c.status))
  ).length;

  if (awaitingReview > 0) {
    blockers.push(
      `${awaitingReview} scorecard(s) still need review or correction.`
    );
  }

  return {
    ready:
      Boolean(preview?.canFinalize) &&
      awaitingReview === 0 &&
      blockers.length === 0,
    finalized: Boolean(tournament.finalized_at),
    manageHref: `/dashboard/tournaments/${tournamentId}`,
    blockers,
    warnings,
    completeScorecards,
    totalExpected: cards?.length ?? 0,
    awaitingReview,
  };
}

export async function getLeagueEventFinalizationReadiness(
  session: ManagerSession,
  leagueId: string,
  eventId: string
): Promise<FinalizationReadiness> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === eventId);
  if (!event) throw new Error("League night not found.");

  const blockers: string[] = [];
  const warnings: string[] = [];
  const supabase = requireSupabase();

  const { data: pairings } = await supabase
    .from("league_pairings")
    .select("id")
    .eq("league_event_id", eventId)
    .eq("status", "published");

  const { data: cards } = await supabase
    .from("league_scorecards")
    .select("id, status, holes_completed")
    .eq("league_event_id", eventId);

  const awaitingReview = (cards ?? []).filter((c) =>
    ["submitted", "needs_review", "returned"].includes(String(c.status))
  ).length;
  const completeScorecards = (cards ?? []).filter((c) =>
    ["approved", "locked", "reviewed"].includes(String(c.status))
  ).length;

  if ((pairings?.length ?? 0) === 0) {
    blockers.push("Publish pairings for this league night before finalizing.");
  }
  if ((cards?.length ?? 0) === 0) {
    blockers.push("No scorecards have been submitted for this league night.");
  }
  if (awaitingReview > 0) {
    blockers.push(
      `${awaitingReview} scorecard(s) still need review or correction.`
    );
  }

  if (league.scoring_basis === "net") {
    const { leagueWeekRatingsReady } = await import(
      "@/lib/handicaps/league-lifecycle"
    );
    const ratingsReady = await leagueWeekRatingsReady({
      session,
      league,
      event,
      started: Boolean(event.started_at),
    });
    if (!ratingsReady) {
      blockers.push(
        event.holes === 9
          ? "The locked nine-hole course rating and slope are required before net league results can be finalized."
          : "Course rating and slope are required before net league results can be finalized."
      );
    }
  }

  warnings.push(
    "League night finalization will use the shared Results workflow when that page ships. Use league management to complete pairings and scoring today."
  );

  const finalized = Boolean(event.finalized_at);
  return {
    ready: !finalized && blockers.length === 0,
    finalized,
    manageHref: `/dashboard/leagues/${leagueId}`,
    blockers,
    warnings,
    completeScorecards,
    totalExpected: cards?.length ?? 0,
    awaitingReview,
  };
}
