import { sql } from "@/lib/db";
import { isolationStatus } from "@/lib/isolation";

export async function loadPreviewBundle() {
  const isolation = isolationStatus();
  const [meta, clubhouses, golfers, pending, partnerships, guests, leagues, weeks, matchups, tournaments, rounds, history, issues, audit] =
    await Promise.all([
      sql<{ key: string; value: string }>("select key, value from preview_meta order by key"),
      sql<{ id: string; name: string; join_code: string }>(
        "select id, name, join_code from clubhouses order by name"
      ),
      sql<{
        id: string;
        clubhouse_id: string;
        first_name: string;
        last_name: string;
        faircard_handicap: number | null;
        handicap_status: string;
        rounds_played: number;
        pending_approval: boolean;
      }>(
        "select id, clubhouse_id, first_name, last_name, faircard_handicap, handicap_status, rounds_played, pending_approval from golfers order by last_name, first_name"
      ),
      sql<{ n: number }>(
        "select count(*)::int as n from golfers where pending_approval = true and clubhouse_id = 'ch_twin_oaks'"
      ),
      sql<{ id: string; name: string; golfer_a_id: string; golfer_b_id: string }>(
        "select id, name, golfer_a_id, golfer_b_id from partnerships where clubhouse_id = 'ch_twin_oaks' order by name"
      ),
      sql<{ id: string; clubhouse_id: string; first_name: string; last_name: string; handicap: number | null }>(
        "select id, clubhouse_id, first_name, last_name, handicap from guests order by last_name"
      ),
      sql<{ id: string; name: string; season_label: string; weeks: number }>(
        "select id, name, season_label, weeks from leagues order by name"
      ),
      sql<{
        id: string;
        week_number: number;
        event_date: string;
        phase: string;
        frozen_handicaps: boolean;
        notes: string;
      }>(
        "select id, week_number, event_date::text, phase, frozen_handicaps, notes from league_weeks where league_id = 'lg_mens_twin' order by week_number"
      ),
      sql<{
        id: string;
        week_id: string;
        tee_time: string;
        side_a: string;
        side_b: string;
        has_registered_sub: boolean;
        has_guest_sub: boolean;
      }>(
        "select id, week_id, tee_time, side_a, side_b, has_registered_sub, has_guest_sub from matchups order by tee_time"
      ),
      sql<{ id: string; name: string; status: string; rounds: number; notes: string }>(
        "select id, name, status, rounds, notes from tournaments order by name"
      ),
      sql<{
        id: string;
        tournament_id: string;
        round_number: number;
        round_date: string;
        start_time: string;
        tee_name: string;
        holes: number;
        course_rating: number | null;
        slope_rating: number | null;
        tee_par: number | null;
        example_playing_hcp: number | null;
      }>(
        `select id, tournament_id, round_number, round_date::text, start_time, tee_name, holes,
                course_rating, slope_rating, tee_par, example_playing_hcp
         from tournament_rounds order by tournament_id, round_number`
      ),
      sql<{
        golfer_id: string;
        changed_on: string;
        source: string;
        previous_handicap: number | null;
        new_handicap: number | null;
        reason: string;
      }>(
        `select golfer_id, changed_on::text, source, previous_handicap, new_handicap, reason
         from handicap_history order by changed_on desc, id desc limit 40`
      ),
      sql<{ id: string; kind: string; summary: string; detail: string }>(
        "select id, kind, summary, detail from processing_issues order by id"
      ),
      sql<{ id: number; created_at: string; action: string; detail: string }>(
        "select id, created_at::text, action, detail from preview_audit order by id desc limit 20"
      ),
    ]);

  const twinGolfers = golfers.filter((g) => g.clubhouse_id === "ch_twin_oaks");
  const cedarGolfers = golfers.filter((g) => g.clubhouse_id === "ch_cedar_ridge");

  return {
    isolation,
    meta,
    clubhouses,
    counts: {
      twinGolfers: twinGolfers.length,
      cedarGolfers: cedarGolfers.length,
      pendingApprovals: pending[0]?.n ?? 0,
      partnerships: partnerships.length,
      guests: guests.length,
      leagueWeeks: weeks.length,
      finalizedWeeks: weeks.filter((w) => w.phase === "finalized").length,
      upcomingWeeks: weeks.filter((w) => w.phase === "upcoming").length,
      activeFrozenWeeks: weeks.filter((w) => w.frozen_handicaps).length,
      tournaments: tournaments.length,
      issues: issues.length,
    },
    golfers: twinGolfers,
    cedarGolfers,
    partnerships,
    guests,
    leagues,
    weeks,
    matchups,
    tournaments,
    rounds,
    history,
    issues,
    audit,
  };
}

export type PreviewBundle = Awaited<ReturnType<typeof loadPreviewBundle>>;
