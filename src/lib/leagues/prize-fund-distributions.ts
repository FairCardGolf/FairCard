/**
 * Audited end-of-season remaining prize fund distributions.
 * Whole-dollar only. No payment rails — records intent/audit only.
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getLeaguePrizePot } from "@/lib/leagues/prize-pot";
import { wholeDollarsFloor } from "@/lib/leagues/payouts-engine";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export type PrizeFundDistribution = {
  id: string;
  league_id: string;
  season_year: number;
  amount_dollars: number;
  recipient_golfer_id: string | null;
  recipient_guest_golfer_id: string | null;
  recipient_league_team_id: string | null;
  reason: string;
  created_at: string;
  created_by_manager_id: string | null;
};

function mapRow(row: Record<string, unknown>): PrizeFundDistribution {
  return {
    id: String(row.id),
    league_id: String(row.league_id),
    season_year: Number(row.season_year),
    amount_dollars: Math.floor(Number(row.amount_cents ?? 0) / 100),
    recipient_golfer_id: row.recipient_golfer_id
      ? String(row.recipient_golfer_id)
      : null,
    recipient_guest_golfer_id: row.recipient_guest_golfer_id
      ? String(row.recipient_guest_golfer_id)
      : null,
    recipient_league_team_id: row.recipient_league_team_id
      ? String(row.recipient_league_team_id)
      : null,
    reason: String(row.reason ?? ""),
    created_at: String(row.created_at),
    created_by_manager_id: row.created_by_manager_id
      ? String(row.created_by_manager_id)
      : null,
  };
}

export async function listPrizeFundDistributions(
  session: ManagerSession,
  leagueId: string
): Promise<PrizeFundDistribution[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("league_prize_fund_distributions")
    .select("*")
    .eq("league_id", leagueId)
    .eq("season_year", league.season_year)
    .order("created_at", { ascending: false });
  if (error) {
    console.error("listPrizeFundDistributions:", error);
    throw new Error("Could not load prize fund distributions.");
  }
  return (data ?? []).map((r) => mapRow(r as Record<string, unknown>));
}

export async function distributeRemainingPrizeFund(options: {
  session: ManagerSession;
  leagueId: string;
  amountDollars: number;
  reason: string;
  recipientGolferId?: string | null;
  recipientGuestGolferId?: string | null;
  recipientLeagueTeamId?: string | null;
}): Promise<
  | { ok: true; distribution: PrizeFundDistribution; remainingDollars: number }
  | { ok: false; message: string }
> {
  const league = await getLeagueForManager(
    options.session,
    options.leagueId
  );
  if (!league) return { ok: false, message: "League not found." };

  const amount = wholeDollarsFloor(options.amountDollars);
  if (amount <= 0) {
    return { ok: false, message: "Amount must be a positive whole dollar." };
  }
  const reason = options.reason.trim();
  if (!reason) {
    return { ok: false, message: "A reason is required." };
  }

  const golferId = options.recipientGolferId || null;
  const guestId = options.recipientGuestGolferId || null;
  const teamId = options.recipientLeagueTeamId || null;
  const recipientCount = [golferId, guestId, teamId].filter(Boolean).length;
  if (recipientCount !== 1 && !(teamId && !golferId && !guestId)) {
    if (!golferId && !guestId && !teamId) {
      return { ok: false, message: "Select a recipient." };
    }
  }
  if (golferId && guestId) {
    return {
      ok: false,
      message: "Choose either a registered golfer or a guest, not both.",
    };
  }

  const pot = await getLeaguePrizePot(options.session, options.leagueId);
  if (!pot?.confirmed_at) {
    return { ok: false, message: "Confirm the season prize fund first." };
  }
  if (amount > pot.remaining_dollars) {
    return {
      ok: false,
      message: `Amount exceeds remaining fund ($${pot.remaining_dollars}).`,
    };
  }

  const supabase = requireSupabase();
  const { data: inserted, error } = await supabase
    .from("league_prize_fund_distributions")
    .insert({
      league_id: options.leagueId,
      season_year: league.season_year,
      amount_cents: amount * 100,
      recipient_golfer_id: golferId,
      recipient_guest_golfer_id: guestId,
      recipient_league_team_id: teamId,
      reason,
      created_by_manager_id: options.session.id,
    })
    .select("*")
    .single();
  if (error || !inserted) {
    console.error("distributeRemainingPrizeFund insert:", error);
    return { ok: false, message: "Could not record distribution." };
  }

  const { data: updated, error: potErr } = await supabase
    .from("league_prize_pots")
    .update({
      awarded_cents: pot.awarded_dollars * 100 + amount * 100,
      updated_at: new Date().toISOString(),
    })
    .eq("id", pot.id)
    .eq("awarded_cents", pot.awarded_dollars * 100)
    .select("id, awarded_cents, total_pot_cents")
    .maybeSingle();
  if (potErr || !updated) {
    // Best-effort rollback of the distribution row to keep consistency.
    await supabase
      .from("league_prize_fund_distributions")
      .delete()
      .eq("id", String(inserted.id));
    return {
      ok: false,
      message:
        "Prize fund changed concurrently. Reload and retry the distribution.",
    };
  }

  const remaining =
    Math.floor(Number(updated.total_pot_cents) / 100) -
    Math.floor(Number(updated.awarded_cents) / 100);

  return {
    ok: true,
    distribution: mapRow(inserted as Record<string, unknown>),
    remainingDollars: remaining,
  };
}
