/**
 * Mandatory duplicate-golfer / capacity validation for league-week schedules.
 * Validates by unique IDs (registered golfer or guest), never by display name.
 */

export type ScheduleParticipantRef = {
  /** Registered FairCard golfer id, if any */
  golferId?: string | null;
  /** Clubhouse guest golfer id, if any */
  guestId?: string | null;
  partnershipId?: string | null;
  matchupId?: string | null;
  side?: "a" | "b" | "solo";
  isSubstitute?: boolean;
  replacesGolferId?: string | null;
  teeTime?: string | null;
};

export type ScheduleMatchupInput = {
  id: string;
  teeTime: string;
  partnershipAId: string | null;
  partnershipBId: string | null;
  isBye?: boolean;
  participants: ScheduleParticipantRef[];
  /** Playing-group capacity for this tee time (usually league default_group_size) */
  capacity: number;
};

export type ScheduleConflict = {
  code:
    | "duplicate_golfer"
    | "duplicate_guest"
    | "duplicate_partnership"
    | "self_matchup"
    | "golfer_both_sides"
    | "substitute_and_regular"
    | "self_substitute"
    | "second_substitute"
    | "capacity_exceeded"
    | "overlapping_partnerships";
  message: string;
  golferId?: string;
  guestId?: string;
  partnershipIds?: string[];
  matchupIds?: string[];
};

function participantKey(p: ScheduleParticipantRef): string | null {
  if (p.golferId) return `g:${p.golferId}`;
  if (p.guestId) return `guest:${p.guestId}`;
  return null;
}

export function validateWeekSchedule(
  matchups: ScheduleMatchupInput[]
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const golferSeen = new Map<string, { matchupId: string; teeTime: string }>();
  const guestSeen = new Map<string, { matchupId: string; teeTime: string }>();
  const partnershipSeen = new Map<string, string>();

  for (const m of matchups) {
    if (
      m.partnershipAId &&
      m.partnershipBId &&
      m.partnershipAId === m.partnershipBId
    ) {
      conflicts.push({
        code: "self_matchup",
        message: "A partnership cannot compete against itself.",
        partnershipIds: [m.partnershipAId],
        matchupIds: [m.id],
      });
    }

    for (const pid of [m.partnershipAId, m.partnershipBId]) {
      if (!pid) continue;
      const prior = partnershipSeen.get(pid);
      if (prior) {
        conflicts.push({
          code: "duplicate_partnership",
          message: `A partnership is scheduled more than once in this league week (tee times ${prior} and ${m.teeTime}).`,
          partnershipIds: [pid],
          matchupIds: [prior, m.id],
        });
      } else {
        partnershipSeen.set(pid, m.id);
      }
    }

    const sideGolfers = { a: new Set<string>(), b: new Set<string>() };
    let substituteCountByPartnership = new Map<string, number>();
    const idsInMatchup = new Set<string>();

    for (const p of m.participants) {
      const key = participantKey(p);
      if (!key) continue;

      if (p.golferId && p.isSubstitute && p.replacesGolferId === p.golferId) {
        conflicts.push({
          code: "self_substitute",
          message: "A golfer cannot substitute for themselves.",
          golferId: p.golferId,
          matchupIds: [m.id],
        });
      }

      if (p.isSubstitute && p.partnershipId) {
        const n = (substituteCountByPartnership.get(p.partnershipId) ?? 0) + 1;
        substituteCountByPartnership.set(p.partnershipId, n);
        if (n > 1) {
          conflicts.push({
            code: "second_substitute",
            message:
              "Only one substitute is allowed per partnership per league week.",
            partnershipIds: [p.partnershipId],
            matchupIds: [m.id],
          });
        }
      }

      if (idsInMatchup.has(key)) {
        conflicts.push({
          code: "golfer_both_sides",
          message:
            "A golfer cannot appear on both sides of the same matchup.",
          golferId: p.golferId ?? undefined,
          guestId: p.guestId ?? undefined,
          matchupIds: [m.id],
        });
      }
      idsInMatchup.add(key);

      if (p.side === "a" || p.side === "b") {
        sideGolfers[p.side].add(key);
      }

      if (p.golferId) {
        const prior = golferSeen.get(p.golferId);
        if (prior) {
          conflicts.push({
            code: "duplicate_golfer",
            message: `A golfer is already scheduled at ${prior.teeTime}. Resolve this conflict before generating or saving the schedule.`,
            golferId: p.golferId,
            matchupIds: [prior.matchupId, m.id],
          });
        } else {
          golferSeen.set(p.golferId, {
            matchupId: m.id,
            teeTime: m.teeTime,
          });
        }
      }

      if (p.guestId) {
        const prior = guestSeen.get(p.guestId);
        if (prior) {
          conflicts.push({
            code: "duplicate_guest",
            message: `A guest golfer is already scheduled at ${prior.teeTime}.`,
            guestId: p.guestId,
            matchupIds: [prior.matchupId, m.id],
          });
        } else {
          guestSeen.set(p.guestId, {
            matchupId: m.id,
            teeTime: m.teeTime,
          });
        }
      }
    }

    // Same golfer as regular and substitute in same week already covered by golferSeen.
    // Capacity: count distinct participants in the matchup.
    if (m.participants.length > m.capacity) {
      conflicts.push({
        code: "capacity_exceeded",
        message: `Matchup at ${m.teeTime} has ${m.participants.length} golfers but capacity is ${m.capacity}.`,
        matchupIds: [m.id],
      });
    }
  }

  return conflicts;
}

/**
 * Detect golfers who belong to more than one selected partnership —
 * scheduling those partnerships together is impossible without a conflict.
 */
export function findOverlappingPartnershipGolfers(
  partnershipMembers: Map<string, string[]>
): Array<{ golferId: string; partnershipIds: string[] }> {
  const ownership = new Map<string, string[]>();
  for (const [partnershipId, golferIds] of partnershipMembers) {
    for (const gid of golferIds) {
      const list = ownership.get(gid) ?? [];
      list.push(partnershipId);
      ownership.set(gid, list);
    }
  }
  const overlaps: Array<{ golferId: string; partnershipIds: string[] }> = [];
  for (const [golferId, partnershipIds] of ownership) {
    if (partnershipIds.length > 1) {
      overlaps.push({ golferId, partnershipIds });
    }
  }
  return overlaps;
}
