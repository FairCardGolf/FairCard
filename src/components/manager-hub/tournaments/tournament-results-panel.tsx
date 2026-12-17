"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  finalizeTournamentAction,
  processTournamentHandicapsAction,
} from "@/app/dashboard/tournaments/actions";
import type { LeaderboardRow } from "@/lib/tournaments/scoring-store";
import type { TournamentMatchRow } from "@/lib/tournaments/matches";
import type { FinalizationPreview } from "@/lib/tournaments/lifecycle";
import type { Tournament } from "@/lib/tournaments/types";
import { FORMAT_LABELS } from "@/lib/tournaments/types";

export function TournamentResultsPanel({
  tournament,
  leaderboard,
  matches,
  preview,
  handicapSummary,
}: {
  tournament: Tournament;
  leaderboard: LeaderboardRow[];
  matches: TournamentMatchRow[];
  preview: FinalizationPreview | null;
  handicapSummary: {
    processed: number;
    pending: number;
    skipped: number;
    errors: number;
  } | null;
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const isMatch = tournament.tournament_format === "match_play";

  function finalize() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await finalizeTournamentAction(tournament.id, confirm);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setConfirm("");
      setMessage(
        "Tournament finalized. Eligible FairCard Handicap updates were processed."
      );
      router.refresh();
    });
  }

  function retryHandicaps() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await processTournamentHandicapsAction(tournament.id);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessage(
        `Handicap processing complete — ${result.processed ?? 0} scorecard(s), ${result.updatedGolfers ?? 0} golfer update(s).`
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Results &amp; finalization
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {FORMAT_LABELS[tournament.tournament_format]}. Finalization locks
          scorecards, records standings, and runs centralized FairCard Handicap
          recalculation for eligible individual rounds.
        </p>

        {tournament.finalized_at ? (
          <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300">
            Finalized {new Date(tournament.finalized_at).toLocaleString()}.
            Results are locked.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {preview?.blockers?.length ? (
              <ul className="list-disc space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
                {preview.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-border bg-muted px-4 py-3 text-sm text-muted-foreground">
                Ready to finalize when you confirm below.
              </p>
            )}
            <label className="block text-sm font-semibold text-foreground">
              Type FINALIZE to confirm
              <input
                className="mt-1.5 h-11 w-full max-w-xs rounded-xl border border-border px-3 uppercase tracking-wide"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="FINALIZE"
              />
            </label>
            <button
              type="button"
              disabled={
                pending ||
                confirm.trim().toUpperCase() !== "FINALIZE" ||
                !preview?.canFinalize
              }
              onClick={finalize}
              className="inline-flex h-11 items-center rounded-xl bg-foreground px-4 text-sm font-semibold text-background disabled:opacity-50"
            >
              {pending ? "Finalizing…" : "Finalize tournament"}
            </button>
          </div>
        )}
      </section>

      {isMatch ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="font-semibold text-foreground">Match results</h3>
          {matches.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No matches recorded.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {matches.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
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
        </section>
      ) : (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="font-semibold text-foreground">Standing snapshot</h3>
          {leaderboard.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No scores yet.</p>
          ) : (
            <ol className="mt-3 space-y-2 text-sm">
              {leaderboard.slice(0, 10).map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
                >
                  <span>
                    <span className="mr-2 font-semibold text-muted-foreground">
                      {row.rank > 0
                        ? row.tied
                          ? `T${row.rank}`
                          : row.rank
                        : "—"}
                    </span>
                    {row.name}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {tournament.tournament_format === "stableford"
                      ? `${row.pointsTotal ?? "—"} pts`
                      : `G ${row.grossTotal ?? "—"} / N ${row.netTotal ?? "—"}`}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {tournament.finalized_at ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="font-semibold text-foreground">
            FairCard Handicap processing
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Eligible individual rounds append to golf history and recalculate
            FairCard estimates. Team scramble / alternate-shot scores are
            excluded. Official handicaps are never overwritten.
          </p>
          {handicapSummary ? (
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Processed</dt>
                <dd className="font-semibold">{handicapSummary.processed}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Pending</dt>
                <dd className="font-semibold">{handicapSummary.pending}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Skipped</dt>
                <dd className="font-semibold">{handicapSummary.skipped}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Errors</dt>
                <dd className="font-semibold">{handicapSummary.errors}</dd>
              </div>
            </dl>
          ) : null}
          {handicapSummary && handicapSummary.pending > 0 ? (
            <button
              type="button"
              disabled={pending}
              onClick={retryHandicaps}
              className="mt-4 inline-flex h-10 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground disabled:opacity-50"
            >
              Retry handicap processing
            </button>
          ) : null}
        </section>
      ) : null}

      {error ? (
        <p className="text-sm font-medium text-rose-600">{error}</p>
      ) : null}
      {message ? (
        <p className="text-sm font-medium text-emerald-700">{message}</p>
      ) : null}
    </div>
  );
}
