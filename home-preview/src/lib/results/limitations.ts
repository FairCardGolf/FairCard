export const SEASON_POINTS_LIMITATION =
  "Configurable league place-point standings (wins/losses, place points, dropped weeks, and season champions) are not implemented in FairCard yet. Scorecard stroke or Stableford totals must not be treated as official season points.";

export const SKINS_LIMITATION =
  "Skins tracking may be enabled on a competition, but automated skins results and payouts are not calculated yet.";

export const PAYOUTS_LIMITATION =
  "Prize payout tracking flags may exist on tournaments, but calculated payout amounts and distribution records are not implemented. FairCard never invents prize amounts or moves money.";

export const CORRECTIONS_LIMITATION =
  "Finalized historical score corrections remain locked until the centralized recalculation, handicap rebuild, result-versioning, and payout-review workflow is fully tested. Use Live Scoring for non-finalized scorecards.";

export const RESULT_VERSION_NOTE =
  "Authoritative boards are built from locked scorecards and the shared scoring engine. Persistent competition_result_versions snapshots are prepared in the database and will be written as finalization/correction flows complete.";
