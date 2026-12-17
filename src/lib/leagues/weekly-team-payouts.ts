/**
 * Weekly team payouts by combined net score (decimal payout handicaps).
 * Separate from head-to-head match-play points.
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import {
  calculateTeamPayouts,
  type TeamPayoutEntry,
} from "@/lib/leagues/team-payouts";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export async function calculateWeeklyTeamPayouts(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  placePrizes: number[];
  divisionId?: string | null;
  scope?: "division" | "league";
  finalize?: boolean;
}): Promise<
  | {
      ok: true;
      awardedDollars: number;
      unallocatedDollars: number;
      remainingPotDollars: number;
      teams: TeamPayoutEntry[];
      lines: Array<{
        leagueTeamId: string;
        amountDollars: number;
        position: number;
      }>;
    }
  | { ok: false; message: string }
> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) return { ok: false, message: "Week not found." };
  if (!event.finalized_at && event.competition_phase !== "finalized") {
    return {
      ok: false,
      message: "Finalize the week before team payouts.",
    };
  }

  const supabase = requireSupabase();
  const { data: pot } = await supabase
    .from("league_prize_pots")
    .select("*")
    .eq("league_id", options.leagueId)
    .eq("season_year", league.season_year)
    .maybeSingle();
  if (!pot) {
    return { ok: false, message: "Confirm a season prize pot before payouts." };
  }

  const scope =
    options.scope ??
    (pot.team_payout_scope === "league" ? "league" : "division");

  let matchupQuery = supabase
    .from("league_event_matchups")
    .select("id, division_id, team_a_id, team_b_id, partnership_a_id, partnership_b_id, is_bye")
    .eq("league_event_id", options.eventId);
  if (scope === "division" && options.divisionId) {
    matchupQuery = matchupQuery.eq("division_id", options.divisionId);
  }
  const { data: matchups } = await matchupQuery;

  const { data: participants } = await supabase
    .from("league_event_matchup_participants")
    .select("matchup_id, side, actual_golfer_id, guest_golfer_id, partnership_id")
    .eq("league_event_id", options.eventId);

  const { data: snaps } = await supabase
    .from("league_event_handicap_snapshots")
    .select("golfer_id, payout_playing_handicap, playing_handicap")
    .eq("league_event_id", options.eventId);
  const hcpByGolfer = new Map<string, number>();
  for (const s of snaps ?? []) {
    if (!s.golfer_id) continue;
    const h =
      s.payout_playing_handicap != null
        ? Number(s.payout_playing_handicap)
        : s.playing_handicap != null
          ? Number(s.playing_handicap)
          : null;
    if (h != null) hcpByGolfer.set(String(s.golfer_id), h);
  }

  const { data: cards } = await supabase
    .from("league_scorecards")
    .select("golfer_id, gross_total")
    .eq("league_event_id", options.eventId);
  const grossByGolfer = new Map<string, number>();
  for (const c of cards ?? []) {
    if (c.golfer_id && c.gross_total != null) {
      grossByGolfer.set(String(c.golfer_id), Number(c.gross_total));
    }
  }

  const teamIds = new Set<string>();
  for (const m of matchups ?? []) {
    if (m.team_a_id) teamIds.add(String(m.team_a_id));
    if (m.team_b_id) teamIds.add(String(m.team_b_id));
  }
  const labelByTeam = new Map<string, string>();
  if (teamIds.size) {
    const { data: teams } = await supabase
      .from("league_teams")
      .select("id, display_name, team_number")
      .in("id", [...teamIds]);
    for (const t of teams ?? []) {
      labelByTeam.set(
        String(t.id),
        String(t.display_name ?? `Team ${t.team_number ?? ""}`).trim()
      );
    }
  }

  const partsByMatchupSide = new Map<string, string[]>();
  for (const p of participants ?? []) {
    if (!p.matchup_id || !p.side || !p.actual_golfer_id) continue;
    const key = `${p.matchup_id}:${p.side}`;
    const list = partsByMatchupSide.get(key) ?? [];
    list.push(String(p.actual_golfer_id));
    partsByMatchupSide.set(key, list);
  }

  const teamAgg = new Map<
    string,
    { gross: number; hcp: number; golfers: number; label: string }
  >();

  for (const m of matchups ?? []) {
    if (m.is_bye) continue;
    const sides: Array<{ teamId: string | null; side: "a" | "b" }> = [
      { teamId: m.team_a_id ? String(m.team_a_id) : null, side: "a" },
      { teamId: m.team_b_id ? String(m.team_b_id) : null, side: "b" },
    ];
    for (const { teamId, side } of sides) {
      if (!teamId) continue;
      const golferIds =
        partsByMatchupSide.get(`${m.id}:${side}`) ?? [];
      let gross = 0;
      let hcp = 0;
      let counted = 0;
      for (const gid of golferIds) {
        const g = grossByGolfer.get(gid);
        const h = hcpByGolfer.get(gid);
        if (g == null || h == null) continue;
        gross += g;
        hcp += h;
        counted += 1;
      }
      if (counted < 2) continue; // require both scores for two-person team
      const prev = teamAgg.get(teamId) ?? {
        gross: 0,
        hcp: 0,
        golfers: 0,
        label: labelByTeam.get(teamId) ?? teamId.slice(0, 8),
      };
      // One matchup per team per week expected; take this week's scores.
      teamAgg.set(teamId, {
        gross,
        hcp,
        golfers: counted,
        label: prev.label,
      });
    }
  }

  const teams: TeamPayoutEntry[] = [...teamAgg.entries()].map(
    ([leagueTeamId, v]) => ({
      leagueTeamId,
      label: v.label,
      combinedGross: v.gross,
      combinedHandicap: v.hcp,
      combinedNet: v.gross - v.hcp,
    })
  );

  if (teams.length === 0) {
    return {
      ok: false,
      message:
        "No complete two-person team scorecards found for team payouts this week.",
    };
  }

  const weeklyBudget = Math.floor(Number(pot.team_allocation_cents ?? 0) / 100);
  const remaining = Math.floor(
    (Number(pot.total_pot_cents) - Number(pot.awarded_cents)) / 100
  );
  // When team allocation is zero, fall back to weekly budget share for preview.
  const spendBudget =
    weeklyBudget > 0
      ? weeklyBudget
      : Math.floor(Number(pot.weekly_budget_cents ?? 0) / 100);

  const calc = calculateTeamPayouts({
    teams,
    placePrizes: options.placePrizes,
    weeklyBudgetDollars: spendBudget,
    remainingPotDollars: remaining,
  });

  if (options.finalize) {
    const { count: existingCount } = await supabase
      .from("league_payout_records")
      .select("id", { count: "exact", head: true })
      .eq("league_event_id", options.eventId)
      .eq("prize_pot_id", pot.id)
      .not("league_team_id", "is", null);
    const alreadyFinalized = (existingCount ?? 0) > 0;

    for (const line of calc.lines) {
      const team = teams.find((t) => t.leagueTeamId === line.leagueTeamId);
      const payoutKey = `team-payout:${options.eventId}:${line.leagueTeamId}`;
      const matchup = (matchups ?? []).find(
        (m) =>
          String(m.team_a_id) === line.leagueTeamId ||
          String(m.team_b_id) === line.leagueTeamId
      );
      const { error } = await supabase.from("league_payout_records").upsert(
        {
          league_id: options.leagueId,
          league_event_id: options.eventId,
          prize_pot_id: pot.id,
          league_team_id: line.leagueTeamId,
          division_id: matchup?.division_id
            ? String(matchup.division_id)
            : options.divisionId ?? null,
          amount_cents: line.amountDollars * 100,
          status: "calculated",
          payout_key: payoutKey,
          notes: JSON.stringify({
            position: line.position,
            combinedGross: team?.combinedGross ?? null,
            combinedHandicap: team?.combinedHandicap ?? null,
            combinedNet: team?.combinedNet ?? null,
          }),
        },
        { onConflict: "payout_key", ignoreDuplicates: true }
      );
      if (error) {
        console.error("team payout upsert:", error);
        return { ok: false, message: "Could not record team payouts." };
      }
    }

    if (!alreadyFinalized && calc.awardedDollars > 0) {
      const awardCents = calc.awardedDollars * 100;
      const retainCents = calc.unallocatedDollars * 100;
      const { data: updated, error: potErr } = await supabase
        .from("league_prize_pots")
        .update({
          awarded_cents: Number(pot.awarded_cents) + awardCents,
          retained_cents: Number(pot.retained_cents ?? 0) + retainCents,
          updated_at: new Date().toISOString(),
        })
        .eq("id", pot.id)
        .eq("awarded_cents", pot.awarded_cents)
        .select("id")
        .maybeSingle();
      if (potErr || !updated) {
        return {
          ok: false,
          message:
            "Prize pot was updated concurrently. Reload and retry team payout finalization.",
        };
      }
    }
  }

  return {
    ok: true,
    awardedDollars: calc.awardedDollars,
    unallocatedDollars: calc.unallocatedDollars,
    remainingPotDollars:
      Math.floor(Number(pot.total_pot_cents) / 100) -
      Math.floor(Number(pot.awarded_cents) / 100) -
      (options.finalize ? calc.awardedDollars : 0),
    teams,
    lines: calc.lines,
  };
}
