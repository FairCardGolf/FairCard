export const SEASON_POINTS_LIMITATION =
  "Configurable league place-point standings (wins/losses, place points, dropped weeks, and season champions) are not implemented in FairCard yet. Scorecard stroke or Stableford totals must not be treated as official season points.";

export const SKINS_LIMITATION =
  "Skins tracking may be enabled on a competition, but automated skins results and payouts are not calculated yet.";

export const PAYOUTS_LIMITATION =
  "Prize payout tracking flags may exist on tournaments, but calculated payout amounts and distribution records are not implemented. FairCard never invents prize amounts or moves money.";

export const CORRECTIONS_LIMITATION =
  "Retroactive substitute corrections void incorrectly attributed golf_rounds, recreate correctly attributed rounds, recalculate FairCard Handicaps chronologically, and append competition_result_versions. Active competition handicap snapshots are never rewritten. Payout recalculation is still not implemented.";

export const RESULT_VERSION_NOTE =
  "Authoritative boards are built from locked scorecards and the shared scoring engine. Retroactive corrections append competition_result_versions snapshots (max version_number is current).";
