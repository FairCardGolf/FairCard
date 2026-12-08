export * from "@/lib/scoring/format-defaults";
export * from "@/lib/scoring/handicaps";
export * from "@/lib/scoring/types";
export * from "@/lib/scoring/hole-setup";
export * from "@/lib/scoring/stroke-play";
export * from "@/lib/scoring/best-ball";
export * from "@/lib/scoring/scramble";
export * from "@/lib/scoring/stableford";
export * from "@/lib/scoring/alternate-shot";
export * from "@/lib/scoring/match-play";
export * from "@/lib/scoring/faircard-handicap";

import { getFormatCompetitionDefaults } from "@/lib/scoring/format-defaults";
import type { TournamentFormat } from "@/lib/tournaments/types";

/** Formats with a verified calculation engine and automated tests. */
export const ENGINE_SUPPORTED_FORMATS: TournamentFormat[] = [
  "stroke_play",
  "match_play",
  "best_ball_2",
  "scramble_2",
  "scramble_3",
  "scramble_4",
  "stableford",
  "alternate_shot",
];

export function engineSupportsFormat(format: TournamentFormat): boolean {
  return ENGINE_SUPPORTED_FORMATS.includes(format);
}

export function formatCountsForIndividualHandicap(
  format: TournamentFormat
): boolean {
  return getFormatCompetitionDefaults(format).scores_count_for_individual_handicap;
}
