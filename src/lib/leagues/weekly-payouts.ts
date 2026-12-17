/**
 * Combined parent-league individual weekly payouts.
 * Requires all divisions' weeks finalized before combined payout finalization.
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { listLeagueDivisions } from "@/lib/leagues/divisions";
import {
  assignHandicapFlights,
  calculateFlightPayouts,
} from "@/lib/leagues/payouts-engine";
import {
  selectEligibleFlightGolfers,
  type WeekParticipantForFlights,
} from "@/lib/leagues/flight-eligibility";
import {
  eligibilityFromSnapshot,
  loadFrozenPointsSettings,
} from "@/lib/leagues/points-settings";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export async function assertAllDivisionsFinalizedForWeek(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) return { ok: false, message: "Week not found." };

  if (!league.divisions_enabled) {
    if (!event.finalized_at && event.competition_phase !== "finalized") {
      return { ok: false, message: "Finalize the week before combined payouts." };
    }
    return { ok: true };
  }

  const divisions = await listLeagueDivisions(options.session, options.leagueId);
  if (divisions.length === 0) return { ok: true };

  // Parent league uses one event row per week; division readiness = event finalized
  // AND each active division has matchups (or is empty). Unfinished event blocks.
  if (!event.finalized_at && event.competition_phase !== "finalized") {
    return {
      ok: false,
      message:
        "Finalize every division’s weekly competition before combined individual payouts.",
    };
  }
  return { ok: true };
}

export async function calculateWeeklyIndividualPayouts(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  flightCount: number;
  placePrizes: number[];
  finalize?: boolean;
}): Promise<{
  ok: true;
  awardedDollars: number;
  unallocatedDollars: number;
  remainingPotDollars: number;
  flightCount: number;
  lines: Array<{ golferId: string; amountDollars: number; flightIndex: number }>;
} | { ok: false; message: string }> {
  const ready = await assertAllDivisionsFinalizedForWeek(options);
  if (!ready.ok) return ready;

  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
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

  const snapshot = await loadFrozenPointsSettings(options.eventId);
  const eligibility = eligibilityFromSnapshot(snapshot);

  const { data: memberships } = await supabase
    .from("league_memberships")
    .select("golfer_id")
    .eq("league_id", options.leagueId)
    .eq("status", "active");
  const enrolled = new Set(
    (memberships ?? [])
      .map((m) => (m.golfer_id ? String(m.golfer_id) : ""))
      .filter(Boolean)
  );

  const { data: participants } = await supabase
    .from("league_event_matchup_participants")
    .select(
      "actual_golfer_id, guest_golfer_id, is_substitute, replaced_golfer_id, matchup_id, handicap_snapshot"
    )
    .eq("league_event_id", options.eventId);

  const { data: matchups } = await supabase
    .from("league_event_matchups")
    .select("id, division_id")
    .eq("league_event_id", options.eventId);
  const divByMatchup = new Map(
    (matchups ?? []).map((m) => [String(m.id), m.division_id ? String(m.division_id) : null])
  );

  const { data: snaps } = await supabase
    .from("league_event_handicap_snapshots")
    .select(
      "golfer_id, frozen_handicap_index, playing_handicap, payout_playing_handicap"
    )
    .eq("league_event_id", options.eventId);
  const frozenByGolfer = new Map<string, number>();
  const payoutHcpByGolfer = new Map<string, number>();
  for (const s of snaps ?? []) {
    if (!s.golfer_id) continue;
    const id = String(s.golfer_id);
    const payoutHcp =
      s.payout_playing_handicap != null
        ? Number(s.payout_playing_handicap)
        : s.playing_handicap != null
          ? Number(s.playing_handicap)
          : null;
    if (payoutHcp != null) payoutHcpByGolfer.set(id, payoutHcp);
    const v =
      payoutHcp ??
      (s.frozen_handicap_index != null
        ? Number(s.frozen_handicap_index)
        : null);
    if (v != null) frozenByGolfer.set(id, v);
  }

  const weekParts: WeekParticipantForFlights[] = (participants ?? []).map(
    (p) => ({
      actualGolferId: p.actual_golfer_id ? String(p.actual_golfer_id) : null,
      guestGolferId: p.guest_golfer_id ? String(p.guest_golfer_id) : null,
      isSubstitute: p.is_substitute === true,
      replacedGolferId: p.replaced_golfer_id
        ? String(p.replaced_golfer_id)
        : null,
      divisionId: divByMatchup.get(String(p.matchup_id)) ?? null,
      frozenHandicap: p.actual_golfer_id
        ? frozenByGolfer.get(String(p.actual_golfer_id)) ??
          (p.handicap_snapshot != null ? Number(p.handicap_snapshot) : null)
        : null,
    })
  );

  const eligible = selectEligibleFlightGolfers({
    participants: weekParts,
    enrolledGolferIds: enrolled,
    settings: eligibility,
  });

  const flights = assignHandicapFlights(
    eligible.map((e) => ({
      id: e.golferId,
      frozenHandicap: e.frozenHandicap,
    })),
    Math.max(1, options.flightCount)
  );

  // Simple scoring proxy for preview/finalize without full individual stroke engine:
  // order by frozen handicap ascending within flight as placeholder only when
  // net scores unavailable — prefer actual scorecard nets when present.
  const { data: cards } = await supabase
    .from("league_scorecards")
    .select("golfer_id, gross_total, net_total")
    .eq("league_event_id", options.eventId);
  const netByGolfer = new Map<string, number>();
  for (const c of cards ?? []) {
    if (!c.golfer_id) continue;
    const id = String(c.golfer_id);
    // Prefer decimal payout net = gross − unrounded payout playing handicap.
    // Do not use prematurely rounded scorecard net_total when decimal HCP exists.
    const gross =
      c.gross_total != null && Number.isFinite(Number(c.gross_total))
        ? Number(c.gross_total)
        : null;
    const payoutHcp = payoutHcpByGolfer.get(id);
    if (gross != null && payoutHcp != null) {
      netByGolfer.set(id, gross - payoutHcp);
      continue;
    }
    const net =
      c.net_total != null
        ? Number(c.net_total)
        : gross;
    if (net != null) netByGolfer.set(id, net);
  }

  const flightResults = flights.map((f) => {
    const ranked = [...f.golferIds].sort((a, b) => {
      const na = netByGolfer.get(a);
      const nb = netByGolfer.get(b);
      if (na != null && nb != null && na !== nb) return na - nb;
      if (na != null && nb == null) return -1;
      if (na == null && nb != null) return 1;
      return a.localeCompare(b);
    });
    // Collapse exact net ties into groups
    const groups: string[][] = [];
    for (const id of ranked) {
      const net = netByGolfer.get(id);
      const last = groups[groups.length - 1];
      if (
        last &&
        net != null &&
        netByGolfer.get(last[0]) != null &&
        netByGolfer.get(last[0]) === net
      ) {
        last.push(id);
      } else {
        groups.push([id]);
      }
    }
    return { flightIndex: f.flightIndex, orderedGroups: groups };
  });

  const calc = calculateFlightPayouts({
    seasonPotDollars: Number(pot.total_pot_cents) / 100,
    alreadyAwardedDollars: Number(pot.awarded_cents) / 100,
    weeklyBudgetDollars: Number(pot.weekly_budget_cents) / 100,
    flights,
    placePrizes: options.placePrizes,
    flightResults,
  });

  // Freeze flight assignments once
  await supabase.from("league_week_flights").upsert(
    {
      league_id: options.leagueId,
      league_event_id: options.eventId,
      flight_count: options.flightCount,
      frozen: Boolean(options.finalize),
      assignments: flights,
    },
    { onConflict: "league_event_id" }
  );

  if (options.finalize) {
    // Idempotent: if this week already has calculated payouts for these keys,
    // do not increment the prize pot again.
    const { count: existingCount } = await supabase
      .from("league_payout_records")
      .select("id", { count: "exact", head: true })
      .eq("league_event_id", options.eventId)
      .eq("prize_pot_id", pot.id);
    const alreadyFinalized = (existingCount ?? 0) > 0;

    for (const line of calc.lines) {
      const payoutKey = `payout:${options.eventId}:${line.flightIndex}:${line.golferId}`;
      const { error } = await supabase.from("league_payout_records").upsert(
        {
          league_id: options.leagueId,
          league_event_id: options.eventId,
          prize_pot_id: pot.id,
          golfer_id: line.golferId,
          flight_index: line.flightIndex,
          amount_cents: line.amountDollars * 100,
          status: "calculated",
          payout_key: payoutKey,
        },
        { onConflict: "payout_key", ignoreDuplicates: true }
      );
      if (error) {
        console.error("payout upsert:", error);
        return { ok: false, message: "Could not record payouts." };
      }
    }

    if (!alreadyFinalized) {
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
        .eq("awarded_cents", pot.awarded_cents) // optimistic concurrency
        .select("id")
        .maybeSingle();
      if (potErr || !updated) {
        return {
          ok: false,
          message:
            "Prize pot was updated concurrently. Reload and retry payout finalization.",
        };
      }
    } else {
      return {
        ok: true,
        awardedDollars: 0,
        unallocatedDollars: calc.unallocatedDollars,
        remainingPotDollars:
          Number(pot.total_pot_cents) / 100 - Number(pot.awarded_cents) / 100,
        flightCount: options.flightCount,
        lines: calc.lines,
      };
    }
  }

  return {
    ok: true,
    awardedDollars: calc.awardedDollars,
    unallocatedDollars: calc.unallocatedDollars,
    remainingPotDollars: calc.remainingPotDollars,
    flightCount: options.flightCount,
    lines: calc.lines,
  };
}
