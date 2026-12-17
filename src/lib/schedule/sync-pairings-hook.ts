import type { ManagerSession } from "@/lib/session";
import {
  syncPairingsFromWeekSchedule,
  type SyncPairingsResult,
} from "@/lib/schedule/sync-pairings";

/**
 * After a successful Schedule mutation, sync draft Pairings.
 * Protected weeks return ok with a note (schedule change may still have applied).
 */
export async function syncPairingsAfterScheduleChange(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  confirmPublishedResync?: boolean;
}): Promise<SyncPairingsResult> {
  const result = await syncPairingsFromWeekSchedule(options);
  if (!result.ok && result.protected) {
    // Schedule mutations on protected weeks are already blocked separately
    // where required; sync simply no-ops with explanation.
    return {
      ok: true,
      pairingCount: 0,
      unpublishedForReview: false,
      message: result.message,
    };
  }
  return result;
}
