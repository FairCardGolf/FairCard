"use client";

import type { LeaderboardRow } from "@/lib/tournaments/scoring-store";
import type { Tournament } from "@/lib/tournaments/types";
import { FORMAT_LABELS } from "@/lib/tournaments/types";

export function TournamentLeaderboardPanel({
  tournament,
  rows,
}: {
  tournament: Tournament;
  rows: LeaderboardRow[];
}) {
  const isStableford = tournament.tournament_format === "stableford";
  const isMatch = tournament.tournament_format === "match_play";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">Leaderboard</h2>
      <p className="mt-1 text-sm text-slate-600">
        {FORMAT_LABELS[tournament.tournament_format]} ·{" "}
        {tournament.scoring_basis} scoring. Incomplete scorecards stay visible
        but do not displace completed results.
      </p>

      {isMatch ? (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Match play uses head-to-head results (All Square, N Up, N &amp; M), not
          total-stroke rankings. Fixture results appear as matches are completed.
        </p>
      ) : null}

      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-2 py-2">Pos</th>
              <th className="px-2 py-2">Name</th>
              {isStableford ? (
                <th className="px-2 py-2">Points</th>
              ) : (
                <>
                  <th className="px-2 py-2">Gross</th>
                  <th className="px-2 py-2">Net</th>
                </>
              )}
              <th className="px-2 py-2">Thru</th>
              <th className="px-2 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className="border-b border-slate-100 last:border-0"
              >
                <td className="px-2 py-3 font-semibold text-slate-900">
                  {row.rank > 0 ? (row.tied ? `T${row.rank}` : row.rank) : "—"}
                </td>
                <td className="px-2 py-3">{row.name}</td>
                {isStableford ? (
                  <td className="px-2 py-3">{row.pointsTotal ?? "—"}</td>
                ) : (
                  <>
                    <td className="px-2 py-3">{row.grossTotal ?? "—"}</td>
                    <td className="px-2 py-3">{row.netTotal ?? "—"}</td>
                  </>
                )}
                <td className="px-2 py-3">{row.holesCompleted}</td>
                <td className="px-2 py-3 text-slate-600">
                  {row.complete ? "Complete" : "In progress"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No scores submitted yet.
          </p>
        ) : null}
      </div>
    </section>
  );
}
