"use server";

import { revalidatePath } from "next/cache";
import {
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import {
  getLeaguePointsSettings,
  saveLeaguePointsSettings,
} from "@/lib/leagues/points-settings";
import type { ExtraHolePointsRule } from "@/lib/leagues/points-engine";
import {
  confirmLeaguePrizePot,
  getLeaguePrizePot,
} from "@/lib/leagues/prize-pot";
import { calculateWeeklyIndividualPayouts } from "@/lib/leagues/weekly-payouts";

export type ActionResult =
  | { ok: true; message?: string; data?: unknown }
  | { ok: false; message: string };

async function requireLeagueManager() {
  await assertSameOriginMutation();
  const session = await requireVerifiedManager();
  await requireClubhouseCapability(session, "leagues.manage");
  return session;
}

export async function loadWeeklyMatchPointsAction(
  leagueId: string,
  eventId: string,
  divisionId?: string | null
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const { loadWeeklyMatchPoints } = await import("@/lib/leagues/standings");
    const data = await loadWeeklyMatchPoints(
      session,
      leagueId,
      eventId,
      divisionId ?? null
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not load weekly points.",
    };
  }
}

export async function loadDivisionStandingsAction(
  leagueId: string,
  divisionId?: string | null
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const { loadDivisionStandings } = await import("@/lib/leagues/standings");
    const data = await loadDivisionStandings(
      session,
      leagueId,
      divisionId ?? null
    );
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not load season points.",
    };
  }
}

export async function loadPointsSettingsAction(
  leagueId: string,
  divisionId?: string | null
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const settings = await getLeaguePointsSettings(
      session,
      leagueId,
      divisionId ?? null
    );
    return { ok: true, data: settings };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not load points settings.",
    };
  }
}

export async function savePointsSettingsAction(
  leagueId: string,
  input: {
    division_id?: string | null;
    extra_hole_points_rule: ExtraHolePointsRule;
    overall_match_point_enabled?: boolean;
    include_unenrolled_registered_subs?: boolean;
    include_guest_subs?: boolean;
    notes?: string;
  }
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const settings = await saveLeaguePointsSettings(session, leagueId, input);
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return { ok: true, data: settings, message: "Points rules saved." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not save points settings.",
    };
  }
}

export async function loadPrizePotAction(leagueId: string): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const pot = await getLeaguePrizePot(session, leagueId);
    return { ok: true, data: pot };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not load prize pot.",
    };
  }
}

export async function confirmPrizePotAction(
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
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const pot = await confirmLeaguePrizePot(session, leagueId, input);
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return { ok: true, data: pot, message: "Season prize pot confirmed." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "Could not confirm prize pot.",
    };
  }
}

export async function calculateWeeklyPayoutsAction(
  leagueId: string,
  eventId: string,
  input: {
    flightCount: number;
    placePrizes: number[];
    finalize?: boolean;
  }
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const result = await calculateWeeklyIndividualPayouts({
      session,
      leagueId,
      eventId,
      flightCount: input.flightCount,
      placePrizes: input.placePrizes,
      finalize: Boolean(input.finalize),
    });
    if (!result.ok) return { ok: false, message: result.message };
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return {
      ok: true,
      data: result,
      message: input.finalize
        ? "Weekly payouts recorded (calculated)."
        : "Payout preview ready.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not calculate weekly payouts.",
    };
  }
}

export async function calculateWeeklyTeamPayoutsAction(
  leagueId: string,
  eventId: string,
  input: {
    placePrizes: number[];
    divisionId?: string | null;
    scope?: "division" | "league";
    finalize?: boolean;
  }
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const { calculateWeeklyTeamPayouts } = await import(
      "@/lib/leagues/weekly-team-payouts"
    );
    const result = await calculateWeeklyTeamPayouts({
      session,
      leagueId,
      eventId,
      placePrizes: input.placePrizes,
      divisionId: input.divisionId,
      scope: input.scope,
      finalize: Boolean(input.finalize),
    });
    if (!result.ok) return { ok: false, message: result.message };
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return {
      ok: true,
      data: result,
      message: input.finalize
        ? "Weekly team payouts recorded."
        : "Team payout preview ready.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not calculate team payouts.",
    };
  }
}

export async function listPrizeFundDistributionsAction(
  leagueId: string
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const {
      listPrizeFundDistributions,
    } = await import("@/lib/leagues/prize-fund-distributions");
    const data = await listPrizeFundDistributions(session, leagueId);
    return { ok: true, data };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not load prize fund distributions.",
    };
  }
}

export async function distributeRemainingPrizeFundAction(
  leagueId: string,
  input: {
    amountDollars: number;
    reason: string;
    recipientGolferId?: string | null;
    recipientGuestGolferId?: string | null;
    recipientLeagueTeamId?: string | null;
  }
): Promise<ActionResult> {
  try {
    const session = await requireLeagueManager();
    const {
      distributeRemainingPrizeFund,
    } = await import("@/lib/leagues/prize-fund-distributions");
    const result = await distributeRemainingPrizeFund({
      session,
      leagueId,
      amountDollars: input.amountDollars,
      reason: input.reason,
      recipientGolferId: input.recipientGolferId,
      recipientGuestGolferId: input.recipientGuestGolferId,
      recipientLeagueTeamId: input.recipientLeagueTeamId,
    });
    if (!result.ok) return { ok: false, message: result.message };
    revalidatePath(`/dashboard/leagues/${leagueId}`);
    return {
      ok: true,
      data: result,
      message: `Distributed $${result.distribution.amount_dollars}. Remaining fund $${result.remainingDollars}.`,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not distribute remaining prize fund.",
    };
  }
}
