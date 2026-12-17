/**
 * Calculate and persist combined-team match points from finalized week scores.
 * Idempotent via result_key. Uses frozen handicaps + frozen points settings.
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import {
  scoreCombinedTeamMatchPlay,
  type ExtraHolePointsRule,
  type HoleStrokeIndex,
} from "@/lib/leagues/points-engine";
import {
  loadFrozenPointsSettings,
  getLeaguePointsSettings,
} from "@/lib/leagues/points-settings";
import { getPrimaryCourseLayout } from "@/lib/settings/store";
import { selectLayoutHoles } from "@/lib/tournaments/clubhouse-course";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export async function calculateAndStoreMatchPointsForWeek(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
}): Promise<{ written: number; skipped: number }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) throw new Error("League week not found.");

  let frozen = await loadFrozenPointsSettings(options.eventId);
  if (!frozen) {
    const settings = await getLeaguePointsSettings(
      options.session,
      options.leagueId,
      null
    );
    frozen = {
      format: settings.format,
      extra_hole_points_rule: settings.extra_hole_points_rule,
      overall_match_point_enabled: settings.overall_match_point_enabled,
      flight_eligibility: {
        include_unenrolled_registered_subs:
          settings.include_unenrolled_registered_subs,
        include_guest_subs: settings.include_guest_subs,
      },
      frozen_at: new Date().toISOString(),
    };
  }

  if (frozen.format === "custom") {
    return { written: 0, skipped: 0 };
  }

  const rule: ExtraHolePointsRule =
    frozen.extra_hole_points_rule === "extra_hole_points"
      ? "extra_hole_points"
      : "strokes_only";

  const layout = await getPrimaryCourseLayout(options.session);
  const side = event.course_side ?? league.course_side ?? "front_nine";
  const layoutHoles = layout?.holes?.length
    ? selectLayoutHoles(layout.holes, side)
    : [];
  if (layoutHoles.length === 0) {
    return { written: 0, skipped: 0 };
  }

  // Remap SI to 1..N for the played side. Scorecards store course hole numbers
  // (1–18); the points engine uses sequential 1..N for the played nine.
  const byDifficulty = [...layoutHoles].sort(
    (a, b) => a.stroke_index - b.stroke_index
  );
  const siMap = new Map<number, number>();
  byDifficulty.forEach((h, i) => siMap.set(h.hole_number, i + 1));
  const scoringHoles: Array<HoleStrokeIndex & { courseHole: number }> =
    layoutHoles.map((h, idx) => ({
      holeNumber: idx + 1,
      courseHole: h.hole_number,
      strokeIndex: siMap.get(h.hole_number) ?? idx + 1,
      par: Number(h.par),
    }));
  const holes: HoleStrokeIndex[] = scoringHoles.map(
    ({ holeNumber, strokeIndex, par }) => ({ holeNumber, strokeIndex, par })
  );

  const supabase = requireSupabase();
  const { data: matchups } = await supabase
    .from("league_event_matchups")
    .select(
      "id, partnership_a_id, partnership_b_id, team_a_id, team_b_id, division_id, is_bye"
    )
    .eq("league_event_id", options.eventId);

  const { data: snapshots } = await supabase
    .from("league_event_handicap_snapshots")
    .select("golfer_id, guest_golfer_id, playing_handicap, partnership_id")
    .eq("league_event_id", options.eventId);

  const phByGolfer = new Map<string, number>();
  for (const s of snapshots ?? []) {
    if (s.golfer_id && s.playing_handicap != null) {
      phByGolfer.set(String(s.golfer_id), Number(s.playing_handicap));
    }
  }

  const { data: participants } = await supabase
    .from("league_event_matchup_participants")
    .select(
      "matchup_id, side, actual_golfer_id, original_golfer_id, partnership_id, is_substitute"
    )
    .eq("league_event_id", options.eventId);

  const { data: scorecards } = await supabase
    .from("league_scorecards")
    .select("id, golfer_id, status")
    .eq("league_event_id", options.eventId);

  const cardIds = (scorecards ?? [])
    .filter((c) =>
      ["approved", "locked", "reviewed", "submitted"].includes(String(c.status))
    )
    .map((c) => String(c.id));
  const golferByCard = new Map(
    (scorecards ?? []).map((c) => [String(c.id), String(c.golfer_id)])
  );

  // Keyed by course hole_number (1–18)
  const holeScores = new Map<string, Map<number, number>>();
  if (cardIds.length) {
    const { data: holesRows } = await supabase
      .from("league_hole_scores")
      .select("scorecard_id, hole_number, gross")
      .in("scorecard_id", cardIds);
    for (const row of holesRows ?? []) {
      const gid = golferByCard.get(String(row.scorecard_id));
      if (!gid || row.gross == null) continue;
      if (!holeScores.has(gid)) holeScores.set(gid, new Map());
      holeScores
        .get(gid)!
        .set(Number(row.hole_number), Number(row.gross));
    }
  }

  let written = 0;
  let skipped = 0;

  for (const m of matchups ?? []) {
    if (m.is_bye || !m.partnership_a_id || !m.partnership_b_id) {
      skipped += 1;
      continue;
    }
    const parts = (participants ?? []).filter(
      (p) => String(p.matchup_id) === String(m.id)
    );
    const sideA = parts.filter((p) => p.side === "a");
    const sideB = parts.filter((p) => p.side === "b");
    if (sideA.length < 2 || sideB.length < 2) {
      skipped += 1;
      continue;
    }

    const aIds = sideA
      .map((p) => String(p.actual_golfer_id || p.original_golfer_id || ""))
      .filter(Boolean);
    const bIds = sideB
      .map((p) => String(p.actual_golfer_id || p.original_golfer_id || ""))
      .filter(Boolean);
    if (aIds.length < 2 || bIds.length < 2) {
      skipped += 1;
      continue;
    }

    const phA: [number, number] = [
      phByGolfer.get(aIds[0]) ?? 0,
      phByGolfer.get(aIds[1]) ?? 0,
    ];
    const phB: [number, number] = [
      phByGolfer.get(bIds[0]) ?? 0,
      phByGolfer.get(bIds[1]) ?? 0,
    ];

    const teamAGross: Record<number, { golfer1: number; golfer2: number }> = {};
    const teamBGross: Record<number, { golfer1: number; golfer2: number }> = {};
    let complete = true;
    for (const h of scoringHoles) {
      const a1 = holeScores.get(aIds[0])?.get(h.courseHole);
      const a2 = holeScores.get(aIds[1])?.get(h.courseHole);
      const b1 = holeScores.get(bIds[0])?.get(h.courseHole);
      const b2 = holeScores.get(bIds[1])?.get(h.courseHole);
      if (a1 == null || a2 == null || b1 == null || b2 == null) {
        complete = false;
        break;
      }
      teamAGross[h.holeNumber] = { golfer1: a1, golfer2: a2 };
      teamBGross[h.holeNumber] = { golfer1: b1, golfer2: b2 };
    }
    if (!complete) {
      skipped += 1;
      continue;
    }

    const scored = scoreCombinedTeamMatchPlay({
      teamAPlayingHandicaps: phA,
      teamBPlayingHandicaps: phB,
      holes,
      teamAGross,
      teamBGross,
      extraHolePointsRule: rule,
    });
    const result =
      frozen.overall_match_point_enabled === false
        ? {
            ...scored,
            overallPointsA: 0,
            overallPointsB: 0,
            totalPointsA: scored.holePointsA,
            totalPointsB: scored.holePointsB,
          }
        : scored;

    const resultKey = `match_points:${options.eventId}:${m.id}`;
    const { error } = await supabase.from("league_match_point_results").upsert(
      {
        league_id: options.leagueId,
        division_id: m.division_id,
        league_event_id: options.eventId,
        matchup_id: m.id,
        team_a_id: m.team_a_id,
        team_b_id: m.team_b_id,
        partnership_a_id: m.partnership_a_id,
        partnership_b_id: m.partnership_b_id,
        points_a: result.totalPointsA,
        points_b: result.totalPointsB,
        calculation: result,
        finalized_at: new Date().toISOString(),
        result_key: resultKey,
      },
      { onConflict: "result_key" }
    );
    if (error) {
      console.error("match points upsert:", error);
      throw new Error("Could not store match points.");
    }
    written += 1;
  }

  return { written, skipped };
}
