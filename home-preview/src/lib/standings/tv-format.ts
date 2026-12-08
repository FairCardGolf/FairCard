/** Television leaderboard display helpers — formatting only, no scoring math. */

export type TvDisplayBadge = "LIVE" | "FINAL RESULTS" | "UPCOMING" | "STANDINGS";

export function formatTiedPosition(rank: number, tied: boolean): string {
  if (!rank || rank < 1) return "—";
  return tied ? `T${rank}` : String(rank);
}

/** Golf leaderboard thru: F when round complete, else holes played, else dash. */
export function formatThru(
  holesCompleted: number,
  complete: boolean,
  expectedHoles = 18
): string {
  if (complete || (holesCompleted > 0 && holesCompleted >= expectedHoles)) {
    return "F";
  }
  if (holesCompleted <= 0) return "—";
  return String(holesCompleted);
}

/** Relative-to-par display: E, negative under, positive over; never invent 0 for missing. */
export function formatToPar(toPar: number | null | undefined): string {
  if (toPar == null || Number.isNaN(toPar)) return "—";
  if (toPar === 0) return "E";
  if (toPar > 0) return `+${toPar}`;
  return String(toPar);
}

export function toParTone(
  toPar: number | null | undefined
): "under" | "even" | "over" | "empty" {
  if (toPar == null || Number.isNaN(toPar)) return "empty";
  if (toPar < 0) return "under";
  if (toPar === 0) return "even";
  return "over";
}

export function formatStrokeTotal(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return String(value);
}

export function formatPoints(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return String(value);
}

/**
 * LIVE only when a round/event is actively being scored — not merely because
 * a league season or tournament record is marked active.
 */
export function resolveTvDisplayBadge(input: {
  competitionFinalized: boolean;
  competitionStatus: string;
  roundInProgress: boolean;
  hasInProgressScorecards: boolean;
  hasAnyScores: boolean;
  eventStatus?: string | null;
}): TvDisplayBadge {
  if (
    input.competitionFinalized ||
    input.competitionStatus === "completed" ||
    input.eventStatus === "completed"
  ) {
    return "FINAL RESULTS";
  }

  if (input.roundInProgress || input.hasInProgressScorecards) {
    return "LIVE";
  }

  if (
    input.competitionStatus === "upcoming" ||
    input.competitionStatus === "draft" ||
    input.eventStatus === "scheduled"
  ) {
    if (!input.hasAnyScores) return "UPCOMING";
  }

  if (
    input.competitionStatus === "upcoming" ||
    (!input.hasAnyScores && input.competitionStatus !== "active")
  ) {
    return "UPCOMING";
  }

  return "STANDINGS";
}

/** Approximate to-par from course par when hole-by-hole sums are unavailable. */
export function approximateToPar(
  gross: number | null | undefined,
  holesCompleted: number,
  coursePar: number | null | undefined,
  courseHoles = 18
): number | null {
  if (gross == null || holesCompleted <= 0 || coursePar == null || coursePar <= 0) {
    return null;
  }
  const holes = Math.max(1, courseHoles);
  const parPlayed = (coursePar / holes) * holesCompleted;
  return Math.round(gross - parPlayed);
}
