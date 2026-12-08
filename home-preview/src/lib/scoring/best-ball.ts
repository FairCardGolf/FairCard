import { scoreStrokePlayRound } from "@/lib/scoring/stroke-play";
import type { HoleSetup, HoleScoreInput } from "@/lib/scoring/types";

export type BestBallHoleResult = {
  hole_number: number;
  par: number;
  playerScores: Array<{
    golferId: string;
    gross: number | null;
    net: number | null;
    used: boolean;
  }>;
  teamGross: number | null;
  teamNet: number | null;
};

export type BestBallRoundResult = {
  holes: BestBallHoleResult[];
  teamGrossTotal: number | null;
  teamNetTotal: number | null;
  holesCompleted: number;
  holesInRound: number;
  complete: boolean;
  individual: Record<
    string,
    ReturnType<typeof scoreStrokePlayRound>
  >;
};

/**
 * Two-person best ball: each player plays own ball; team takes
 * the lower eligible gross or net score per hole.
 * Individual scores are preserved separately from team scores.
 */
export function scoreBestBallRound(options: {
  holeSetup: HoleSetup[];
  players: Array<{
    golferId: string;
    scores: HoleScoreInput[];
    playingHandicap: number | null;
  }>;
  netEnabled: boolean;
  /** Which score to use for team hole selection */
  holeBasis: "gross" | "net";
}): BestBallRoundResult {
  if (options.players.length !== 2) {
    throw new Error("Two-person best ball requires exactly two players.");
  }

  const individual: Record<string, ReturnType<typeof scoreStrokePlayRound>> =
    {};
  for (const p of options.players) {
    individual[p.golferId] = scoreStrokePlayRound({
      holeSetup: options.holeSetup,
      scores: p.scores,
      playingHandicap: p.playingHandicap,
      netEnabled: options.netEnabled,
    });
  }

  const holes: BestBallHoleResult[] = [];
  let teamGrossTotal = 0;
  let teamNetTotal = 0;
  let holesCompleted = 0;
  let complete = true;

  for (const setup of [...options.holeSetup].sort(
    (a, b) => a.hole_number - b.hole_number
  )) {
    const playerScores = options.players.map((p) => {
      const hole = individual[p.golferId].holes.find(
        (h) => h.hole_number === setup.hole_number
      );
      return {
        golferId: p.golferId,
        gross: hole?.gross ?? null,
        net: hole?.net ?? null,
        used: false,
      };
    });

    const eligible = playerScores.filter((p) =>
      options.holeBasis === "net" ? p.net != null : p.gross != null
    );

    if (eligible.length === 0) {
      complete = false;
      holes.push({
        hole_number: setup.hole_number,
        par: setup.par,
        playerScores,
        teamGross: null,
        teamNet: null,
      });
      continue;
    }

    eligible.sort((a, b) => {
      const av = options.holeBasis === "net" ? a.net! : a.gross!;
      const bv = options.holeBasis === "net" ? b.net! : b.gross!;
      return av - bv;
    });
    const best = eligible[0];
    const chosen = playerScores.find((p) => p.golferId === best.golferId)!;
    chosen.used = true;

    holesCompleted += 1;
    const teamGross = best.gross;
    const teamNet = best.net;
    if (teamGross != null) teamGrossTotal += teamGross;
    if (teamNet != null) teamNetTotal += teamNet;

    holes.push({
      hole_number: setup.hole_number,
      par: setup.par,
      playerScores,
      teamGross,
      teamNet,
    });
  }

  return {
    holes,
    teamGrossTotal: holesCompleted > 0 ? teamGrossTotal : null,
    teamNetTotal:
      options.netEnabled && holesCompleted > 0 ? teamNetTotal : null,
    holesCompleted,
    holesInRound: options.holeSetup.length,
    complete: complete && holesCompleted === options.holeSetup.length,
    individual,
  };
}
