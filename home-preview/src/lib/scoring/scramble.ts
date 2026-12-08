import {
  netStrokesForHole,
  strokesReceivedOnHole,
} from "@/lib/scoring/handicaps";
import type { HoleSetup, HoleScoreInput } from "@/lib/scoring/types";
import type { TournamentFormat } from "@/lib/tournaments/types";

const SCRAMBLE_SIZES: Record<string, number> = {
  scramble_2: 2,
  scramble_3: 3,
  scramble_4: 4,
};

/**
 * Scramble: one shared team score per hole.
 * Team scores must NOT count toward individual handicap histories.
 */
export function scoreScrambleRound(options: {
  format: Extract<
    TournamentFormat,
    "scramble_2" | "scramble_3" | "scramble_4"
  >;
  holeSetup: HoleSetup[];
  /** One gross score per hole for the team */
  teamScores: HoleScoreInput[];
  teamPlayingHandicap: number | null;
  netEnabled: boolean;
  memberCount: number;
}): {
  holes: Array<{
    hole_number: number;
    par: number;
    gross: number | null;
    net: number | null;
    strokes_received: number;
    recorded: boolean;
  }>;
  teamGrossTotal: number | null;
  teamNetTotal: number | null;
  holesCompleted: number;
  holesInRound: number;
  complete: boolean;
  countsForIndividualHandicap: false;
} {
  const expected = SCRAMBLE_SIZES[options.format];
  if (options.memberCount !== expected) {
    throw new Error(
      `${options.format} requires exactly ${expected} golfers on the team.`
    );
  }

  const scoreByHole = new Map(
    options.teamScores.map((s) => [s.hole_number, s] as const)
  );
  const holesInRound = options.holeSetup.length;
  const holes = [];
  let grossTotal = 0;
  let netTotal = 0;
  let holesCompleted = 0;
  let complete = true;

  for (const setup of [...options.holeSetup].sort(
    (a, b) => a.hole_number - b.hole_number
  )) {
    const raw = scoreByHole.get(setup.hole_number);
    const recorded =
      raw != null &&
      raw.gross != null &&
      Number.isFinite(raw.gross) &&
      raw.gross > 0;

    if (!recorded) {
      complete = false;
      holes.push({
        hole_number: setup.hole_number,
        par: setup.par,
        gross: null,
        net: null,
        strokes_received: 0,
        recorded: false,
      });
      continue;
    }

    const gross = Number(raw!.gross);
    holesCompleted += 1;
    grossTotal += gross;

    const netOk =
      options.netEnabled && options.teamPlayingHandicap != null;
    const strokes = netOk
      ? strokesReceivedOnHole(
          options.teamPlayingHandicap!,
          setup.stroke_index,
          holesInRound
        )
      : 0;
    const net = netOk
      ? netStrokesForHole(
          gross,
          options.teamPlayingHandicap!,
          setup.stroke_index,
          holesInRound
        )
      : null;
    if (net != null) netTotal += net;

    holes.push({
      hole_number: setup.hole_number,
      par: setup.par,
      gross,
      net,
      strokes_received: strokes,
      recorded: true,
    });
  }

  return {
    holes,
    teamGrossTotal: holesCompleted > 0 ? grossTotal : null,
    teamNetTotal:
      options.netEnabled &&
      options.teamPlayingHandicap != null &&
      holesCompleted > 0
        ? netTotal
        : null,
    holesCompleted,
    holesInRound,
    complete: complete && holesCompleted === holesInRound,
    countsForIndividualHandicap: false,
  };
}
