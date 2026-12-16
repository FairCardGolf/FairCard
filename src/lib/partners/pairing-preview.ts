import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  listActivePartnershipsForClubhouse,
  listLeaguePartnershipSelections,
} from "@/lib/partners/store";
import { evaluatePartnerPairings } from "@/lib/partners/evaluate-pairings";
import type { PartnerPairingPreview, Partnership } from "@/lib/partners/types";

/**
 * Preview how selected partnerships would group for a league night.
 * Does not write pairings. Detects overlaps and capacity issues.
 */
export async function previewPartnerPairingsForLeague(
  session: ManagerSession,
  leagueId: string,
  options?: {
    partnershipIds?: string[];
    enrolledGolferIds?: string[];
  }
): Promise<PartnerPairingPreview> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) {
    return {
      ok: false,
      conflicts: [],
      capacityIssues: [],
      groups: [],
      unassignedGolferIds: [],
      message: "League not found.",
    };
  }

  const selectedIds =
    options?.partnershipIds ??
    (await listLeaguePartnershipSelections(session, leagueId));
  const active = await listActivePartnershipsForClubhouse(session);
  const byId = new Map(active.map((p) => [p.id, p]));
  const selected: Partnership[] = [];
  for (const id of selectedIds) {
    const p = byId.get(id);
    if (p) selected.push(p);
  }

  let enrolledGolferIds = options?.enrolledGolferIds ?? [];
  if (!options?.enrolledGolferIds) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("league_memberships")
        .select("player_id")
        .eq("league_id", leagueId);
      enrolledGolferIds = (data ?? []).map((r) => String(r.player_id));
    }
  }

  return evaluatePartnerPairings({
    partnerships: selected,
    enrolledGolferIds,
    maxGroupSize: league.default_group_size || 4,
  });
}
