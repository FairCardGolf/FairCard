/**
 * Season prize pot confirmation and weekly budget (whole dollars only).
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export type LeaguePrizePot = {
  id: string;
  league_id: string;
  season_year: number;
  total_pot_dollars: number;
  team_allocation_dollars: number;
  individual_allocation_dollars: number;
  weekly_budget_dollars: number;
  awarded_dollars: number;
  remaining_dollars: number;
  retained_dollars: number;
  payout_week_count: number | null;
  individual_flight_count: number | null;
  individual_place_prizes: number[];
  team_place_prizes: number[];
  team_payout_scope: "division" | "league";
  confirmed_at: string | null;
  notes: string;
};

function parsePlacePrizes(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => Math.floor(Number(v)))
    .filter((n) => Number.isFinite(n) && n >= 0);
}

function mapPot(row: Record<string, unknown>): LeaguePrizePot {
  const total = Math.floor(Number(row.total_pot_cents ?? 0) / 100);
  const awarded = Math.floor(Number(row.awarded_cents ?? 0) / 100);
  return {
    id: String(row.id),
    league_id: String(row.league_id),
    season_year: Number(row.season_year),
    total_pot_dollars: total,
    team_allocation_dollars: Math.floor(
      Number(row.team_allocation_cents ?? 0) / 100
    ),
    individual_allocation_dollars: Math.floor(
      Number(row.individual_allocation_cents ?? 0) / 100
    ),
    weekly_budget_dollars: Math.floor(
      Number(row.weekly_budget_cents ?? 0) / 100
    ),
    awarded_dollars: awarded,
    remaining_dollars: total - awarded,
    retained_dollars: Math.floor(Number(row.retained_cents ?? 0) / 100),
    payout_week_count:
      row.payout_week_count != null ? Number(row.payout_week_count) : null,
    individual_flight_count:
      row.individual_flight_count != null
        ? Number(row.individual_flight_count)
        : null,
    individual_place_prizes: parsePlacePrizes(
      row.individual_place_prizes_json
    ),
    team_place_prizes: parsePlacePrizes(row.team_place_prizes_json),
    team_payout_scope:
      row.team_payout_scope === "league" ? "league" : "division",
    confirmed_at: row.confirmed_at ? String(row.confirmed_at) : null,
    notes: String(row.notes ?? ""),
  };
}

export function fixedWeeklyBudgetDollars(
  totalPotDollars: number,
  payoutWeekCount: number
): { weekly: number; remainder: number } {
  const total = Math.floor(totalPotDollars);
  const weeks = Math.floor(payoutWeekCount);
  if (weeks <= 0 || total <= 0) return { weekly: 0, remainder: Math.max(0, total) };
  const weekly = Math.floor(total / weeks);
  return { weekly, remainder: total - weekly * weeks };
}

export async function getLeaguePrizePot(
  session: ManagerSession,
  leagueId: string
): Promise<LeaguePrizePot | null> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("league_prize_pots")
    .select("*")
    .eq("league_id", leagueId)
    .eq("season_year", league.season_year)
    .maybeSingle();
  if (error && error.code !== "PGRST116") {
    console.error("getLeaguePrizePot:", error);
  }
  if (!data) return null;
  return mapPot(data as Record<string, unknown>);
}

export async function confirmLeaguePrizePot(
  session: ManagerSession,
  leagueId: string,
  input: {
    total_pot_dollars: number;
    team_allocation_dollars?: number;
    individual_allocation_dollars?: number;
    weekly_budget_dollars?: number;
    payout_week_count?: number | null;
    individual_flight_count?: number | null;
    individual_place_prizes?: number[];
    team_place_prizes?: number[];
    team_payout_scope?: "division" | "league";
    notes?: string;
  }
): Promise<LeaguePrizePot> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const total = Math.floor(input.total_pot_dollars);
  const team = Math.floor(input.team_allocation_dollars ?? 0);
  const indiv = Math.floor(input.individual_allocation_dollars ?? 0);
  const payoutWeeks =
    input.payout_week_count != null
      ? Math.floor(input.payout_week_count)
      : null;
  let weekly = Math.floor(input.weekly_budget_dollars ?? 0);
  if (payoutWeeks != null && payoutWeeks > 0 && input.weekly_budget_dollars == null) {
    weekly = fixedWeeklyBudgetDollars(total, payoutWeeks).weekly;
  }
  if (total < 0 || team < 0 || indiv < 0 || weekly < 0) {
    throw new Error("Prize amounts must be non-negative whole dollars.");
  }
  if (team + indiv > total) {
    throw new Error(
      "Team + individual allocations cannot exceed the season pot."
    );
  }
  if (payoutWeeks != null && payoutWeeks < 0) {
    throw new Error("Payout week count must be non-negative.");
  }

  const supabase = requireSupabase();
  const existing = await getLeaguePrizePot(session, leagueId);
  const body = {
    league_id: leagueId,
    season_year: league.season_year,
    total_pot_cents: total * 100,
    team_allocation_cents: team * 100,
    individual_allocation_cents: indiv * 100,
    weekly_budget_cents: weekly * 100,
    payout_week_count: payoutWeeks,
    individual_flight_count:
      input.individual_flight_count != null
        ? Math.floor(input.individual_flight_count)
        : null,
    individual_place_prizes_json: (input.individual_place_prizes ?? []).map(
      (n) => Math.floor(n)
    ),
    team_place_prizes_json: (input.team_place_prizes ?? []).map((n) =>
      Math.floor(n)
    ),
    team_payout_scope: input.team_payout_scope ?? "division",
    confirmed_at: new Date().toISOString(),
    confirmed_by_manager_id: session.id,
    notes: (input.notes ?? "").trim(),
    updated_at: new Date().toISOString(),
  };

  if (existing) {
    if (total < existing.awarded_dollars) {
      throw new Error(
        `Season pot cannot be less than $${existing.awarded_dollars} already awarded.`
      );
    }
    const { data, error } = await supabase
      .from("league_prize_pots")
      .update(body)
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error || !data) throw new Error("Could not update prize pot.");
    return mapPot(data as Record<string, unknown>);
  }

  const { data, error } = await supabase
    .from("league_prize_pots")
    .insert({ ...body, awarded_cents: 0, retained_cents: 0 })
    .select("*")
    .single();
  if (error || !data) throw new Error("Could not create prize pot.");
  return mapPot(data as Record<string, unknown>);
}
