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
import { EnrollmentResolutionDialog } from "@/components/manager-hub/leagues/enrollment-resolution-dialog";
import type { LeagueEnrollmentIssue } from "@/lib/schedule/enrollment-types";

function golferMatchesQuery(player: LeaguePlayerRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const full = `${player.firstName} ${player.lastName}`.toLowerCase();
  const reverse = `${player.lastName} ${player.firstName}`.toLowerCase();
  return (
    player.firstName.toLowerCase().includes(q) ||
    player.lastName.toLowerCase().includes(q) ||
    full.includes(q) ||
    reverse.includes(q) ||
    player.playerCode.toLowerCase().includes(q)
  );
}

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
  const [selectedId, setSelectedId] = useState(
    initialDivisions.find((d) => !d.archived_at)?.id ?? ""
  );
  const [message, setMessage] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [search, setSearch] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editStartTime, setEditStartTime] = useState(
    league.default_start_time.slice(0, 5)
  );
  const [editInterval, setEditInterval] = useState(league.tee_interval_minutes);
  const [pending, startTransition] = useTransition();
  const [enrollmentIssue, setEnrollmentIssue] =
    useState<LeagueEnrollmentIssue | null>(null);
  const [pendingDivisionAssign, setPendingDivisionAssign] = useState<{
    partnershipId: string;
    divisionId: string | null;
  } | null>(null);

  const selected = useMemo(
    () => divisions.find((d) => d.id === selectedId) ?? null,
    [divisions, selectedId]
  );

  const activeDivisions = useMemo(
    () => divisions.filter((d) => !d.archived_at),
    [divisions]
  );

  const divisionNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of divisions) map.set(d.id, d.name);
    return map;
  }, [divisions]);

  const sortedPlayers = useMemo(() => {
    return [...leaguePlayers].sort((a, b) => {
      const last = a.lastName.localeCompare(b.lastName, undefined, {
        sensitivity: "base",
      });
      if (last !== 0) return last;
      return a.firstName.localeCompare(b.firstName, undefined, {
        sensitivity: "base",
      });
    });
  }, [leaguePlayers]);

  const filteredPlayers = useMemo(
    () => sortedPlayers.filter((p) => golferMatchesQuery(p, search)),
    [sortedPlayers, search]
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

  function openEdit(division: LeagueDivision) {
    setSelectedId(division.id);
    setEditName(division.name);
    setEditStartTime(
      (division.default_start_time || league.default_start_time).slice(0, 5)
    );
    setEditInterval(
      division.tee_interval_minutes ?? league.tee_interval_minutes
    );
    setEditOpen(true);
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
            Assign golfers and teams. Edit division settings only when needed.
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
            {activeDivisions.length === 0 ? (
              <li className="px-2 py-3 text-sm text-muted-foreground">
                No active divisions yet.
              </li>
            ) : (
              activeDivisions.map((d) => (
                <li key={d.id}>
                  <div
                    className={
                      selectedId === d.id
                        ? "rounded-xl bg-fairway/10 ring-1 ring-fairway/40"
                        : "rounded-xl hover:bg-muted"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(d.id)}
                      className="w-full px-3 py-2 text-left"
                    >
                      <span className="block text-sm font-semibold text-foreground">
                        {d.name}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {d.golfer_count} golfers · {d.team_count} teams
                      </span>
                    </button>
                    <div className="px-3 pb-2">
                      <button
                        type="button"
                        className="text-xs font-semibold text-fairway hover:underline"
                        onClick={() => openEdit(d)}
                      >
                        Edit
                      </button>
                    </div>
                  </div>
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
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Assign golfers
                </h3>
                <p className="text-sm text-muted-foreground">
                  {selected
                    ? `Selected: ${selected.name}`
                    : "Select a division, then assign golfers."}
                </p>
              </div>
              <label className="text-sm">
                <span className="sr-only">Search golfers</span>
                <input
                  className="h-10 min-w-[16rem] rounded-xl border border-border bg-background px-3"
                  placeholder="Search name or Player ID"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
            <ul className="mt-3 max-h-[28rem] space-y-2 overflow-auto">
              {filteredPlayers.length === 0 ? (
                <li className="text-sm text-muted-foreground">
                  {leaguePlayers.length === 0
                    ? "No enrolled golfers yet."
                    : "No golfers match this search."}
                </li>
              ) : (
                filteredPlayers.map((p) => (
                  <li
                    key={p.golferId}
                    className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <span>
                      {p.lastName}, {p.firstName}{" "}
                      <span className="text-muted-foreground">
                        {p.playerCode}
                      </span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {p.divisionId
                          ? divisionNameById.get(p.divisionId) ?? "Assigned"
                          : "Unassigned"}
                      </span>
                    </span>
                    <select
                      className="h-9 rounded-lg border border-border px-2"
                      value={p.divisionId ?? ""}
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
                      {activeDivisions.map((d) => (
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
                teams.map((t) => {
                  const memberDivisions = [
                    ...new Set(
                      t.members
                        .map((m) => {
                          const player = leaguePlayers.find(
                            (p) => p.golferId === m.id
                          );
                          return player?.divisionId ?? null;
                        })
                        .filter(Boolean) as string[]
                    ),
                  ];
                  const crossDivision = memberDivisions.length > 1;
                  return (
                    <li
                      key={t.partnership_id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span>
                        #{t.team_number} {t.partnership_name}
                        {crossDivision ? (
                          <span className="ml-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Members in different divisions — resolve before
                            scheduling
                          </span>
                        ) : null}
                      </span>
                      <select
                        className="h-9 rounded-lg border border-border px-2"
                        value={t.division_id ?? ""}
                        disabled={crossDivision}
                        title={
                          crossDivision
                            ? "Resolve member division conflict before assigning this partnership"
                            : undefined
                        }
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
                              if (result.enrollment) {
                                setEnrollmentIssue(result.enrollment);
                                setPendingDivisionAssign({
                                  partnershipId: t.partnership_id,
                                  divisionId: value,
                                });
                                return;
                              }
                              setMessage(result.message);
                              return;
                            }
                            refresh();
                          });
                        }}
                      >
                        <option value="">Unassigned</option>
                        {activeDivisions.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </div>
      </div>

      {editOpen && selected ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-division-title"
            className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-lg"
          >
            <h3
              id="edit-division-title"
              className="text-lg font-bold text-foreground"
            >
              Edit division
            </h3>
            <div className="mt-4 space-y-3">
              <label className="block text-sm">
                <span className="mb-1 block text-muted-foreground">
                  Division name
                </span>
                <input
                  className="h-10 w-full rounded-xl border border-border px-3"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted-foreground">
                  Starting tee time
                </span>
                <input
                  type="time"
                  className="h-10 w-full rounded-xl border border-border px-3"
                  value={editStartTime}
                  onChange={(e) => setEditStartTime(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-muted-foreground">
                  Tee time interval (minutes)
                </span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  className="h-10 w-full rounded-xl border border-border px-3"
                  value={editInterval}
                  onChange={(e) =>
                    setEditInterval(Number(e.target.value) || 7)
                  }
                />
              </label>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => {
                  startTransition(async () => {
                    const rename = await renameLeagueDivisionAction(
                      league.id,
                      selected.id,
                      editName || selected.name
                    );
                    if (!rename.ok) {
                      setMessage(rename.message);
                      return;
                    }
                    const settings = await updateLeagueDivisionSettingsAction(
                      league.id,
                      selected.id,
                      {
                        default_start_time: editStartTime,
                        tee_interval_minutes: editInterval,
                      }
                    );
                    if (!settings.ok) {
                      setMessage(settings.message);
                      return;
                    }
                    setMessage("Division updated.");
                    setEditOpen(false);
                    refresh();
                  });
                }}
              >
                Save Changes
              </button>
              <button
                type="button"
                className="h-10 rounded-xl border border-border px-4 text-sm font-semibold"
                onClick={() => setEditOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending}
                className="ml-auto h-10 rounded-xl border border-rose-300 px-4 text-sm font-semibold text-rose-700 disabled:opacity-50"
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
                    setEditOpen(false);
                    refresh();
                  });
                }}
              >
                Archive Division
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {enrollmentIssue ? (
        <EnrollmentResolutionDialog
          leagueId={league.id}
          issue={enrollmentIssue}
          onCancel={() => {
            setEnrollmentIssue(null);
            setPendingDivisionAssign(null);
          }}
          onEnrolled={async () => {
            const pendingAssign = pendingDivisionAssign;
            setEnrollmentIssue(null);
            setPendingDivisionAssign(null);
            if (!pendingAssign) {
              refresh();
              return;
            }
            const result = await assignPartnershipToDivisionAction(
              league.id,
              pendingAssign.partnershipId,
              pendingAssign.divisionId
            );
            if (!result.ok) {
              setMessage(result.message);
              return;
            }
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}
