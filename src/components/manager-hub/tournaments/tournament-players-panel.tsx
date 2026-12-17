"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, Search } from "lucide-react";
import {
  assignTournamentTeamAction,
  createTournamentTeamAction,
  registerTournamentPlayerAction,
  searchTournamentGolfersAction,
  withdrawTournamentPlayerAction,
} from "@/app/dashboard/tournaments/actions";
import { formatHandicap } from "@/lib/handicaps/format";
import { isTeamFormat } from "@/lib/scoring/format-defaults";
import type {
  TournamentPlayerRow,
  TournamentTeamRow,
} from "@/lib/tournaments/players";
import type { Tournament } from "@/lib/tournaments/types";

export function TournamentPlayersPanel({
  tournament,
  players,
  teams,
}: {
  tournament: Tournament;
  players: TournamentPlayerRow[];
  teams: TournamentTeamRow[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [teamName, setTeamName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<
    Array<{
      id: string;
      displayName: string;
      playerCode: string;
      email: string | null;
      handicapLabel: string;
    }>
  >([]);
  const [pending, startTransition] = useTransition();
  const teamMode = isTeamFormat(tournament.tournament_format);
  const registeredIds = useMemo(
    () => new Set(players.map((p) => p.golferId)),
    [players]
  );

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

  function handleSearch(value: string) {
    setQuery(value);
    startTransition(async () => {
      if (!value.trim()) {
        setSearchResults([]);
        return;
      }
      const results = await searchTournamentGolfersAction(value);
      setSearchResults(results);
    });
  }

  return (
    <div className="space-y-6">
      {message ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {message}
        </div>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Add golfers</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Search the clubhouse player database by name or FairCard Player Code.
          Every participant needs an individual FairCard account.
        </p>
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search name or player code"
            className="h-11 w-full rounded-xl border border-border pl-10 pr-3 text-sm outline-none focus:border-fairway"
          />
        </div>
        <ul className="mt-3 divide-y divide-border">
          {searchResults.map((g) => (
            <li
              key={g.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <div>
                <p className="font-semibold text-foreground">{g.displayName}</p>
                <p className="text-muted-foreground">
                  {g.playerCode || "No code"} · HCP {g.handicapLabel}
                </p>
              </div>
              <button
                type="button"
                disabled={pending || registeredIds.has(g.id)}
                onClick={() =>
                  run(() =>
                    registerTournamentPlayerAction(tournament.id, g.id)
                  )
                }
                className="rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50"
              >
                {registeredIds.has(g.id) ? "Registered" : "Add"}
              </button>
            </li>
          ))}
          {query.trim() && searchResults.length === 0 ? (
            <li className="py-3 text-sm text-muted-foreground">No matching golfers.</li>
          ) : null}
        </ul>
      </section>

      {teamMode ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-bold text-foreground">Teams</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Required team size for this format: {tournament.team_size}. Playing
            group size stays separate in pairings.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="Team name"
              className="h-11 flex-1 rounded-xl border border-border px-3 text-sm"
            />
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const result = await createTournamentTeamAction(
                    tournament.id,
                    teamName
                  );
                  if (result.ok) setTeamName("");
                  return result;
                })
              }
              className="rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted"
            >
              Create team
            </button>
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            {teams.map((team) => (
              <li
                key={team.id}
                className="rounded-xl border border-border px-3 py-2"
              >
                <p className="font-semibold text-foreground">
                  {team.name}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({team.memberIds.length}/{tournament.team_size})
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Registered golfers (
          {players.filter((p) => p.status === "registered").length})
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Player</th>
                <th className="px-2 py-2">Code</th>
                <th className="px-2 py-2">Current HCP</th>
                <th className="px-2 py-2">Tournament HCP</th>
                {teamMode ? <th className="px-2 py-2">Team</th> : null}
                <th className="px-2 py-2">Eligibility</th>
                <th className="px-2 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {players
                .filter((p) => p.status === "registered")
                .map((player) => (
                  <tr
                    key={player.registrationId}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-2 py-3 font-medium text-foreground">
                      {player.displayName}
                    </td>
                    <td className="px-2 py-3 font-mono text-xs">
                      {player.playerCode || "—"}
                    </td>
                    <td className="px-2 py-3">
                      {formatHandicap(player.currentHandicap)}
                    </td>
                    <td className="px-2 py-3">
                      <span className="inline-flex items-center gap-1">
                        {formatHandicap(player.tournamentHandicap)}
                        {player.handicapLocked ? (
                          <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                        ) : null}
                      </span>
                    </td>
                    {teamMode ? (
                      <td className="px-2 py-3">
                        <select
                          className="h-9 rounded-lg border border-border px-2"
                          value={player.teamId ?? ""}
                          disabled={pending}
                          onChange={(e) =>
                            run(() =>
                              assignTournamentTeamAction(
                                tournament.id,
                                player.golferId,
                                e.target.value || null
                              )
                            )
                          }
                        >
                          <option value="">Unassigned</option>
                          {teams.map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    ) : null}
                    <td className="px-2 py-3 text-muted-foreground">
                      {player.eligibility}
                    </td>
                    <td className="px-2 py-3">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          run(() =>
                            withdrawTournamentPlayerAction(
                              tournament.id,
                              player.golferId
                            )
                          )
                        }
                        className="text-sm font-semibold text-rose-700 hover:underline disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {players.filter((p) => p.status === "registered").length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No golfers registered yet.
            </p>
          ) : null}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          FairCard Handicaps are internal estimates, not USGA or GHIN Handicap
          Indexes. Tournament handicaps lock when the event officially starts.
        </p>
      </section>
    </div>
  );
}
