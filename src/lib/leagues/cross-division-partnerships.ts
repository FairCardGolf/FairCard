/**
 * Detect partnerships whose members are assigned to different divisions.
 * Managers must resolve these before scheduling — never silently split.
 */

export type DivisionMembership = {
  golferId: string;
  divisionId: string | null;
};

export type CrossDivisionPartnershipConflict = {
  partnershipId: string;
  partnershipName: string;
  divisionIds: string[];
  golferIds: string[];
  message: string;
};

/**
 * Returns conflicts for partnerships whose enrolled members span 2+ divisions.
 * Unassigned members (null division) do not alone create a conflict, but a mix
 * of distinct non-null division IDs does.
 */
export function findCrossDivisionPartnershipConflicts(options: {
  partnerships: Array<{
    partnershipId: string;
    partnershipName: string;
    memberGolferIds: string[];
  }>;
  memberships: DivisionMembership[];
}): CrossDivisionPartnershipConflict[] {
  const divisionByGolfer = new Map(
    options.memberships.map((m) => [m.golferId, m.divisionId])
  );
  const conflicts: CrossDivisionPartnershipConflict[] = [];

  for (const p of options.partnerships) {
    const assigned = p.memberGolferIds
      .map((id) => divisionByGolfer.get(id) ?? null)
      .filter((id): id is string => Boolean(id));
    const unique = [...new Set(assigned)];
    if (unique.length <= 1) continue;
    conflicts.push({
      partnershipId: p.partnershipId,
      partnershipName: p.partnershipName,
      divisionIds: unique,
      golferIds: p.memberGolferIds,
      message: `${p.partnershipName} has golfers in different divisions. Resolve the conflict before assigning or scheduling this partnership.`,
    });
  }

  return conflicts;
}

/**
 * True when every assigned member belongs to `divisionId` (or is unassigned).
 * Used when scheduling into a specific division — refuse if any member is in
 * a different non-null division.
 */
export function partnershipEligibleForDivision(options: {
  memberGolferIds: string[];
  memberships: DivisionMembership[];
  divisionId: string;
}): { ok: true } | { ok: false; message: string } {
  const divisionByGolfer = new Map(
    options.memberships.map((m) => [m.golferId, m.divisionId])
  );
  const wrong = options.memberGolferIds.filter((id) => {
    const d = divisionByGolfer.get(id) ?? null;
    return d != null && d !== options.divisionId;
  });
  if (wrong.length === 0) return { ok: true };
  return {
    ok: false,
    message:
      "This partnership includes golfers assigned to a different division. Resolve the conflict before scheduling.",
  };
}
