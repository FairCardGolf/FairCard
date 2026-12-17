/**
 * Combined two-person team match-play points engine.
 *
 * Deterministic, pure functions — no DB access.
 *
 * Extra-hole-point rule when combined handicap difference > 9 is configurable:
 * - "strokes_only": extra strokes beyond 9 are applied on hardest holes; still
 *   one match point per hole.
 * - "extra_hole_points": in addition to those strokes, the N hardest applicable
 *   holes award 2 points to the winner (or 1 each on a tie of that hole's
 *   point pool). Receiving two strokes does NOT by itself mean two points
 *   unless this rule is selected.
 */
export type ExtraHolePointsRule = "strokes_only" | "extra_hole_points";

export type HoleStrokeIndex = {
  /** 1..N scoring hole order for the played nine */
  holeNumber: number;
  /** Relative difficulty rank 1 = hardest on this nine */
  strokeIndex: number;
  par: number;
};

export type TeamHoleGross = {
  golfer1: number;
  golfer2: number;
};

export type MatchPlayInput = {
  teamAPlayingHandicaps: [number, number];
  teamBPlayingHandicaps: [number, number];
  holes: HoleStrokeIndex[];
  /** Gross hole scores keyed by holeNumber */
  teamAGross: Record<number, TeamHoleGross>;
  teamBGross: Record<number, TeamHoleGross>;
  extraHolePointsRule: ExtraHolePointsRule;
};

export type HolePointsResult = {
  holeNumber: number;
  strokeIndex: number;
  strokesToA: number;
  strokesToB: number;
  teamAGrossCombined: number;
  teamBGrossCombined: number;
  teamAAdjusted: number;
  teamBAdjusted: number;
  pointPool: number;
  pointsA: number;
  pointsB: number;
  winner: "a" | "b" | "tie";
};

export type MatchPlayResult = {
  combinedHandicapA: number;
  combinedHandicapB: number;
  handicapDifference: number;
  higherTeam: "a" | "b" | "tie";
  holes: HolePointsResult[];
  holePointsA: number;
  holePointsB: number;
  overallPointsA: number;
  overallPointsB: number;
  totalPointsA: number;
  totalPointsB: number;
  teamANetTotal: number;
  teamBNetTotal: number;
};

function combined(hcps: [number, number]): number {
  return hcps[0] + hcps[1];
}

/**
 * Allocate N strokes across holes ordered by stroke index (1 = hardest).
 * When N > holeCount, wrap and stack additional strokes on the hardest holes.
 */
export function allocateStrokes(
  strokeCount: number,
  holes: HoleStrokeIndex[]
): Map<number, number> {
  const byHardest = [...holes].sort(
    (a, b) => a.strokeIndex - b.strokeIndex || a.holeNumber - b.holeNumber
  );
  const map = new Map<number, number>();
  for (const h of holes) map.set(h.holeNumber, 0);
  if (strokeCount <= 0 || byHardest.length === 0) return map;
  for (let i = 0; i < strokeCount; i += 1) {
    const hole = byHardest[i % byHardest.length];
    map.set(hole.holeNumber, (map.get(hole.holeNumber) ?? 0) + 1);
  }
  return map;
}

/**
 * Holes that receive a second match-point allocation when difference > 9
 * under the extra_hole_points rule (N = difference - 9).
 */
export function extraPointHoles(
  extraCount: number,
  holes: HoleStrokeIndex[]
): Set<number> {
  const byHardest = [...holes].sort(
    (a, b) => a.strokeIndex - b.strokeIndex || a.holeNumber - b.holeNumber
  );
  const set = new Set<number>();
  for (let i = 0; i < Math.min(extraCount, byHardest.length); i += 1) {
    set.add(byHardest[i].holeNumber);
  }
  return set;
}

export function scoreCombinedTeamMatchPlay(
  input: MatchPlayInput
): MatchPlayResult {
  const holes = [...input.holes].sort((a, b) => a.holeNumber - b.holeNumber);
  if (holes.length === 0) {
    throw new Error("Match play requires hole stroke indexes.");
  }

  const combinedA = combined(input.teamAPlayingHandicaps);
  const combinedB = combined(input.teamBPlayingHandicaps);
  const diff = Math.abs(combinedA - combinedB);
  const higherTeam: "a" | "b" | "tie" =
    combinedA === combinedB ? "tie" : combinedA > combinedB ? "a" : "b";

  const strokesForHigher = allocateStrokes(diff, holes);
  const extraCount = Math.max(0, diff - holes.length);
  const twoPointHoles =
    input.extraHolePointsRule === "extra_hole_points" && extraCount > 0
      ? extraPointHoles(extraCount, holes)
      : new Set<number>();

  const holeResults: HolePointsResult[] = [];
  let holePointsA = 0;
  let holePointsB = 0;
  let teamANetTotal = 0;
  let teamBNetTotal = 0;

  for (const hole of holes) {
    const aGross = input.teamAGross[hole.holeNumber];
    const bGross = input.teamBGross[hole.holeNumber];
    if (!aGross || !bGross) {
      throw new Error(`Missing gross scores for hole ${hole.holeNumber}.`);
    }
    const teamAGrossCombined = aGross.golfer1 + aGross.golfer2;
    const teamBGrossCombined = bGross.golfer1 + bGross.golfer2;
    const strokeAlloc = strokesForHigher.get(hole.holeNumber) ?? 0;
    const strokesToA = higherTeam === "a" ? strokeAlloc : 0;
    const strokesToB = higherTeam === "b" ? strokeAlloc : 0;
    const teamAAdjusted = teamAGrossCombined - strokesToA;
    const teamBAdjusted = teamBGrossCombined - strokesToB;
    teamANetTotal += teamAAdjusted;
    teamBNetTotal += teamBAdjusted;

    const pointPool = twoPointHoles.has(hole.holeNumber) ? 2 : 1;
    let pointsA = 0;
    let pointsB = 0;
    let winner: "a" | "b" | "tie" = "tie";
    if (teamAAdjusted < teamBAdjusted) {
      pointsA = pointPool;
      winner = "a";
    } else if (teamBAdjusted < teamAAdjusted) {
      pointsB = pointPool;
      winner = "b";
    } else {
      pointsA = pointPool / 2;
      pointsB = pointPool / 2;
      winner = "tie";
    }
    holePointsA += pointsA;
    holePointsB += pointsB;
    holeResults.push({
      holeNumber: hole.holeNumber,
      strokeIndex: hole.strokeIndex,
      strokesToA,
      strokesToB,
      teamAGrossCombined,
      teamBGrossCombined,
      teamAAdjusted,
      teamBAdjusted,
      pointPool,
      pointsA,
      pointsB,
      winner,
    });
  }

  let overallPointsA = 0;
  let overallPointsB = 0;
  if (teamANetTotal < teamBNetTotal) overallPointsA = 1;
  else if (teamBNetTotal < teamANetTotal) overallPointsB = 1;
  else {
    overallPointsA = 0.5;
    overallPointsB = 0.5;
  }

  return {
    combinedHandicapA: combinedA,
    combinedHandicapB: combinedB,
    handicapDifference: diff,
    higherTeam,
    holes: holeResults,
    holePointsA,
    holePointsB,
    overallPointsA,
    overallPointsB,
    totalPointsA: holePointsA + overallPointsA,
    totalPointsB: holePointsB + overallPointsB,
    teamANetTotal,
    teamBNetTotal,
  };
}

export type SeasonStandingRow = {
  teamId: string;
  teamName: string;
  golferNames: string[];
  matchesPlayed: number;
  wins: number;
  losses: number;
  ties: number;
  weeklyPoints: number[];
  totalPoints: number;
};

export type FinalizedMatchPoints = {
  teamAId: string;
  teamBId: string;
  pointsA: number;
  pointsB: number;
  weekNumber: number;
};

/**
 * Aggregate season standings from finalized match point rows.
 * Idempotent with respect to input set (caller must not pass duplicates).
 */
export function aggregateSeasonStandings(
  teams: Array<{ id: string; name: string; golferNames: string[] }>,
  matches: FinalizedMatchPoints[],
  weekCount: number
): SeasonStandingRow[] {
  const rows = new Map<string, SeasonStandingRow>();
  for (const t of teams) {
    rows.set(t.id, {
      teamId: t.id,
      teamName: t.name,
      golferNames: t.golferNames,
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      weeklyPoints: Array.from({ length: weekCount }, () => 0),
      totalPoints: 0,
    });
  }

  for (const m of matches) {
    const a = rows.get(m.teamAId);
    const b = rows.get(m.teamBId);
    if (!a || !b) continue;
    const weekIdx = Math.max(0, Math.min(weekCount - 1, m.weekNumber - 1));
    a.matchesPlayed += 1;
    b.matchesPlayed += 1;
    a.weeklyPoints[weekIdx] += m.pointsA;
    b.weeklyPoints[weekIdx] += m.pointsB;
    a.totalPoints += m.pointsA;
    b.totalPoints += m.pointsB;
    if (m.pointsA > m.pointsB) {
      a.wins += 1;
      b.losses += 1;
    } else if (m.pointsB > m.pointsA) {
      b.wins += 1;
      a.losses += 1;
    } else {
      a.ties += 1;
      b.ties += 1;
    }
  }

  return [...rows.values()].sort((x, y) => {
    if (y.totalPoints !== x.totalPoints) return y.totalPoints - x.totalPoints;
    if (y.wins !== x.wins) return y.wins - x.wins;
    return x.teamName.localeCompare(y.teamName);
  });
}
