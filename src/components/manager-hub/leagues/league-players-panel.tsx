"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, UserPlus, Users } from "lucide-react";
import {
  assessLeaguePlayerRemovalAction,
  enrollLeaguePlayersAction,
  listGuestAssignmentTargetsAction,
  listLeagueEnrollmentCandidatesAction,
  removeLeaguePlayerAction,
} from "@/app/dashboard/(hub)/leagues/actions";
import { assignSubstituteAction } from "@/app/dashboard/(hub)/leagues/schedule-actions";
import { createGuestGolferAction } from "@/app/dashboard/(hub)/players/guest-actions";
import { formatHandicap } from "@/lib/handicaps/format";
import type { League } from "@/lib/leagues/types";
import type {
  GuestAssignmentTarget,
  LeagueEnrollmentCandidate,
  LeaguePlayerRow,
  LeagueRemovalImpact,
} from "@/lib/leagues/players";

export function LeaguePlayersPanel({
  league,
  players,
  guestGolfers,
}: {
  league: League;
  players: LeaguePlayerRow[];
  guestGolfers: Array<{
    id: string;
    first_name: string;
    last_name: string;
    handicap: number | null;
  }>;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [addOpen, setAddOpen] = useState(false);
  const [guestOpen, setGuestOpen] = useState(false);
  const [candidates, setCandidates] = useState<LeagueEnrollmentCandidate[]>(
    []
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [removeTarget, setRemoveTarget] = useState<LeaguePlayerRow | null>(
    null
  );
  const [removeImpact, setRemoveImpact] = useState<LeagueRemovalImpact | null>(
    null
  );

  const activePlayers = useMemo(
    () => players.filter((p) => p.status !== "left"),
    [players]
  );

  function flashSuccess(text: string) {
    setMessage(null);
    setSuccess(text);
  }

  function openAddPlayers() {
    setMessage(null);
    setSuccess(null);
    setSearch("");
    setSelected(new Set());
    setAddOpen(true);
    startTransition(async () => {
      const result = await listLeagueEnrollmentCandidatesAction(league.id);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setCandidates(result.candidates);
    });
  }

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter((c) => {
      const hay = `${c.displayName} ${c.playerCode} ${c.email ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [candidates, search]);

  const selectableFiltered = filteredCandidates.filter((c) => c.selectable);
  const selectedCount = selected.size;

  function toggleSelect(id: string, selectable: boolean) {
    if (!selectable) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllVisible() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of selectableFiltered) next.add(c.id);
      return next;
    });
  }

  function deselectAll() {
    setSelected(new Set());
  }

  function confirmEnroll() {
    const ids = [...selected];
    if (ids.length === 0) {
      setMessage("Select at least one golfer.");
      return;
    }
    startTransition(async () => {
      const result = await enrollLeaguePlayersAction(league.id, ids);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      const skippedNote =
        result.skipped && result.skipped.length > 0
          ? ` (${result.skipped.length} skipped)`
          : "";
      flashSuccess(
        `Enrolled ${result.enrolled ?? ids.length} golfer${
          (result.enrolled ?? ids.length) === 1 ? "" : "s"
        }.${skippedNote}`
      );
      setAddOpen(false);
      setSelected(new Set());
      setSearch("");
      router.refresh();
    });
  }

  function beginRemove(player: LeaguePlayerRow) {
    setRemoveTarget(player);
    setRemoveImpact(null);
    setMessage(null);
    startTransition(async () => {
      const result = await assessLeaguePlayerRemovalAction(
        league.id,
        player.golferId
      );
      if (!result.ok) {
        setMessage(result.message);
        setRemoveTarget(null);
        return;
      }
      setRemoveImpact(result.impact);
    });
  }

  function confirmRemove(confirmImpact: boolean) {
    if (!removeTarget) return;
    startTransition(async () => {
      const result = await removeLeaguePlayerAction(
        league.id,
        removeTarget.golferId,
        confirmImpact
      );
      if (!result.ok) {
        if (result.impact) setRemoveImpact(result.impact);
        setMessage(result.message);
        return;
      }
      flashSuccess(
        `${removeTarget.displayName} removed from this league. Clubhouse membership and history are unchanged.`
      );
      setRemoveTarget(null);
      setRemoveImpact(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {message ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/40 dark:text-rose-300">
          {message}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          {success}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={openAddPlayers}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50"
        >
          <UserPlus className="h-4 w-4" />
          Add Players
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setMessage(null);
            setSuccess(null);
            setGuestOpen(true);
          }}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
        >
          <Users className="h-4 w-4" />
          Add Guest
        </button>
      </div>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Registered league golfers ({activePlayers.length})
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Permanent league members only. Temporary guest substitutes are managed
          per week and do not count toward this total.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Player</th>
                <th className="px-2 py-2">Player ID</th>
                <th className="px-2 py-2">Current HCP</th>
                <th className="px-2 py-2">Eligibility</th>
                <th className="px-2 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {activePlayers.map((player) => (
                <tr
                  key={player.membershipId}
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
                  <td className="px-2 py-3 text-muted-foreground">
                    {player.eligibility}
                  </td>
                  <td className="px-2 py-3">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => beginRemove(player)}
                      className="text-sm font-semibold text-rose-700 hover:underline disabled:opacity-50 dark:text-rose-400"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {activePlayers.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No golfers enrolled yet. Use Add Players to enroll from the
              clubhouse roster.
            </p>
          ) : null}
        </div>
      </section>

      {addOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-card p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-foreground">
                  Add Players
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Clubhouse golfers for {league.name}. Enrollment does not create
                  FairCard accounts or change handicaps.
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted"
                onClick={() => setAddOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, Player ID, or email"
                className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-3 text-sm outline-none focus:border-fairway"
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <button
                type="button"
                className="rounded-lg border border-border px-3 py-1.5 font-semibold hover:bg-muted"
                onClick={selectAllVisible}
                disabled={pending || selectableFiltered.length === 0}
              >
                Select All
              </button>
              <button
                type="button"
                className="rounded-lg border border-border px-3 py-1.5 font-semibold hover:bg-muted"
                onClick={deselectAll}
                disabled={pending || selectedCount === 0}
              >
                Deselect All
              </button>
              <span className="text-muted-foreground">
                {selectedCount} selected
              </span>
            </div>

            <ul className="mt-3 flex-1 divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {filteredCandidates.length === 0 ? (
                <li className="px-3 py-6 text-sm text-muted-foreground">
                  {pending
                    ? "Loading clubhouse golfers…"
                    : "No matching golfers."}
                </li>
              ) : (
                filteredCandidates.map((c) => {
                  const checked = selected.has(c.id);
                  return (
                    <li
                      key={c.id}
                      className={`flex items-start gap-3 px-3 py-3 text-sm ${
                        c.selectable ? "" : "bg-muted/40"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 accent-fairway"
                        checked={checked}
                        disabled={!c.selectable || pending}
                        onChange={() => toggleSelect(c.id, c.selectable)}
                        aria-label={`Select ${c.displayName}`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-foreground">
                          {c.displayName}
                        </p>
                        <p className="text-muted-foreground">
                          {c.playerCode || "No Player ID"} · HCP{" "}
                          {c.handicapLabel}
                        </p>
                        <p
                          className={`mt-0.5 text-xs ${
                            c.selectable
                              ? "text-muted-foreground"
                              : "font-medium text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {c.eligibilityLabel}
                          {c.blockReason && !c.selectable
                            ? ` — ${c.blockReason}`
                            : ""}
                        </p>
                      </div>
                    </li>
                  );
                })
              )}
            </ul>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending || selectedCount === 0}
                onClick={confirmEnroll}
                className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Add Selected Players
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {guestOpen ? (
        <AddGuestDialog
          league={league}
          guestGolfers={guestGolfers}
          pending={pending}
          startTransition={startTransition}
          onClose={() => setGuestOpen(false)}
          onMessage={setMessage}
          onSuccess={(text) => {
            flashSuccess(text);
            setGuestOpen(false);
            router.refresh();
          }}
        />
      ) : null}

      {removeTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-card p-5 shadow-xl">
            <h3 className="text-lg font-bold text-foreground">
              Remove {removeTarget.displayName}?
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              This removes league enrollment only. Clubhouse membership, FairCard
              account, handicap history, and historical scores stay intact.
            </p>
            {removeImpact?.warnings?.length ? (
              <ul className="mt-3 list-disc space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
                {removeImpact.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                className="rounded-xl bg-rose-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() =>
                  confirmRemove(Boolean(removeImpact?.requiresConfirmation))
                }
              >
                {removeImpact?.requiresConfirmation
                  ? "Confirm removal"
                  : "Remove"}
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
                onClick={() => {
                  setRemoveTarget(null);
                  setRemoveImpact(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AddGuestDialog({
  league,
  guestGolfers,
  pending,
  startTransition,
  onClose,
  onMessage,
  onSuccess,
}: {
  league: League;
  guestGolfers: Array<{
    id: string;
    first_name: string;
    last_name: string;
    handicap: number | null;
  }>;
  pending: boolean;
  startTransition: (cb: () => void) => void;
  onClose: () => void;
  onMessage: (msg: string) => void;
  onSuccess: (msg: string) => void;
}) {
  const events = useMemo(
    () =>
      [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number),
    [league.events]
  );
  const [mode, setMode] = useState<"existing" | "create">("existing");
  const [guestId, setGuestId] = useState("");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [handicap, setHandicap] = useState("");
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [targets, setTargets] = useState<GuestAssignmentTarget[]>([]);
  const [targetId, setTargetId] = useState("");
  const [confirmHistorical, setConfirmHistorical] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const [localGuests, setLocalGuests] = useState(guestGolfers);

  useEffect(() => {
    setLocalGuests(guestGolfers);
  }, [guestGolfers]);

  useEffect(() => {
    if (!eventId) {
      setTargets([]);
      setTargetId("");
      return;
    }
    let cancelled = false;
    startTransition(() => {
      void (async () => {
        const result = await listGuestAssignmentTargetsAction(
          league.id,
          eventId
        );
        if (cancelled) return;
        if (!result.ok) {
          onMessage(result.message);
          setTargets([]);
          setTargetId("");
          return;
        }
        setTargets(result.targets);
        setTargetId("");
      })();
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, league.id, onMessage, startTransition]);

  const selectedTarget = targets.find(
    (t) => t.matchupParticipantId === targetId
  );

  function assignGuest(
    resolvedGuestId: string,
    handicapSnapshot?: number | null
  ) {
    if (!eventId) {
      onMessage("Select a league week.");
      return;
    }
    if (!selectedTarget) {
      onMessage(
        "Select the registered golfer being replaced. If none appear, that week has no valid scheduled assignment."
      );
      return;
    }
    if (selectedTarget.alreadyHasSubstitute) {
      onMessage(
        "That position already has a substitute for this week. Restore the original player first, or choose another golfer."
      );
      return;
    }
    const guest = localGuests.find((g) => g.id === resolvedGuestId);
    const snap =
      handicapSnapshot !== undefined
        ? handicapSnapshot
        : (guest?.handicap ?? null);
    startTransition(() => {
      void (async () => {
        const result = await assignSubstituteAction({
          leagueId: league.id,
          eventId,
          matchupParticipantId: selectedTarget.matchupParticipantId,
          guestGolferId: resolvedGuestId,
          handicapSnapshot: snap,
          confirmHistorical,
          correctionReason: correctionReason.trim() || undefined,
        });
        if (!result.ok) {
          onMessage(result.message);
          return;
        }
        onSuccess(
          `Guest assigned for week ${selectedTarget.weekNumber} only. The original partnership stays intact for later weeks.`
        );
      })();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-card p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-foreground">Add Guest</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Temporary weekly substitute only. Guests never become permanent
              league or partnership members.
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className={
              mode === "existing"
                ? "rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white"
                : "rounded-xl border border-border px-3 py-2 text-sm font-semibold"
            }
            onClick={() => setMode("existing")}
          >
            Existing guest
          </button>
          <button
            type="button"
            className={
              mode === "create"
                ? "rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white"
                : "rounded-xl border border-border px-3 py-2 text-sm font-semibold"
            }
            onClick={() => setMode("create")}
          >
            Create guest
          </button>
        </div>

        {mode === "existing" ? (
          <label className="mt-4 block text-sm font-medium text-foreground">
            Guest roster
            <select
              className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3"
              value={guestId}
              onChange={(e) => setGuestId(e.target.value)}
            >
              <option value="">Select guest…</option>
              {localGuests.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.last_name}, {g.first_name}
                  {g.handicap != null ? ` (HCP ${g.handicap})` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <input
              className="h-11 rounded-xl border border-border bg-background px-3 text-sm"
              placeholder="First name"
              value={first}
              onChange={(e) => setFirst(e.target.value)}
            />
            <input
              className="h-11 rounded-xl border border-border bg-background px-3 text-sm"
              placeholder="Last name"
              value={last}
              onChange={(e) => setLast(e.target.value)}
            />
            <input
              className="h-11 rounded-xl border border-border bg-background px-3 text-sm"
              placeholder="Handicap"
              inputMode="decimal"
              value={handicap}
              onChange={(e) => setHandicap(e.target.value)}
            />
          </div>
        )}

        <label className="mt-4 block text-sm font-medium text-foreground">
          League week
          <select
            className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
          >
            {events.length === 0 ? (
              <option value="">No weeks scheduled</option>
            ) : (
              events.map((e) => (
                <option key={e.id} value={e.id}>
                  Week {e.week_number} · {e.event_date}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="mt-4 block text-sm font-medium text-foreground">
          Registered golfer being replaced
          <select
            className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
          >
            <option value="">
              {targets.length === 0
                ? "No valid scheduled assignments this week"
                : "Select golfer…"}
            </option>
            {targets.map((t) => (
              <option key={t.matchupParticipantId} value={t.matchupParticipantId}>
                {t.originalGolferName}
                {t.alreadyHasSubstitute ? " (already has SUB)" : ""}
              </option>
            ))}
          </select>
        </label>

        {selectedTarget ? (
          <div className="mt-3 rounded-xl border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            <p>
              Partnership:{" "}
              <span className="font-medium text-foreground">
                {selectedTarget.partnershipLabel ?? "—"}
              </span>
            </p>
            <p>
              Matchup:{" "}
              <span className="font-medium text-foreground">
                {selectedTarget.partnershipLabel ?? selectedTarget.matchupId}
              </span>
            </p>
            <p>
              Tee time:{" "}
              <span className="font-medium text-foreground">
                {selectedTarget.teeTime ?? "Not set"}
              </span>
            </p>
          </div>
        ) : eventId && targets.length === 0 ? (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
            This week has no valid scheduled assignment for a substitute. Generate
            or edit the schedule first rather than creating an invalid guest
            placement.
          </p>
        ) : null}

        <label className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={confirmHistorical}
            onChange={(e) => setConfirmHistorical(e.target.checked)}
          />
          Confirm if this week already has scores (retroactive correction)
        </label>
        {confirmHistorical ? (
          <label className="mt-3 block text-sm text-muted-foreground">
            Correction reason (required)
            <textarea
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
              rows={2}
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              placeholder="Why is this score being reattributed?"
            />
          </label>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending}
            className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => {
              if (mode === "existing") {
                if (!guestId) {
                  onMessage("Select a guest golfer.");
                  return;
                }
                assignGuest(guestId);
                return;
              }
              startTransition(() => {
                void (async () => {
                  if (!first.trim() || !last.trim()) {
                    onMessage("First and last name are required for a guest.");
                    return;
                  }
                  if (handicap.trim() === "") {
                    onMessage("Guest handicap is required.");
                    return;
                  }
                  const created = await createGuestGolferAction({
                    first_name: first.trim(),
                    last_name: last.trim(),
                    handicap: Number(handicap),
                  });
                  if (!created.ok) {
                    onMessage(created.message);
                    return;
                  }
                  setLocalGuests((prev) => [
                    ...prev,
                    {
                      id: created.guest.id,
                      first_name: created.guest.first_name,
                      last_name: created.guest.last_name,
                      handicap: created.guest.handicap,
                    },
                  ]);
                  setGuestId(created.guest.id);
                  setMode("existing");
                  assignGuest(created.guest.id, created.guest.handicap);
                })();
              });
            }}
          >
            Assign guest for week
          </button>
          <button
            type="button"
            className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
