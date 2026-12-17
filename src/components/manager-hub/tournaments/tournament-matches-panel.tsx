"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createTournamentMatchAction,
  scoreTournamentMatchAction,
} from "@/app/dashboard/tournaments/actions";
import type { HoleSetup } from "@/lib/scoring/types";
import type { Tournament } from "@/lib/tournaments/types";
import type { TournamentPlayerRow } from "@/lib/tournaments/players";
import type { TournamentMatchRow } from "@/lib/tournaments/matches";

type SideDraft = Record<number, string>;

export function TournamentMatchesPanel({
  tournament,
  roundId,
  holes,
  players,
  matches,
}: {
  tournament: Tournament;
  roundId: string | null;
  holes: HoleSetup[];
  players: TournamentPlayerRow[];
  matches: TournamentMatchRow[];
}) {
  const router = useRouter();
  const [sideA, setSideA] = useState("");
  const [sideB, setSideB] = useState("");
  const [activeMatchId, setActiveMatchId] = useState(matches[0]?.id ?? "");
  const [aScores, setAScores] = useState<SideDraft>({});
  const [bScores, setBScores] = useState<SideDraft>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const activeMatch = useMemo(
    () => matches.find((m) => m.id === activeMatchId) ?? null,
    [matches, activeMatchId]
  );

  function createMatch() {
    setError(null);
    setMessage(null);
    if (!roundId) {
      setError("A tournament round is required before creating matches.");
      return;
    }
    startTransition(async () => {
      const result = await createTournamentMatchAction(tournament.id, {
        roundId,
        playerAId: sideA,
        playerBId: sideB,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSideA("");
      setSideB("");
      setMessage("Match created.");
      if (result.matchId) setActiveMatchId(result.matchId);
      router.refresh();
    });
  }

  function scoreMatch() {
    if (!activeMatch) {
      setError("Select a match first.");
      return;
    }
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await scoreTournamentMatchAction(
        tournament.id,
        activeMatch.id,
        {
          playerAScores: holes.map((h) => ({
            hole_number: h.hole_number,
            gross:
              aScores[h.hole_number]?.trim() === "" ||
              aScores[h.hole_number] == null
                ? null
                : Number(aScores[h.hole_number]),
          })),
          playerBScores: holes.map((h) => ({
            hole_number: h.hole_number,
            gross:
              bScores[h.hole_number]?.trim() === "" ||
              bScores[h.hole_number] == null
                ? null
                : Number(bScores[h.hole_number]),
          })),
        }
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessage(
        `Match result saved${
          result.resultLabel ? `: ${result.resultLabel}` : ""
        }.`
      );
      router.refresh();
    });
  }

  if (tournament.tournament_format !== "match_play") {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-sm">
        Match fixtures apply only to match play tournaments. Use Scoring for
        stroke-based formats.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Match fixtures</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Pair two registered golfers, then enter hole-by-hole scores. Results
          use the match-play engine (dormie / All Square / final).
        </p>
        {!tournament.finalized_at ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-semibold text-foreground">
              Side A
              <select
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={sideA}
                onChange={(e) => setSideA(e.target.value)}
              >
                <option value="">Select…</option>
                {players.map((p) => (
                  <option key={p.registrationId} value={p.golferId}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold text-foreground">
              Side B
              <select
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={sideB}
                onChange={(e) => setSideB(e.target.value)}
              >
                <option value="">Select…</option>
                {players.map((p) => (
                  <option key={p.registrationId} value={p.golferId}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="button"
                disabled={pending || !sideA || !sideB || !roundId}
                onClick={createMatch}
                className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50"
              >
                Create match
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h3 className="font-semibold text-foreground">Results board</h3>
        {matches.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No matches yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {matches.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => setActiveMatchId(m.id)}
                  className={`w-full rounded-xl border px-4 py-3 text-left text-sm ${
                    activeMatchId === m.id
                      ? "border-fairway bg-fairway/5"
                      : "border-border hover:bg-muted"
                  }`}
                >
                  <span className="font-semibold text-foreground">
                    {m.playerAName} vs {m.playerBName}
                  </span>
                  <span className="mt-1 block text-muted-foreground">
                    {m.status === "completed" || m.status === "conceded"
                      ? m.resultLabel ?? "Complete"
                      : m.status}
                    {m.holesRemaining != null
                      ? ` · ${m.holesRemaining} holes remaining`
                      : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {activeMatch && holes.length > 0 ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="font-semibold text-foreground">
            Score: {activeMatch.playerAName} vs {activeMatch.playerBName}
          </h3>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-2 py-2">Hole</th>
                  <th className="px-2 py-2">Par</th>
                  <th className="px-2 py-2">{activeMatch.playerAName}</th>
                  <th className="px-2 py-2">{activeMatch.playerBName}</th>
                </tr>
              </thead>
              <tbody>
                {holes.map((h) => (
                  <tr key={h.hole_number} className="border-b border-border">
                    <td className="px-2 py-2 font-semibold">{h.hole_number}</td>
                    <td className="px-2 py-2">{h.par}</td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        className="h-9 w-20 rounded-lg border border-border px-2"
                        value={aScores[h.hole_number] ?? ""}
                        onChange={(e) =>
                          setAScores((prev) => ({
                            ...prev,
                            [h.hole_number]: e.target.value,
                          }))
                        }
                        disabled={Boolean(tournament.finalized_at)}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        className="h-9 w-20 rounded-lg border border-border px-2"
                        value={bScores[h.hole_number] ?? ""}
                        onChange={(e) =>
                          setBScores((prev) => ({
                            ...prev,
                            [h.hole_number]: e.target.value,
                          }))
                        }
                        disabled={Boolean(tournament.finalized_at)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!tournament.finalized_at ? (
            <div className="mt-4">
              <button
                type="button"
                disabled={pending}
                onClick={scoreMatch}
                className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Save match result
              </button>
            </div>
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
