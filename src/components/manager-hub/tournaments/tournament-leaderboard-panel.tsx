"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LeaderboardRow } from "@/lib/tournaments/scoring-store";
import type { TournamentMatchRow } from "@/lib/tournaments/matches";
import type { Tournament } from "@/lib/tournaments/types";
import { FORMAT_LABELS } from "@/lib/tournaments/types";

const LIVE_REFRESH_MS = 12_000;

export function TournamentLeaderboardPanel({
  tournament,
  rows,
  matches = [],
  live = true,
}: {
  tournament: Tournament;
  rows: LeaderboardRow[];
  matches?: TournamentMatchRow[];
  live?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lastSync, setLastSync] = useState<Date>(() => new Date());
  const isStableford = tournament.tournament_format === "stableford";
  const isMatch = tournament.tournament_format === "match_play";
  const shouldLive =
    live &&
    Boolean(tournament.started_at) &&
    !tournament.finalized_at &&
    tournament.status === "active";

  useEffect(() => {
    if (!shouldLive) return;
    const id = window.setInterval(() => {
      startTransition(() => {
        router.refresh();
        setLastSync(new Date());
      });
    }, LIVE_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [shouldLive, router]);

  function refreshNow() {
    startTransition(() => {
      router.refresh();
      setLastSync(new Date());
    });
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-foreground">Leaderboard</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {FORMAT_LABELS[tournament.tournament_format]} ·{" "}
            {tournament.scoring_basis} scoring. Incomplete scorecards stay
            visible but do not displace completed results.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          {shouldLive ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              Live · syncs every {LIVE_REFRESH_MS / 1000}s
            </span>
          ) : (
            <span className="text-xs font-medium text-muted-foreground">
              {tournament.finalized_at ? "Final results" : "Manual refresh"}
            </span>
          )}
          <button
            type="button"
            onClick={refreshNow}
            disabled={pending}
            className="text-sm font-semibold text-fairway hover:underline disabled:opacity-50"
          >
            {pending ? "Refreshing…" : "Refresh now"}
          </button>
          <p className="text-xs text-muted-foreground">
            Last sync {lastSync.toLocaleTimeString()}
          </p>
        </div>
      </div>

      {isMatch ? (
        <div className="mt-4 space-y-3">
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
            Match play uses head-to-head results (All Square, N Up, N &amp; M),
            not total-stroke rankings.
          </p>
          {matches.length === 0 ? (
            <p className="text-sm text-muted-foreground">No match results yet.</p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {matches.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="font-medium text-foreground">
                    {m.playerAName} vs {m.playerBName}
                  </span>
                  <span className="text-muted-foreground">
                    {m.resultLabel ?? m.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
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
                  className="border-b border-border last:border-0"
                >
                  <td className="px-2 py-3 font-semibold text-foreground">
                    {row.rank > 0
                      ? row.tied
                        ? `T${row.rank}`
                        : row.rank
                      : "—"}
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
                  <td className="px-2 py-3 text-muted-foreground">
                    {row.complete ? "Complete" : "In progress"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No scores submitted yet.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
