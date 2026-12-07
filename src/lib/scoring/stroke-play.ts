import {
  netStrokesForHole,
  strokesReceivedOnHole,
} from "@/lib/scoring/handicaps";
import type { HoleSetup, HoleScoreInput } from "@/lib/scoring/types";

export type StrokePlayHoleResult = {
  hole_number: number;
  par: number;
  stroke_index: number;
  gross: number | null;
  net: number | null;
  strokes_received: number;
  to_par_gross: number | null;
  to_par_net: number | null;
  recorded: boolean;
};

export type StrokePlayRoundResult = {
  holes: StrokePlayHoleResult[];
  grossTotal: number | null;
  netTotal: number | null;
  holesCompleted: number;
  holesInRound: number;
  complete: boolean;
  toParGross: number | null;
  toParNet: number | null;
};

/**
 * Individual stroke play: sum gross / net hole scores.
 * Incomplete cards return partial totals with complete=false.
 */
export function scoreStrokePlayRound(options: {
  holeSetup: HoleSetup[];
  scores: HoleScoreInput[];
  playingHandicap: number | null;
  netEnabled: boolean;
}): StrokePlayRoundResult {
  const scoreByHole = new Map(
    options.scores.map((s) => [s.hole_number, s] as const)
  );
  const holesInRound = options.holeSetup.length;
  const ordered = [...options.holeSetup].sort(
    (a, b) => a.hole_number - b.hole_number
  );

  const holes: StrokePlayHoleResult[] = [];
  let grossTotal = 0;
  let netTotal = 0;
  let parPlayed = 0;
  let holesCompleted = 0;
  let allRecorded = true;

  for (const setup of ordered) {
    const raw = scoreByHole.get(setup.hole_number);
    const recorded =
      raw != null &&
      raw.gross != null &&
      Number.isFinite(raw.gross) &&
      raw.gross > 0 &&
      !raw.picked_up;

    if (!recorded) {
      allRecorded = false;
      holes.push({
        hole_number: setup.hole_number,
        par: setup.par,
        stroke_index: setup.stroke_index,
        gross: null,
        net: null,
        strokes_received: 0,
        to_par_gross: null,
        to_par_net: null,
        recorded: false,
      });
      continue;
    }

    const gross = Number(raw!.gross);
    holesCompleted += 1;
    grossTotal += gross;
    parPlayed += setup.par;

    const netOk =
      options.netEnabled && options.playingHandicap != null;
    const strokes = netOk
      ? strokesReceivedOnHole(
          options.playingHandicap!,
          setup.stroke_index,
          holesInRound
        )
      : 0;
    const net = netOk
      ? netStrokesForHole(
          gross,
          options.playingHandicap!,
          setup.stroke_index,
          holesInRound
        )
      : null;

    if (net != null) netTotal += net;

    holes.push({
      hole_number: setup.hole_number,
      par: setup.par,
      stroke_index: setup.stroke_index,
      gross,
      net,
      strokes_received: strokes,
      to_par_gross: gross - setup.par,
      to_par_net: net != null ? net - setup.par : null,
      recorded: true,
    });
  }

  return {
    holes,
    grossTotal: holesCompleted > 0 ? grossTotal : null,
    netTotal:
      options.netEnabled && options.playingHandicap != null && holesCompleted > 0
        ? netTotal
        : null,
    holesCompleted,
    holesInRound,
    complete: allRecorded && holesCompleted === holesInRound,
    toParGross: holesCompleted > 0 ? grossTotal - parPlayed : null,
    toParNet:
      options.netEnabled && options.playingHandicap != null && holesCompleted > 0
        ? netTotal - parPlayed
        : null,
  };
}

/** Rank entries: lowest applicable score wins. */
export function rankStrokePlay(
  entries: Array<{
    id: string;
    grossTotal: number | null;
    netTotal: number | null;
    basis: "gross" | "net";
  }>
): Array<{ id: string; rank: number; tied: boolean; score: number | null }> {
  const scored = entries.map((e) => ({
    id: e.id,
    score: e.basis === "net" ? e.netTotal : e.grossTotal,
  }));

  const ordered = [...scored].sort((a, b) => {
    if (a.score == null && b.score == null) return a.id.localeCompare(b.id);
    if (a.score == null) return 1;
    if (b.score == null) return -1;
    if (a.score !== b.score) return a.score - b.score;
    return a.id.localeCompare(b.id);
  });

  const result: Array<{
    id: string;
    rank: number;
    tied: boolean;
    score: number | null;
  }> = [];
  let i = 0;
  while (i < ordered.length) {
    const score = ordered[i].score;
    let j = i + 1;
    while (j < ordered.length && ordered[j].score === score) j += 1;
    const rank = score == null ? 0 : i + 1;
    const tied = score != null && j - i > 1;
    for (let k = i; k < j; k += 1) {
      result.push({ id: ordered[k].id, rank, tied, score });
    }
    i = j;
  }
  return result;
}
