import { netStrokesForHole } from "@/lib/scoring/handicaps";
import {
  DEFAULT_STABLEFORD_POINTS,
  type HoleSetup,
  type HoleScoreInput,
  type StablefordPointsTable,
} from "@/lib/scoring/types";

export function stablefordPointsForScore(
  strokesVsTarget: number,
  table: StablefordPointsTable = DEFAULT_STABLEFORD_POINTS
): number {
  if (strokesVsTarget <= -4) return table.four_under;
  if (strokesVsTarget === -3) return table.albatross;
  if (strokesVsTarget === -2) return table.eagle;
  if (strokesVsTarget === -1) return table.birdie;
  if (strokesVsTarget === 0) return table.par;
  if (strokesVsTarget === 1) return table.bogey;
  return table.double_bogey_or_worse;
}

/**
 * Stableford: points from strokes relative to target (par default).
 * Highest points wins. Picked-up holes award 0 without recording a stroke total.
 */
export function scoreStablefordRound(options: {
  holeSetup: HoleSetup[];
  scores: HoleScoreInput[];
  playingHandicap: number | null;
  netEnabled: boolean;
  /** gross uses raw strokes vs par; net uses net strokes vs par */
  basis: "gross" | "net";
  pointsTable?: StablefordPointsTable;
}): {
  holes: Array<{
    hole_number: number;
    par: number;
    gross: number | null;
    net: number | null;
    points: number;
    picked_up: boolean;
    recorded: boolean;
  }>;
  pointsTotal: number;
  grossTotal: number | null;
  netTotal: number | null;
  holesCompleted: number;
  holesInRound: number;
  complete: boolean;
} {
  const table = options.pointsTable ?? DEFAULT_STABLEFORD_POINTS;
  const scoreByHole = new Map(
    options.scores.map((s) => [s.hole_number, s] as const)
  );
  const holesInRound = options.holeSetup.length;
  const holes = [];
  let pointsTotal = 0;
  let grossTotal = 0;
  let netTotal = 0;
  let grossHoles = 0;
  let holesCompleted = 0;
  let complete = true;

  for (const setup of [...options.holeSetup].sort(
    (a, b) => a.hole_number - b.hole_number
  )) {
    const raw = scoreByHole.get(setup.hole_number);
    const pickedUp = Boolean(raw?.picked_up);
    const hasGross =
      raw != null &&
      raw.gross != null &&
      Number.isFinite(raw.gross) &&
      raw.gross > 0;

    if (!hasGross && !pickedUp) {
      complete = false;
      holes.push({
        hole_number: setup.hole_number,
        par: setup.par,
        gross: null,
        net: null,
        points: 0,
        picked_up: false,
        recorded: false,
      });
      continue;
    }

    holesCompleted += 1;

    if (pickedUp && !hasGross) {
      pointsTotal += table.double_bogey_or_worse;
      holes.push({
        hole_number: setup.hole_number,
        par: setup.par,
        gross: null,
        net: null,
        points: table.double_bogey_or_worse,
        picked_up: true,
        recorded: true,
      });
      continue;
    }

    const gross = Number(raw!.gross);
    grossHoles += 1;
    grossTotal += gross;

    const netOk =
      options.netEnabled && options.playingHandicap != null;
    const net = netOk
      ? netStrokesForHole(
          gross,
          options.playingHandicap!,
          setup.stroke_index,
          holesInRound
        )
      : null;
    if (net != null) netTotal += net;

    const scoringStrokes =
      options.basis === "net" && net != null ? net : gross;
    const vsTarget = scoringStrokes - setup.par;
    const points = stablefordPointsForScore(vsTarget, table);
    pointsTotal += points;

    holes.push({
      hole_number: setup.hole_number,
      par: setup.par,
      gross,
      net,
      points,
      picked_up: pickedUp,
      recorded: true,
    });
  }

  return {
    holes,
    pointsTotal,
    grossTotal: grossHoles > 0 ? grossTotal : null,
    netTotal:
      options.netEnabled && options.playingHandicap != null && grossHoles > 0
        ? netTotal
        : null,
    holesCompleted,
    holesInRound,
    complete: complete && holesCompleted === holesInRound,
  };
}

export function rankStableford(
  entries: Array<{ id: string; pointsTotal: number | null }>
): Array<{ id: string; rank: number; tied: boolean; points: number | null }> {
  const ordered = [...entries].sort((a, b) => {
    if (a.pointsTotal == null && b.pointsTotal == null)
      return a.id.localeCompare(b.id);
    if (a.pointsTotal == null) return 1;
    if (b.pointsTotal == null) return -1;
    if (a.pointsTotal !== b.pointsTotal) return b.pointsTotal - a.pointsTotal;
    return a.id.localeCompare(b.id);
  });

  const result: Array<{
    id: string;
    rank: number;
    tied: boolean;
    points: number | null;
  }> = [];
  let i = 0;
  while (i < ordered.length) {
    const pts = ordered[i].pointsTotal;
    let j = i + 1;
    while (j < ordered.length && ordered[j].pointsTotal === pts) j += 1;
    const rank = pts == null ? 0 : i + 1;
    const tied = pts != null && j - i > 1;
    for (let k = i; k < j; k += 1) {
      result.push({ id: ordered[k].id, rank, tied, points: pts });
    }
    i = j;
  }
  return result;
}
