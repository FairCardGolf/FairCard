"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTournamentScorecardAction } from "@/app/dashboard/tournaments/actions";
import { getFormatCompetitionDefaults } from "@/lib/scoring/format-defaults";
import type { HoleSetup } from "@/lib/scoring/types";
import type { Tournament } from "@/lib/tournaments/types";
import type { LoadedScorecard } from "@/lib/tournaments/scoring-store";
import type {
  TournamentPlayerRow,
  TournamentTeamRow,
} from "@/lib/tournaments/players";

type HoleDraft = {
  hole_number: number;
  gross: string;
  picked_up: boolean;
  conceded: boolean;
};

function draftFromScorecard(
  holes: HoleSetup[],
  scorecard: LoadedScorecard | null
): HoleDraft[] {
  const byHole = new Map(
    (scorecard?.scores ?? []).map((s) => [s.hole_number, s])
  );
  return holes.map((h) => {
    const existing = byHole.get(h.hole_number);
    return {
      hole_number: h.hole_number,
      gross: existing?.gross != null ? String(existing.gross) : "",
      picked_up: Boolean(existing?.picked_up),
      conceded: Boolean(existing?.conceded),
    };
  });
}

function usesTeamScorecard(format: Tournament["tournament_format"]) {
  return (
    format === "scramble_2" ||
    format === "scramble_3" ||
    format === "scramble_4" ||
    format === "alternate_shot"
  );
}

export function TournamentScorecardPanel({
  tournament,
  roundId,
  holes,
  players,
  teams,
  initialScorecard,
  initialGolferId,
  initialTeamId,
}: {
  tournament: Tournament;
  roundId: string | null;
  holes: HoleSetup[];
  players: TournamentPlayerRow[];
  teams: TournamentTeamRow[];
  initialScorecard: LoadedScorecard | null;
  initialGolferId: string | null;
  initialTeamId: string | null;
}) {
  const router = useRouter();
  const teamMode = usesTeamScorecard(tournament.tournament_format);
  const defaults = getFormatCompetitionDefaults(tournament.tournament_format);
  const [golferId, setGolferId] = useState(initialGolferId ?? "");
  const [teamId, setTeamId] = useState(initialTeamId ?? "");
  const [draft, setDraft] = useState<HoleDraft[]>(
    draftFromScorecard(holes, initialScorecard)
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const totals = useMemo(() => {
    const filled = draft.filter((d) => d.gross.trim() !== "");
    const gross = filled.reduce((sum, d) => sum + Number(d.gross), 0);
    return { holes: filled.length, gross };
  }, [draft]);

  function patch(holeNumber: number, next: Partial<HoleDraft>) {
    setDraft((prev) =>
      prev.map((row) =>
        row.hole_number === holeNumber ? { ...row, ...next } : row
      )
    );
  }

  function reloadForSelection(nextGolfer: string, nextTeam: string) {
    const params = new URLSearchParams();
    params.set("tab", "scoring");
    if (nextGolfer) params.set("golfer", nextGolfer);
    if (nextTeam) params.set("team", nextTeam);
    router.push(`/dashboard/tournaments/${tournament.id}?${params.toString()}`);
  }

  function save(submit: boolean) {
    setError(null);
    setMessage(null);
    if (!roundId) {
      setError("Start the tournament before entering scores.");
      return;
    }
    if (teamMode && !teamId) {
      setError("Select a team scorecard.");
      return;
    }
    if (!teamMode && !golferId) {
      setError("Select a player scorecard.");
      return;
    }
    startTransition(async () => {
      const result = await saveTournamentScorecardAction(tournament.id, {
        roundId,
        golferId: teamMode ? null : golferId,
        teamId: teamMode ? teamId : null,
        submit,
        scores: draft.map((d) => ({
          hole_number: d.hole_number,
          gross: d.gross.trim() === "" ? null : Number(d.gross),
          picked_up: d.picked_up,
          conceded: d.conceded,
        })),
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessage(
        submit
          ? "Scorecard submitted. Leaderboard refreshed."
          : "Scorecard progress saved."
      );
      router.refresh();
    });
  }

  if (!holes.length) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
        Configure hole pars and stroke indexes under Course setup before
        entering scores.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Digital scorecard</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {defaults.requires_teams
            ? teamMode
              ? "Team formats share one scorecard per team."
              : "Best ball uses one card per player; team standing uses the better ball each hole."
            : "Enter gross strokes per hole. Net and Stableford points use course setup and playing handicaps."}
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {teamMode ? (
            <label className="text-sm font-semibold text-foreground">
              Team
              <select
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={teamId}
                onChange={(e) => {
                  setTeamId(e.target.value);
                  reloadForSelection("", e.target.value);
                }}
              >
                <option value="">Select team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="text-sm font-semibold text-foreground">
              Player
              <select
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={golferId}
                onChange={(e) => {
                  setGolferId(e.target.value);
                  reloadForSelection(e.target.value, "");
                }}
              >
                <option value="">Select player…</option>
                {players.map((p) => (
                  <option key={p.registrationId} value={p.golferId}>
                    {p.displayName}
                    {p.playingHandicap != null
                      ? ` (PH ${p.playingHandicap})`
                      : p.currentHandicap != null
                        ? ` (HCP ${p.currentHandicap})`
                        : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="rounded-xl border border-border bg-muted px-4 py-3 text-sm text-muted-foreground">
            <p>
              Through {totals.holes} / {holes.length} · Gross{" "}
              {totals.gross || "—"}
            </p>
            {initialScorecard?.netTotal != null ? (
              <p>Saved net: {initialScorecard.netTotal}</p>
            ) : null}
            {initialScorecard?.pointsTotal != null ? (
              <p>Saved points: {initialScorecard.pointsTotal}</p>
            ) : null}
            {initialScorecard?.status && initialScorecard.status !== "new" ? (
              <p className="capitalize">Status: {initialScorecard.status}</p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border bg-muted text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-3">Hole</th>
              <th className="px-3 py-3">Par</th>
              <th className="px-3 py-3">SI</th>
              <th className="px-3 py-3">Gross</th>
              <th className="px-3 py-3">Flags</th>
            </tr>
          </thead>
          <tbody>
            {draft.map((row, idx) => {
              const hole = holes[idx];
              return (
                <tr key={row.hole_number} className="border-b border-border">
                  <td className="px-3 py-2 font-semibold">{row.hole_number}</td>
                  <td className="px-3 py-2">{hole?.par ?? "—"}</td>
                  <td className="px-3 py-2">{hole?.stroke_index ?? "—"}</td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      className="h-9 w-20 rounded-lg border border-border px-2"
                      value={row.gross}
                      onChange={(e) =>
                        patch(row.hole_number, { gross: e.target.value })
                      }
                      disabled={Boolean(tournament.finalized_at)}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-3 text-xs">
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={row.picked_up}
                          onChange={(e) =>
                            patch(row.hole_number, {
                              picked_up: e.target.checked,
                            })
                          }
                          disabled={Boolean(tournament.finalized_at)}
                        />
                        Pick up
                      </label>
                      {tournament.tournament_format === "match_play" ? (
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={row.conceded}
                            onChange={(e) =>
                              patch(row.hole_number, {
                                conceded: e.target.checked,
                              })
                            }
                            disabled={Boolean(tournament.finalized_at)}
                          />
                          Conceded
                        </label>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {error ? (
        <p className="text-sm font-medium text-rose-600">{error}</p>
      ) : null}
      {message ? (
        <p className="text-sm font-medium text-emerald-700">{message}</p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={pending || Boolean(tournament.finalized_at)}
          onClick={() => save(false)}
          className="inline-flex h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save progress"}
        </button>
        <button
          type="button"
          disabled={pending || Boolean(tournament.finalized_at)}
          onClick={() => save(true)}
          className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50"
        >
          Submit scorecard
        </button>
      </div>
    </div>
  );
}
