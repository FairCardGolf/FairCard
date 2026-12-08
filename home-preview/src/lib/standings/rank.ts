import { rankStableford, rankStrokePlay } from "@/lib/scoring/index";
import type { LeaderboardRow } from "@/lib/tournaments/scoring-store";

/** Apply existing scoring-engine rankers; never invent place points. */
export function rankLeaderboardRows(
  rows: Omit<LeaderboardRow, "rank" | "tied">[],
  options: { basis: "gross" | "net" | "points" }
): LeaderboardRow[] {
  const byRank = (
    a: LeaderboardRow,
    b: LeaderboardRow,
    scoreOf: (row: LeaderboardRow) => number | null
  ) => {
    const aScore = scoreOf(a);
    const bScore = scoreOf(b);
    // Unscored rows sort after ranked competitors (engine may use rank 0).
    if (aScore == null && bScore == null) return a.name.localeCompare(b.name);
    if (aScore == null) return 1;
    if (bScore == null) return -1;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.name.localeCompare(b.name);
  };

  if (options.basis === "points") {
    const ranked = rankStableford(
      rows.map((r) => ({ id: r.id, pointsTotal: r.pointsTotal }))
    );
    return rows
      .map((r) => {
        const hit = ranked.find((x) => x.id === r.id)!;
        return { ...r, rank: hit.rank, tied: hit.tied };
      })
      .sort((a, b) => byRank(a, b, (row) => row.pointsTotal));
  }

  const ranked = rankStrokePlay(
    rows.map((r) => ({
      id: r.id,
      grossTotal: r.grossTotal,
      netTotal: r.netTotal,
      basis: options.basis === "net" ? "net" : "gross",
    }))
  );
  return rows
    .map((r) => {
      const hit = ranked.find((x) => x.id === r.id)!;
      return { ...r, rank: hit.rank, tied: hit.tied };
    })
    .sort((a, b) =>
      byRank(a, b, (row) =>
        options.basis === "net" ? row.netTotal : row.grossTotal
      )
    );
}

export function classifyScorecardFreshness(
  statuses: string[],
  competitionFinalized: boolean
): "live" | "provisional" | "awaiting_review" | "finalized" {
  if (competitionFinalized) return "finalized";
  if (statuses.some((s) => s === "needs_review" || s === "returned")) {
    return "awaiting_review";
  }
  if (
    statuses.length > 0 &&
    statuses.every((s) =>
      ["approved", "locked", "reviewed", "submitted"].includes(s)
    )
  ) {
    return "provisional";
  }
  return "live";
}
