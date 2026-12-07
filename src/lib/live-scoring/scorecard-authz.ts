import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { requireScoreEditPermission } from "@/lib/auth/require-manager";
import { getTournamentForManager } from "@/lib/tournaments/store";
import { getLeagueForManager } from "@/lib/leagues/store";
import type { LiveEventKind } from "@/lib/live-scoring/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type AuthorizedScorecardContext = {
  clubhouseId: string;
  role: string;
  competitionType: LiveEventKind;
  competitionId: string;
  roundOrEventId: string;
  scorecard: Record<string, unknown>;
  finalized: boolean;
};

/**
 * Verify every relationship before score entry/correction/review.
 * Rejects mismatched clubhouse, competition, round, scorecard, or group membership.
 */
export async function assertAuthorizedScorecardMutation(
  session: ManagerSession,
  input: {
    competitionType: LiveEventKind;
    competitionId: string;
    roundOrEventId: string;
    scorecardId: string;
    requireExistingScorecard?: boolean;
  }
): Promise<AuthorizedScorecardContext> {
  const { clubhouseId, role } = await requireScoreEditPermission(session);
  const supabase = requireSupabase();

  if (input.competitionType === "tournament") {
    const tournament = await getTournamentForManager(
      session,
      input.competitionId
    );
    if (!tournament) {
      throw new Error("Tournament not found or not authorized for this clubhouse.");
    }
    if (String(tournament.clubhouse_id ?? "") !== clubhouseId) {
      throw new Error("Tournament does not belong to your clubhouse.");
    }

    const { data: round } = await supabase
      .from("tournament_rounds")
      .select("id, tournament_id")
      .eq("id", input.roundOrEventId)
      .eq("tournament_id", input.competitionId)
      .maybeSingle();
    if (!round) {
      throw new Error("Round does not belong to this tournament.");
    }

    const { data: card } = await supabase
      .from("tournament_scorecards")
      .select("*")
      .eq("id", input.scorecardId)
      .eq("tournament_id", input.competitionId)
      .eq("tournament_round_id", input.roundOrEventId)
      .maybeSingle();

    if (!card) {
      throw new Error(
        "Scorecard not found for this tournament round, or access is denied."
      );
    }

    // Subject must be registered for this tournament.
    if (card.golfer_id) {
      const { data: reg } = await supabase
        .from("tournament_registrations")
        .select("id, status")
        .eq("tournament_id", input.competitionId)
        .eq("golfer_id", card.golfer_id)
        .maybeSingle();
      if (!reg || String(reg.status) === "withdrawn") {
        throw new Error("Golfer is not registered for this tournament.");
      }
    }
    if (card.team_id) {
      const { data: team } = await supabase
        .from("tournament_teams")
        .select("id, tournament_id")
        .eq("id", card.team_id)
        .eq("tournament_id", input.competitionId)
        .maybeSingle();
      if (!team) {
        throw new Error("Team is not part of this tournament.");
      }
    }

    // If assigned to a pairing, verify membership for that round.
    if (card.pairing_id) {
      const { data: pairing } = await supabase
        .from("tournament_pairings")
        .select("id, tournament_round_id")
        .eq("id", card.pairing_id)
        .eq("tournament_round_id", input.roundOrEventId)
        .maybeSingle();
      if (!pairing) {
        throw new Error("Playing group does not belong to this round.");
      }
      if (card.golfer_id) {
        const { data: member } = await supabase
          .from("tournament_pairing_players")
          .select("id")
          .eq("pairing_id", card.pairing_id)
          .eq("golfer_id", card.golfer_id)
          .maybeSingle();
        if (!member) {
          throw new Error(
            "Golfer is not assigned to this playing group for the round."
          );
        }
      }
    }

    return {
      clubhouseId,
      role,
      competitionType: "tournament",
      competitionId: input.competitionId,
      roundOrEventId: input.roundOrEventId,
      scorecard: card as Record<string, unknown>,
      finalized: Boolean(tournament.finalized_at) || String(card.status) === "locked",
    };
  }

  const league = await getLeagueForManager(session, input.competitionId);
  if (!league) {
    throw new Error("League not found or not authorized for this clubhouse.");
  }
  if (String(league.clubhouse_id ?? "") !== clubhouseId) {
    throw new Error("League does not belong to your clubhouse.");
  }

  const event = league.events?.find((e) => e.id === input.roundOrEventId);
  if (!event) {
    throw new Error("League night does not belong to this league.");
  }

  const { data: card } = await supabase
    .from("league_scorecards")
    .select("*")
    .eq("id", input.scorecardId)
    .eq("league_id", input.competitionId)
    .eq("league_event_id", input.roundOrEventId)
    .maybeSingle();

  if (!card) {
    throw new Error(
      "Scorecard not found for this league night, or access is denied."
    );
  }

  if (card.golfer_id) {
    const { data: membership } = await supabase
      .from("league_memberships")
      .select("id")
      .eq("league_id", input.competitionId)
      .eq("player_id", card.golfer_id)
      .maybeSingle();
    if (!membership) {
      throw new Error("Golfer is not a member of this league.");
    }
  }

  if (card.pairing_id) {
    const { data: pairing } = await supabase
      .from("league_pairings")
      .select("id, league_event_id")
      .eq("id", card.pairing_id)
      .eq("league_event_id", input.roundOrEventId)
      .maybeSingle();
    if (!pairing) {
      throw new Error("Playing group does not belong to this league night.");
    }
    if (card.golfer_id) {
      const { data: member } = await supabase
        .from("league_pairing_players")
        .select("id")
        .eq("pairing_id", card.pairing_id)
        .eq("player_id", card.golfer_id)
        .maybeSingle();
      if (!member) {
        throw new Error(
          "Golfer is not assigned to this playing group for the league night."
        );
      }
    }
  }

  return {
    clubhouseId,
    role,
    competitionType: "league",
    competitionId: input.competitionId,
    roundOrEventId: input.roundOrEventId,
    scorecard: card as Record<string, unknown>,
    finalized: String(card.status) === "locked",
  };
}
