"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  archiveLeagueDivisionAction,
  assignGolferToDivisionAction,
  assignPartnershipToDivisionAction,
  createLeagueDivisionAction,
  listLeagueDivisionsAction,
  renameLeagueDivisionAction,
  restoreLeagueDivisionAction,
  setLeagueDivisionsEnabledAction,
  updateLeagueDivisionSettingsAction,
} from "@/app/dashboard/(hub)/leagues/division-actions";
import type { LeagueDivision } from "@/lib/leagues/divisions";
import type { LeaguePlayerRow } from "@/lib/leagues/players";
import type { League } from "@/lib/leagues/types";
import type { LeagueTeamNumber } from "@/lib/schedule/types";

export function LeagueDivisionsPanel({
  league,
  leaguePlayers,
  teams,
  initialDivisions,
}: {
  league: League;
  leaguePlayers: LeaguePlayerRow[];
  teams: LeagueTeamNumber[];
  initialDivisions: LeagueDivision[];
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(league.divisions_enabled);
  const [divisions, setDivisions] = useState(initialDivisions);
  const [selectedId, setSelectedId] = useState(initialDivisions[0]?.id ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [startTime, setStartTime] = useState(
    initialDivisions[0]?.default_start_time?.slice(0, 5) ??
      league.default_start_time.slice(0, 5)
  );
  const [teeInterval, setTeeInterval] = useState(
    initialDivisions[0]?.tee_interval_minutes ?? league.tee_interval_minutes
  );
  const [pending, startTransition] = useTransition();

  const selected = useMemo(
    () => divisions.find((d) => d.id === selectedId) ?? null,
    [divisions, selectedId]
  );

  function refresh() {
    startTransition(async () => {
      const result = await listLeagueDivisionsAction(league.id, true);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setDivisions(result.divisions);
      if (
        selectedId &&
        !result.divisions.some((d) => d.id === selectedId && !d.archived_at)
      ) {
        setSelectedId(result.divisions.find((d) => !d.archived_at)?.id ?? "");
      }
      router.refresh();
    });
  }

  function onToggleEnabled(next: boolean) {
    startTransition(async () => {
      const result = await setLeagueDivisionsEnabledAction(league.id, next);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setEnabled(next);
      setMessage(
        next
          ? "Divisions enabled. Create named divisions below."
          : "Divisions disabled. Existing division records are kept for history."
      );
      router.refresh();
    });
  }

  if (!enabled) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold text-foreground">Divisions</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Divisions are optional. Smaller courses can keep a single undivided
            league. Enabling divisions does not require separate golfer accounts
            or subscriptions.
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => onToggleEnabled(true)}
            className="mt-4 h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            Enable divisions
          </button>
        </div>
        {message ? (
          <p className="text-sm text-amber-800 dark:text-amber-200">{message}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {message ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          {message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-foreground">Divisions</h2>
          <p className="text-sm text-muted-foreground">
            Parent league: {league.name}. Each division keeps its own roster,
            teams, schedule, and standings.
          </p>
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() => onToggleEnabled(false)}
          className="h-9 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-muted disabled:opacity-50"
        >
          Disable divisions UI
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm">
            <span className="mb-1 block font-medium text-muted-foreground">
              New division name
            </span>
            <input
              className="h-10 min-w-[14rem] rounded-xl border border-border bg-background px-3"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. 1:00 PM League"
            />
          </label>
          <button
            type="button"
            disabled={pending || !newName.trim()}
            className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => {
              startTransition(async () => {
                const result = await createLeagueDivisionAction(league.id, {
                  name: newName,
                });
                if (!result.ok) {
                  setMessage(result.message);
                  return;
                }
                setNewName("");
                setSelectedId(result.division.id);
                setMessage(`Created ${result.division.name}.`);
                refresh();
              });
            }}
          >
            Create division
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
        <aside className="rounded-2xl border border-border bg-card p-3">
          <p className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Divisions
          </p>
          <ul className="mt-2 space-y-1">
            {divisions.filter((d) => !d.archived_at).length === 0 ? (
              <li className="px-2 py-3 text-sm text-muted-foreground">
                No active divisions yet.
              </li>
            ) : (
              divisions
                .filter((d) => !d.archived_at)
                .map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(d.id);
                        setRenameValue(d.name);
                        setStartTime(
                          (d.default_start_time || league.default_start_time).slice(
                            0,
                            5
                          )
                        );
                        setTeeInterval(
                          d.tee_interval_minutes ?? league.tee_interval_minutes
                        );
                      }}
                      className={
                        selectedId === d.id
                          ? "w-full rounded-xl bg-fairway px-3 py-2 text-left text-sm font-semibold text-white"
                          : "w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-foreground hover:bg-muted"
                      }
                    >
                      {d.name}
                      <span className="mt-0.5 block text-xs opacity-80">
                        {d.golfer_count} golfers · {d.team_count} teams
                      </span>
                    </button>
                  </li>
                ))
            )}
          </ul>
          {divisions.some((d) => d.archived_at) ? (
            <div className="mt-4 border-t border-border pt-3">
              <p className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Archived
              </p>
              <ul className="mt-1 space-y-1">
                {divisions
                  .filter((d) => d.archived_at)
                  .map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between gap-2 px-2 py-1 text-sm"
                    >
                      <span className="text-muted-foreground">{d.name}</span>
                      <button
                        type="button"
                        className="text-xs font-semibold text-fairway"
                        disabled={pending}
                        onClick={() => {
                          startTransition(async () => {
                            const result = await restoreLeagueDivisionAction(
                              league.id,
                              d.id
                            );
                            if (!result.ok) {
                              setMessage(result.message);
                              return;
                            }
                            refresh();
                          });
                        }}
                      >
                        Restore
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}
        </aside>

        <div className="space-y-4">
          {selected ? (
            <>
              <div className="rounded-2xl border border-border bg-card p-4">
                <h3 className="text-base font-bold text-foreground">
                  {selected.name}
                </h3>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="text-sm">
                    <span className="mb-1 block text-muted-foreground">Rename</span>
                    <input
                      className="h-10 rounded-xl border border-border px-3"
                      value={renameValue || selected.name}
                      onChange={(e) => setRenameValue(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={pending}
                    className="h-10 rounded-xl border border-border px-3 text-sm font-semibold"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await renameLeagueDivisionAction(
                          league.id,
                          selected.id,
                          renameValue || selected.name
                        );
                        if (!result.ok) {
                          setMessage(result.message);
                          return;
                        }
                        setMessage("Division renamed.");
                        refresh();
                      });
                    }}
                  >
                    Save name
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    className="h-10 rounded-xl border border-rose-300 px-3 text-sm font-semibold text-rose-700"
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Archive ${selected.name}? Historical records stay protected.`
                        )
                      ) {
                        return;
                      }
                      startTransition(async () => {
                        const result = await archiveLeagueDivisionAction(
                          league.id,
                          selected.id
                        );
                        if (!result.ok) {
                          setMessage(result.message);
                          return;
                        }
                        setMessage("Division archived.");
                        refresh();
                      });
                    }}
                  >
                    Archive
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap items-end gap-2">
                  <label className="text-sm">
                    <span className="mb-1 block text-muted-foreground">
                      Starting tee time
                    </span>
                    <input
                      type="time"
                      className="h-10 rounded-xl border border-border px-3"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-muted-foreground">
                      Interval (min)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      className="h-10 w-24 rounded-xl border border-border px-3"
                      value={teeInterval}
                      onChange={(e) =>
                        setTeeInterval(Number(e.target.value) || 7)
                      }
                    />
                  </label>
                  <button
                    type="button"
                    disabled={pending}
                    className="h-10 rounded-xl bg-fairway px-3 text-sm font-semibold text-white"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await updateLeagueDivisionSettingsAction(
                          league.id,
                          selected.id,
                          {
                            default_start_time: startTime,
                            tee_interval_minutes: teeInterval,
                          }
                        );
                        if (!result.ok) {
                          setMessage(result.message);
                          return;
                        }
                        setMessage("Division tee settings saved.");
                        refresh();
                      });
                    }}
                  >
                    Save tee settings
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card p-4">
                <h4 className="text-sm font-semibold text-foreground">
                  Assign golfers
                </h4>
                <ul className="mt-3 max-h-64 space-y-2 overflow-auto">
                  {leaguePlayers.length === 0 ? (
                    <li className="text-sm text-muted-foreground">
                      No enrolled golfers yet.
                    </li>
                  ) : (
                    leaguePlayers.map((p) => (
                      <li
                        key={p.golferId}
                        className="flex flex-wrap items-center justify-between gap-2 text-sm"
                      >
                        <span>
                          {p.firstName} {p.lastName}{" "}
                          <span className="text-muted-foreground">
                            {p.playerCode}
                          </span>
                        </span>
                        <select
                          className="h-9 rounded-lg border border-border px-2"
                          defaultValue=""
                          onChange={(e) => {
                            const value = e.target.value || null;
                            startTransition(async () => {
                              const result = await assignGolferToDivisionAction(
                                league.id,
                                p.golferId,
                                value
                              );
                              if (!result.ok) {
                                setMessage(result.message);
                                return;
                              }
                              refresh();
                            });
                          }}
                        >
                          <option value="">Unassigned</option>
                          {divisions
                            .filter((d) => !d.archived_at)
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                        </select>
                      </li>
                    ))
                  )}
                </ul>
              </div>

              <div className="rounded-2xl border border-border bg-card p-4">
                <h4 className="text-sm font-semibold text-foreground">
                  Assign partnerships / teams
                </h4>
                <ul className="mt-3 max-h-64 space-y-2 overflow-auto">
                  {teams.length === 0 ? (
                    <li className="text-sm text-muted-foreground">
                      No partnerships selected for this league yet.
                    </li>
                  ) : (
                    teams.map((t) => (
                      <li
                        key={t.partnership_id}
                        className="flex flex-wrap items-center justify-between gap-2 text-sm"
                      >
                        <span>
                          #{t.team_number} {t.partnership_name}
                        </span>
                        <select
                          className="h-9 rounded-lg border border-border px-2"
                          defaultValue=""
                          onChange={(e) => {
                            const value = e.target.value || null;
                            startTransition(async () => {
                              const result =
                                await assignPartnershipToDivisionAction(
                                  league.id,
                                  t.partnership_id,
                                  value
                                );
                              if (!result.ok) {
                                setMessage(result.message);
                                return;
                              }
                              refresh();
                            });
                          }}
                        >
                          <option value="">Unassigned</option>
                          {divisions
                            .filter((d) => !d.archived_at)
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                        </select>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
              Create a division to manage rosters, tee times, and schedules.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
