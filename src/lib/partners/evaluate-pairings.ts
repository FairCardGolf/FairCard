import type {
  PartnerPairingPreview,
  Partnership,
  PartnershipCapacityIssue,
  PartnershipConflict,
} from "@/lib/partners/types";

/**
 * Pure pairing evaluation used by previewPartnerPairingsForLeague and tests.
 * Only enrolled league members are schedulable through a partnership.
 */
export function evaluatePartnerPairings(input: {
  partnerships: Partnership[];
  enrolledGolferIds: string[];
  maxGroupSize: number;
}): PartnerPairingPreview {
  const enrolled = new Set(input.enrolledGolferIds);
  const selected = input.partnerships;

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

  const maxGroupSize = Math.max(1, input.maxGroupSize || 4);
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

  return {
    ok: true,
    conflicts: [],
    capacityIssues: [],
    groups,
    unassignedGolferIds: [...enrolled].filter((id) => !assigned.has(id)),
  };
}
