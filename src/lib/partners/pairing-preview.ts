import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  listActivePartnershipsForClubhouse,
  listLeaguePartnershipSelections,
} from "@/lib/partners/store";
import type {
  PartnerPairingPreview,
  Partnership,
  PartnershipCapacityIssue,
  PartnershipConflict,
} from "@/lib/partners/types";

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

  let enrolled = new Set(options?.enrolledGolferIds ?? []);
  if (!options?.enrolledGolferIds) {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data } = await supabase
        .from("league_memberships")
        .select("player_id")
        .eq("league_id", leagueId);
      enrolled = new Set((data ?? []).map((r) => String(r.player_id)));
    }
  }

  const golferToPartnerships = new Map<string, Partnership[]>();
  for (const p of selected) {
    for (const g of p.golfers) {
      if (!enrolled.has(g.id)) continue;
      const list = golferToPartnerships.get(g.id) ?? [];
      list.push(p);
      golferToPartnerships.set(g.id, list);
    }
  }

  const conflicts: PartnershipConflict[] = [];
  for (const [golferId, partnerships] of golferToPartnerships) {
    if (partnerships.length < 2) continue;
    const golfer = partnerships[0].golfers.find((g) => g.id === golferId);
    conflicts.push({
      golferId,
      golferName: golfer
        ? `${golfer.first_name} ${golfer.last_name}`
        : golferId,
      partnershipIds: partnerships.map((p) => p.id),
      partnershipNames: partnerships.map((p) => p.name),
    });
  }

  const maxGroupSize = Math.max(1, league.default_group_size || 4);
  const capacityIssues: PartnershipCapacityIssue[] = [];
  for (const p of selected) {
    const enrolledMembers = p.golfers.filter((g) => enrolled.has(g.id));
    if (enrolledMembers.length > maxGroupSize) {
      capacityIssues.push({
        partnershipId: p.id,
        partnershipName: p.name,
        memberCount: enrolledMembers.length,
        maxGroupSize,
      });
    }
  }

  if (conflicts.length || capacityIssues.length) {
    return {
      ok: false,
      conflicts,
      capacityIssues,
      groups: [],
      unassignedGolferIds: [...enrolled],
      message: conflicts.length
        ? "Overlapping partnerships must be resolved before generating tee times."
        : "One or more partnerships exceed the league playing-group size.",
    };
  }

  const assigned = new Set<string>();
  const groups: PartnerPairingPreview["groups"] = [];
  for (const p of selected) {
    const members = p.golfers.filter((g) => enrolled.has(g.id));
    if (members.length < 2) continue;
    for (const m of members) assigned.add(m.id);
    groups.push({
      partnershipId: p.id,
      partnershipName: p.name,
      golferIds: members.map((m) => m.id),
      golferNames: members.map((m) => `${m.first_name} ${m.last_name}`),
    });
  }

  const unassignedGolferIds = [...enrolled].filter((id) => !assigned.has(id));
  return {
    ok: true,
    conflicts: [],
    capacityIssues: [],
    groups,
    unassignedGolferIds,
  };
}
