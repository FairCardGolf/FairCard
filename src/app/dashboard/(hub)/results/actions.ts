"use server";

import { revalidatePath } from "next/cache";
import {
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import {
  isStaffCapabilityRpcAvailable,
  isStandingsDisplayTokensTableAvailable,
  staffCapabilityMigrationMessage,
  standingsTvMigrationMessage,
} from "@/lib/auth/db-security";
import { createStandingsDisplayToken } from "@/lib/standings/tv-tokens";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getTournamentForManager } from "@/lib/tournaments/store";

export type ResultsActionResult =
  | { ok: true; path?: string; message?: string }
  | { ok: false; message: string };

/**
 * Create a revocable read-only display link for a completed competition.
 * Reuses standings_display_tokens — no Manager Hub session required for viewers.
 */
export async function createResultsShareLinkAction(input: {
  kind: "league_week" | "tournament";
  leagueId?: string;
  eventId?: string;
  tournamentId?: string;
  basis?: string;
}): Promise<ResultsActionResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();

    if (!(await isStaffCapabilityRpcAvailable())) {
      return { ok: false, message: staffCapabilityMigrationMessage() };
    }
    if (!(await isStandingsDisplayTokensTableAvailable())) {
      return { ok: false, message: standingsTvMigrationMessage() };
    }

    if (input.kind === "league_week") {
      await requireClubhouseCapability(session, "leagues.manage");
      if (!input.leagueId || !input.eventId) {
        return { ok: false, message: "Select a completed league week." };
      }
      const league = await getLeagueForManager(session, input.leagueId);
      if (!league) return { ok: false, message: "League not found." };
      const event = (league.events ?? []).find((e) => e.id === input.eventId);
      if (!event || event.status !== "completed") {
        return {
          ok: false,
          message: "Only completed league weeks can be shared as results.",
        };
      }

      const created = await createStandingsDisplayToken(session, {
        competitionType: "league_week",
        leagueId: league.id,
        leagueEventId: event.id,
        basis:
          input.basis ??
          (league.scoring_format === "points"
            ? "points"
            : league.scoring_basis === "net"
              ? "net"
              : "gross"),
        rotateSeconds: 12,
        label: `Results · ${league.name} Week ${event.week_number}`,
      });
      revalidatePath("/dashboard/results");
      return {
        ok: true,
        path: created.path,
        message:
          "Read-only results display link created. Recipients do not need Manager Hub access.",
      };
    }

    await requireClubhouseCapability(session, "tournaments.manage");
    if (!input.tournamentId) {
      return { ok: false, message: "Select a finalized tournament." };
    }
    const tournament = await getTournamentForManager(
      session,
      input.tournamentId
    );
    if (!tournament) return { ok: false, message: "Tournament not found." };
    if (tournament.status !== "completed" && !tournament.finalized_at) {
      return {
        ok: false,
        message: "Only completed or finalized tournaments can be shared.",
      };
    }

    const created = await createStandingsDisplayToken(session, {
      competitionType: "tournament",
      tournamentId: tournament.id,
      basis:
        input.basis ??
        (tournament.tournament_format === "stableford"
          ? "points"
          : tournament.scoring_basis === "net"
            ? "net"
            : "gross"),
      rotateSeconds: 12,
      label: `Results · ${tournament.name}`,
    });
    revalidatePath("/dashboard/results");
    return {
      ok: true,
      path: created.path,
      message:
        "Read-only results display link created. Recipients do not need Manager Hub access.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not create results share link.",
    };
  }
}
