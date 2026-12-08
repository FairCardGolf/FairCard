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
import {
  createStandingsDisplayToken,
  revokeStandingsDisplayToken,
} from "@/lib/standings/tv-tokens";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";

export type StandingsActionResult =
  | { ok: true; path?: string; tokenId?: string; message?: string }
  | { ok: false; message: string };

export async function createTvDisplayLinkAction(input: {
  competitionType: "league_week" | "tournament";
  leagueId?: string;
  leagueEventId?: string;
  tournamentId?: string;
  basis?: string;
  divisionId?: string | null;
  rotateSeconds?: number;
}): Promise<StandingsActionResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();

    // Clear, ordered migration guidance before permission/token work.
    if (!(await isStaffCapabilityRpcAvailable())) {
      return { ok: false, message: staffCapabilityMigrationMessage() };
    }
    if (!(await isStandingsDisplayTokensTableAvailable())) {
      return { ok: false, message: standingsTvMigrationMessage() };
    }

    if (input.competitionType === "league_week") {
      await requireClubhouseCapability(session, "leagues.manage");
    } else {
      await requireClubhouseCapability(session, "tournaments.manage");
    }

    if (input.competitionType === "league_week") {
      if (!input.leagueId || !input.leagueEventId) {
        return {
          ok: false,
          message: "Select a league and week before opening TV Display.",
        };
      }
    } else if (!input.tournamentId) {
      return {
        ok: false,
        message: "Select a tournament before opening TV Display.",
      };
    }

    const created = await createStandingsDisplayToken(session, input);
    revalidatePath("/dashboard/standings");
    return {
      ok: true,
      path: created.path,
      tokenId: created.id,
      message: "TV display link created. Open it on the clubhouse television.",
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not create TV display link.",
    };
  }
}

export async function revokeTvDisplayLinkAction(
  tokenId: string
): Promise<StandingsActionResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();
    if (!(await isStaffCapabilityRpcAvailable())) {
      return { ok: false, message: staffCapabilityMigrationMessage() };
    }
    await requireClubhouseCapability(session, "clubhouse.settings");
    await revokeStandingsDisplayToken(session, tokenId);
    revalidatePath("/dashboard/standings");
    return { ok: true, message: "TV display link revoked." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not revoke TV display link.",
    };
  }
}
