import { strokesReceivedOnHole } from "@/lib/scoring/handicaps";
import type {
  HoleSetup,
  HoleScoreInput,
  MatchHoleResult,
  MatchStatus,
} from "@/lib/scoring/types";

export type MatchPlayHoleDetail = {
  hole_number: number;
  par: number;
  stroke_index: number;
  aGross: number | null;
  bGross: number | null;
  aNet: number | null;
  bNet: number | null;
  aStrokesReceived: number;
  bStrokesReceived: number;
  result: MatchHoleResult;
  conceded: boolean;
};

export type MatchPlayResult = {
  holes: MatchPlayHoleDetail[];
  status: MatchStatus;
  holesPlayed: number;
  holesRemaining: number;
  aHolesWon: number;
  bHolesWon: number;
  halves: number;
  decided: boolean;
};

function holeOutcome(
  aNet: number | null,
  bNet: number | null,
  concededBy: "a" | "b" | null
): MatchHoleResult {
  if (concededBy === "a") return "conceded_loss";
  if (concededBy === "b") return "conceded_win";
  if (aNet == null || bNet == null) return "not_played";
  if (aNet < bNet) return "win";
  if (aNet > bNet) return "loss";
  return "halve";
}

function buildStatus(
  aWon: number,
  bWon: number,
  holesPlayed: number,
  holesInRound: number,
  allowTieAfterRegulation: boolean
): MatchStatus {
  const remaining = holesInRound - holesPlayed;
  const diff = aWon - bWon;

  if (diff > 0 && diff > remaining) {
    return {
      kind: "decided",
      winner: "a",
      up: diff,
      remaining,
      label: remaining === 0 ? `${diff} Up` : `${diff} & ${remaining}`,
    };
  }
  if (diff < 0 && Math.abs(diff) > remaining) {
    return {
      kind: "decided",
      winner: "b",
      up: Math.abs(diff),
      remaining,
      label:
        remaining === 0
          ? `${Math.abs(diff)} Up`
          : `${Math.abs(diff)} & ${remaining}`,
    };
  }

  if (remaining === 0) {
    if (diff === 0) {
      return allowTieAfterRegulation
        ? { kind: "tied_after_regulation" }
        : { kind: "all_square" };
    }
    return {
      kind: "decided",
      winner: diff > 0 ? "a" : "b",
      up: Math.abs(diff),
      remaining: 0,
      label: `${Math.abs(diff)} Up`,
    };
  }

  if (diff === 0) return { kind: "all_square" };

  if (Math.abs(diff) === remaining) {
    return { kind: "dormie", leader: diff > 0 ? "a" : "b" };
  }

  return {
    kind: "up",
    holes: Math.abs(diff),
    leader: diff > 0 ? "a" : "b",
  };
}

/**
 * Individual match play. Does not rank by total strokes.
 * Net match play applies stroke difference via playing handicaps
 * and stroke indexes. Supports concessions and early mathematical decisions (e.g. 3 & 2).
 */
export function scoreMatchPlay(options: {
  holeSetup: HoleSetup[];
  playerA: {
    scores: HoleScoreInput[];
    playingHandicap: number;
  };
  playerB: {
    scores: HoleScoreInput[];
    playingHandicap: number;
  };
  /** gross ignores handicaps; net applies stroke allocation */
  basis: "gross" | "net";
  /** When true, unfinished regulation with equal holes ends as tied_after_regulation */
  allowTieAfterRegulation?: boolean;
  /** Match already conceded entirely */
  matchConcededBy?: "a" | "b" | null;
}): MatchPlayResult {
  const holesInRound = options.holeSetup.length;
  const aByHole = new Map(
    options.playerA.scores.map((s) => [s.hole_number, s] as const)
  );
  const bByHole = new Map(
    options.playerB.scores.map((s) => [s.hole_number, s] as const)
  );

  // Stroke difference: higher PH receives the difference
  const diff = options.playerA.playingHandicap - options.playerB.playingHandicap;
  const aExtra = options.basis === "net" ? Math.max(0, diff) : 0;
  const bExtra = options.basis === "net" ? Math.max(0, -diff) : 0;

  if (options.matchConcededBy === "a") {
    return {
      holes: [],
      status: {
        kind: "decided",
        winner: "b",
        up: 1,
        remaining: holesInRound,
        label: "Conceded",
      },
      holesPlayed: 0,
      holesRemaining: holesInRound,
      aHolesWon: 0,
      bHolesWon: 1,
      halves: 0,
      decided: true,
    };
  }
  if (options.matchConcededBy === "b") {
    return {
      holes: [],
      status: {
        kind: "decided",
        winner: "a",
        up: 1,
        remaining: holesInRound,
        label: "Conceded",
      },
      holesPlayed: 0,
      holesRemaining: holesInRound,
      aHolesWon: 1,
      bHolesWon: 0,
      halves: 0,
      decided: true,
    };
  }

  const holes: MatchPlayHoleDetail[] = [];
  let aWon = 0;
  let bWon = 0;
  let halves = 0;
  let holesPlayed = 0;

  for (const setup of [...options.holeSetup].sort(
    (a, b) => a.hole_number - b.hole_number
  )) {
    // Stop recording competitive holes after match decided
    const provisional = buildStatus(
      aWon,
      bWon,
      holesPlayed,
      holesInRound,
      options.allowTieAfterRegulation ?? true
    );
    if (provisional.kind === "decided") {
      break;
    }

    const aRaw = aByHole.get(setup.hole_number);
    const bRaw = bByHole.get(setup.hole_number);

    const aConceded = Boolean(aRaw?.conceded);
    const bConceded = Boolean(bRaw?.conceded);
    const concededBy: "a" | "b" | null = aConceded
      ? "a"
      : bConceded
        ? "b"
        : null;

    const aStrokes =
      options.basis === "net"
        ? strokesReceivedOnHole(aExtra, setup.stroke_index, holesInRound)
        : 0;
    const bStrokes =
      options.basis === "net"
        ? strokesReceivedOnHole(bExtra, setup.stroke_index, holesInRound)
        : 0;

    const aGross =
      aRaw?.gross != null && Number.isFinite(aRaw.gross) ? aRaw.gross : null;
    const bGross =
      bRaw?.gross != null && Number.isFinite(bRaw.gross) ? bRaw.gross : null;

    const aNet = aGross != null ? aGross - aStrokes : null;
    const bNet = bGross != null ? bGross - bStrokes : null;

    const result = holeOutcome(aNet, bNet, concededBy);
    if (result === "not_played") {
      holes.push({
        hole_number: setup.hole_number,
        par: setup.par,
        stroke_index: setup.stroke_index,
        aGross,
        bGross,
        aNet,
        bNet,
        aStrokesReceived: aStrokes,
        bStrokesReceived: bStrokes,
        result,
        conceded: false,
      });
      // Leave remaining holes unplayed — do not count as played
      break;
    }

    holesPlayed += 1;
    if (result === "win" || result === "conceded_win") aWon += 1;
    else if (result === "loss" || result === "conceded_loss") bWon += 1;
    else halves += 1;

    holes.push({
      hole_number: setup.hole_number,
      par: setup.par,
      stroke_index: setup.stroke_index,
      aGross,
      bGross,
      aNet,
      bNet,
      aStrokesReceived: aStrokes,
      bStrokesReceived: bStrokes,
      result,
      conceded: concededBy != null,
    });
  }

  const status = buildStatus(
    aWon,
    bWon,
    holesPlayed,
    holesInRound,
    options.allowTieAfterRegulation ?? true
  );

  return {
    holes,
    status,
    holesPlayed,
    holesRemaining: holesInRound - holesPlayed,
    aHolesWon: aWon,
    bHolesWon: bWon,
    halves,
    decided: status.kind === "decided",
  };
}

export function formatMatchStatus(status: MatchStatus): string {
  switch (status.kind) {
    case "all_square":
      return "All Square";
    case "up":
      return status.holes === 1
        ? `${status.leader.toUpperCase()} 1 Up`
        : `${status.leader.toUpperCase()} ${status.holes} Up`;
    case "dormie":
      return `Dormie — ${status.leader.toUpperCase()}`;
    case "decided":
      return status.label === "Conceded"
        ? `Won by ${status.winner.toUpperCase()} (conceded)`
        : `${status.winner.toUpperCase()} wins ${status.label}`;
    case "tied_after_regulation":
      return "Tied";
  }
}
