/**
 * League payout math — whole-dollar only, exact integer cents internally.
 * Never uses floating-point for money.
 */
export type PayoutStatus = "calculated" | "approved" | "paid";

export type FlightAssignment = {
  flightIndex: number;
  flightLabel: string;
  golferIds: string[];
};

export type PayoutLine = {
  golferId: string;
  amountDollars: number;
  flightIndex: number;
};

export type WeeklyPayoutResult = {
  weeklyBudgetDollars: number;
  awardedDollars: number;
  unallocatedDollars: number;
  remainingPotDollars: number;
  lines: PayoutLine[];
};

/** Floor to whole dollars. */
export function wholeDollarsFloor(amount: number): number {
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return Math.floor(amount);
}

/**
 * Split a prize equally among N tied winners, floor each share, keep remainder.
 */
export function splitTiedPrize(
  prizeDollars: number,
  winnerCount: number
): { each: number; remainder: number } {
  if (winnerCount <= 0 || prizeDollars <= 0) {
    return { each: 0, remainder: Math.max(0, wholeDollarsFloor(prizeDollars)) };
  }
  const pot = wholeDollarsFloor(prizeDollars);
  const each = Math.floor(pot / winnerCount);
  return { each, remainder: pot - each * winnerCount };
}

/**
 * Divide golfers into approximately equal flights by ascending frozen handicap.
 */
export function assignHandicapFlights(
  golfers: Array<{ id: string; frozenHandicap: number }>,
  flightCount: number
): FlightAssignment[] {
  if (flightCount <= 0) return [];
  const sorted = [...golfers].sort(
    (a, b) => a.frozenHandicap - b.frozenHandicap || a.id.localeCompare(b.id)
  );
  if (sorted.length === 0) {
    return Array.from({ length: flightCount }, (_, i) => ({
      flightIndex: i,
      flightLabel: `Flight ${String.fromCharCode(65 + i)}`,
      golferIds: [],
    }));
  }
  const flights: FlightAssignment[] = Array.from(
    { length: flightCount },
    (_, i) => ({
      flightIndex: i,
      flightLabel: `Flight ${String.fromCharCode(65 + i)}`,
      golferIds: [] as string[],
    })
  );
  const base = Math.floor(sorted.length / flightCount);
  let rem = sorted.length % flightCount;
  let cursor = 0;
  for (let i = 0; i < flightCount; i += 1) {
    const size = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    flights[i].golferIds = sorted
      .slice(cursor, cursor + size)
      .map((g) => g.id);
    cursor += size;
  }
  return flights;
}

/**
 * Build weekly individual payouts for flight winners.
 * `placePrizes` is the prize for 1st, 2nd, … within each flight (same ladder).
 * Tied places split the sum of the contested places, then floor each share.
 */
export function calculateFlightPayouts(options: {
  seasonPotDollars: number;
  alreadyAwardedDollars: number;
  weeklyBudgetDollars: number;
  flights: FlightAssignment[];
  /** Ordered winners per flight (best first). Ties share adjacent places. */
  flightResults: Array<{
    flightIndex: number;
    orderedGroups: string[][]; // each group is a tie set in finish order
  }>;
  placePrizes: number[];
}): WeeklyPayoutResult {
  const weeklyBudget = wholeDollarsFloor(options.weeklyBudgetDollars);
  const remainingPot = Math.max(
    0,
    wholeDollarsFloor(options.seasonPotDollars) -
      wholeDollarsFloor(options.alreadyAwardedDollars)
  );
  const spendCap = Math.min(weeklyBudget, remainingPot);

  const lines: PayoutLine[] = [];
  let awarded = 0;
  let unallocated = spendCap;

  for (const flight of options.flights) {
    const result = options.flightResults.find(
      (f) => f.flightIndex === flight.flightIndex
    );
    if (!result) continue;

    let place = 0;
    for (const group of result.orderedGroups) {
      if (group.length === 0) continue;
      const placesContested = group.length;
      let prizePool = 0;
      for (let i = 0; i < placesContested; i += 1) {
        prizePool += wholeDollarsFloor(options.placePrizes[place + i] ?? 0);
      }
      place += placesContested;
      const { each, remainder } = splitTiedPrize(prizePool, group.length);
      unallocated = unallocated - prizePool + remainder;
      for (const golferId of group) {
        if (each <= 0) continue;
        if (awarded + each > spendCap) {
          // Cannot exceed available pot / weekly budget.
          continue;
        }
        lines.push({
          golferId,
          amountDollars: each,
          flightIndex: flight.flightIndex,
        });
        awarded += each;
      }
    }
  }

  // Recompute unallocated from budget - awarded for clarity
  unallocated = Math.max(0, spendCap - awarded);

  return {
    weeklyBudgetDollars: weeklyBudget,
    awardedDollars: awarded,
    unallocatedDollars: unallocated,
    remainingPotDollars: Math.max(0, remainingPot - awarded),
    lines,
  };
}
