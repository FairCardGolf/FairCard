/**
 * Individual weekly handicap-flight eligibility for parent-league payouts.
 *
 * Defaults (production rules):
 * - Enrolled league golfers: eligible
 * - Registered substitutes who are enrolled in the parent league: eligible once
 *   per parent league week (actual golfer id)
 * - Registered substitutes NOT enrolled: excluded by default (configurable)
 * - Guest substitutes: excluded by default (configurable)
 *
 * Team matchup attribution always uses the scheduled team — substitutes still
 * contribute to the original team's match points. Team prize dollars always
 * belong to the original permanent partnership / Team ID (substitutes get $0
 * of team prizes). Individual flight payouts remain separate and use actual
 * participating golfer eligibility — never attribute individual prizes to the
 * absent roster golfer.
 */
export type FlightEligibilitySettings = {
  include_unenrolled_registered_subs: boolean;
  include_guest_subs: boolean;
};

export const DEFAULT_FLIGHT_ELIGIBILITY: FlightEligibilitySettings = {
  include_unenrolled_registered_subs: false,
  include_guest_subs: false,
};

export type WeekParticipantForFlights = {
  /** Actual person who played */
  actualGolferId: string | null;
  guestGolferId: string | null;
  isSubstitute: boolean;
  /** Absent roster golfer when a sub played */
  replacedGolferId: string | null;
  divisionId: string | null;
  frozenHandicap: number | null;
};

export type EligibleFlightGolfer = {
  golferId: string;
  frozenHandicap: number;
  divisionId: string | null;
  isSubstitute: boolean;
};

/**
 * Build the unique eligible set for combined parent-league individual flights.
 * Dedupes by actual golfer id across divisions (one entry per parent week).
 */
export function selectEligibleFlightGolfers(options: {
  participants: WeekParticipantForFlights[];
  enrolledGolferIds: Set<string>;
  settings?: Partial<FlightEligibilitySettings>;
}): EligibleFlightGolfer[] {
  const settings: FlightEligibilitySettings = {
    ...DEFAULT_FLIGHT_ELIGIBILITY,
    ...options.settings,
  };

  const byGolfer = new Map<string, EligibleFlightGolfer>();

  for (const p of options.participants) {
    if (p.guestGolferId) {
      if (!settings.include_guest_subs) continue;
      // Guests have no golfer id — excluded unless future guest payout ids exist.
      continue;
    }
    if (!p.actualGolferId) continue;
    if (p.frozenHandicap == null || !Number.isFinite(p.frozenHandicap)) {
      continue;
    }

    const enrolled = options.enrolledGolferIds.has(p.actualGolferId);
    if (p.isSubstitute) {
      if (enrolled) {
        // Registered enrolled sub: eligible once
      } else if (!settings.include_unenrolled_registered_subs) {
        continue;
      }
    } else if (!enrolled) {
      continue;
    }

    // First occurrence wins; prevents duplicate eligibility across divisions.
    if (byGolfer.has(p.actualGolferId)) continue;

    byGolfer.set(p.actualGolferId, {
      golferId: p.actualGolferId,
      frozenHandicap: Number(p.frozenHandicap),
      divisionId: p.divisionId,
      isSubstitute: p.isSubstitute,
    });
  }

  return [...byGolfer.values()].sort(
    (a, b) => a.frozenHandicap - b.frozenHandicap || a.golferId.localeCompare(b.golferId)
  );
}
