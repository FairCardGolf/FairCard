"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  generateTournamentPairingsAction,
  publishTournamentPairingsAction,
  updateTournamentPairingTeeTimeAction,
} from "@/app/dashboard/tournaments/actions";
import type { TournamentPairingRow } from "@/lib/tournaments/pairings-store";
import type { Tournament } from "@/lib/tournaments/types";

export function TournamentPairingsPanel({
  tournament,
  pairingsByRound,
}: {
  tournament: Tournament;
  pairingsByRound: Record<string, TournamentPairingRow[]>;
}) {
  const router = useRouter();
  const rounds = [...(tournament.rounds ?? [])].sort(
    (a, b) => a.round_number - b.round_number
  );
  const [roundId, setRoundId] = useState(rounds[0]?.id ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const pairings = pairingsByRound[roundId] ?? [];

  function run(action: () => Promise<{ ok: boolean; message?: string }>) {
    setMessage(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setMessage(result.message ?? "Something went wrong.");
        return;
      }
      router.refresh();
    });
  }

  if (rounds.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
        Add rounds to this tournament before creating pairings.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {message ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {message}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-end sm:justify-between">
        <label className="text-sm font-semibold text-foreground">
          Round
          <select
            className="mt-1.5 block h-11 rounded-xl border border-border px-3"
            value={roundId}
            onChange={(e) => setRoundId(e.target.value)}
          >
            {rounds.map((r) => (
              <option key={r.id} value={r.id}>
                Round {r.round_number} · {r.round_date}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending || !roundId}
            onClick={() =>
              run(() =>
                generateTournamentPairingsAction(tournament.id, roundId)
              )
            }
            className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
          >
            Auto-generate draft
          </button>
          <button
            type="button"
            disabled={pending || !roundId || pairings.length === 0}
            onClick={() =>
              run(() =>
                publishTournamentPairingsAction(tournament.id, roundId)
              )
            }
            className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50"
          >
            Publish pairings
          </button>
        </div>
      </div>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Tee sheet</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Interval default {tournament.tee_interval_minutes} minutes. Override
          individual tee times below. Shotgun starts share a time with different
          starting holes.
        </p>
        <ul className="mt-4 space-y-3">
          {pairings.map((group) => (
            <li
              key={group.id}
              className="rounded-xl border border-border px-3 py-3 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-semibold text-foreground">
                  Group {group.groupNumber}
                  {group.label ? ` · ${group.label}` : ""}{" "}
                  <span className="font-normal capitalize text-muted-foreground">
                    ({group.status})
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="time"
                    className="h-9 rounded-lg border border-border px-2"
                    value={group.teeTime ?? ""}
                    disabled={pending}
                    onChange={(e) =>
                      run(() =>
                        updateTournamentPairingTeeTimeAction(
                          tournament.id,
                          group.id,
                          e.target.value,
                          group.startingHole
                        )
                      )
                    }
                  />
                  <span className="text-muted-foreground">
                    Hole {group.startingHole ?? "—"}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-muted-foreground">
                {group.golferIds.length} golfer
                {group.golferIds.length === 1 ? "" : "s"} assigned
              </p>
            </li>
          ))}
          {pairings.length === 0 ? (
            <li className="text-sm text-muted-foreground">
              No pairings for this round yet.
            </li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
