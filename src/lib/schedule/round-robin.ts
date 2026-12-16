/**
 * Round-robin partnership matchup generation with tee-time rotation and BYEs.
 */

export type GeneratedMatchup = {
  weekIndex: number; // 0-based
  teeSlotIndex: number; // 0-based within the week
  partnershipAId: string;
  partnershipBId: string | null; // null = BYE
  isBye: boolean;
};

/** Build one complete round-robin cycle of weeks (each week = all pairs that night). */
export function buildRoundRobinWeeks(
  partnershipIds: string[]
): Array<Array<[string, string | null]>> {
  const teams = [...partnershipIds];
  const odd = teams.length % 2 === 1;
  if (odd) teams.push("__BYE__");
  const n = teams.length;
  if (n < 2) return [];

  const weeks: Array<Array<[string, string | null]>> = [];
  const arr = [...teams];

  for (let round = 0; round < n - 1; round += 1) {
    const pairs: Array<[string, string | null]> = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a === "__BYE__" && b === "__BYE__") continue;
      if (a === "__BYE__") pairs.push([b, null]);
      else if (b === "__BYE__") pairs.push([a, null]);
      else pairs.push([a, b]);
    }
    weeks.push(pairs);
    const fixed = arr[0];
    const rest = arr.slice(1);
    const last = rest.pop();
    if (last !== undefined) rest.unshift(last);
    arr.splice(0, arr.length, fixed, ...rest);
  }
  return weeks;
}

/**
 * Generate a full season of matchups.
 * - Rotates opponents via circle method; repeats cycles if season is longer.
 * - Rotates tee-slot order each week so the same partnership is not always first.
 * - Distributes BYEs across partnerships.
 */
export function generateSeasonMatchups(options: {
  partnershipIds: string[];
  weekCount: number;
  /** Max golfers per tee time; for 2v2 this is typically 4 → one matchup per slot */
  groupCapacity: number;
  playersPerPartnership?: number;
}): { matchups: GeneratedMatchup[]; warnings: string[] } {
  const warnings: string[] = [];
  const ids = [...new Set(options.partnershipIds)];
  if (ids.length < 2) {
    return {
      matchups: [],
      warnings: [
        "At least two partnerships are required to generate a season schedule.",
      ],
    };
  }

  const playersPer = options.playersPerPartnership ?? 2;
  const matchupsPerSlot = Math.max(
    1,
    Math.floor(options.groupCapacity / Math.max(1, playersPer * 2))
  );
  if (matchupsPerSlot < 1) {
    warnings.push(
      "Playing-group capacity is too small for partnership matchups."
    );
  }

  const cycle = buildRoundRobinWeeks(ids);
  if (cycle.length === 0) {
    return { matchups: [], warnings: ["Could not build a round-robin cycle."] };
  }

  const matchups: GeneratedMatchup[] = [];
  for (let week = 0; week < options.weekCount; week += 1) {
    const base = cycle[week % cycle.length].map(([a, b]) => [a, b] as const);
    // Rotate pair order for tee-time fairness
    const rotation = week % Math.max(1, base.length);
    const ordered = [...base.slice(rotation), ...base.slice(0, rotation)];

    ordered.forEach(([a, b], teeSlotIndex) => {
      matchups.push({
        weekIndex: week,
        teeSlotIndex,
        partnershipAId: a,
        partnershipBId: b,
        isBye: b === null,
      });
    });
  }

  // BYE fairness check
  const byeCounts = new Map<string, number>();
  for (const id of ids) byeCounts.set(id, 0);
  for (const m of matchups) {
    if (m.isBye) {
      byeCounts.set(m.partnershipAId, (byeCounts.get(m.partnershipAId) ?? 0) + 1);
    }
  }
  const byeValues = [...byeCounts.values()];
  const minB = Math.min(...byeValues);
  const maxB = Math.max(...byeValues);
  if (maxB - minB > 1) {
    warnings.push(
      "BYE weeks could not be perfectly balanced across all partnerships for this season length."
    );
  }

  return { matchups, warnings };
}
