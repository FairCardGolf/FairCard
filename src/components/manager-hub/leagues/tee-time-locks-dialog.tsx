"use client";

import { useEffect, useState, useTransition } from "react";
import {
  deleteTeeTimeLockAction,
  listTeeTimeLocksAction,
  saveTeeTimeLockAction,
} from "@/app/dashboard/(hub)/leagues/schedule-actions";
import type { LeagueTeamNumber } from "@/lib/schedule/types";
import {
  formatLockPosition,
  type TeeLockApplyScope,
  type TeeLockPositionCode,
  type TeeTimeLock,
} from "@/lib/schedule/tee-time-locks";

export function TeeTimeLocksDialog(props: {
  open: boolean;
  onClose: () => void;
  leagueId: string;
  divisionId?: string | null;
  teams: LeagueTeamNumber[];
  currentWeekNumber?: number | null;
}) {
  const [locks, setLocks] = useState<TeeTimeLock[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [teamId, setTeamId] = useState("");
  const [positionCode, setPositionCode] =
    useState<TeeLockPositionCode>("first");
  const [positionIndex, setPositionIndex] = useState(4);
  const [applyScope, setApplyScope] =
    useState<TeeLockApplyScope>("entire_season");
  const [weekNumber, setWeekNumber] = useState(props.currentWeekNumber ?? 1);

  function refresh() {
    startTransition(async () => {
      const result = await listTeeTimeLocksAction(
        props.leagueId,
        props.divisionId
      );
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setLocks(result.locks);
      setMessage(null);
    });
  }

  useEffect(() => {
    if (props.open) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.open, props.leagueId, props.divisionId]);

  if (!props.open) return null;

  const availableTeams = props.teams.filter((t) => t.league_team_id);

  function onSave() {
    const team = availableTeams.find((t) => t.league_team_id === teamId);
    if (!team?.league_team_id) {
      setMessage("Select a partnership.");
      return;
    }
    startTransition(async () => {
      const result = await saveTeeTimeLockAction({
        leagueId: props.leagueId,
        divisionId: props.divisionId,
        leagueTeamId: team.league_team_id!,
        partnershipId: team.partnership_id,
        positionCode,
        positionIndex: positionCode === "index" ? positionIndex : null,
        applyScope,
        weekNumber: applyScope === "selected_week" ? weekNumber : null,
        active: true,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setMessage("Tee time lock saved.");
      setTeamId("");
      refresh();
    });
  }

  function onRemove(lockId: string) {
    startTransition(async () => {
      const result = await deleteTeeTimeLockAction({
        leagueId: props.leagueId,
        lockId,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setMessage("Lock removed.");
      refresh();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-foreground">
              Tee Time Locks
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Lock a partnership to a tee position (first, last, or numbered).
              Opponents keep rotating. Positions follow the week&apos;s start
              time and interval.
            </p>
          </div>
          <button
            type="button"
            onClick={props.onClose}
            className="rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted"
          >
            Close
          </button>
        </div>

        {message ? (
          <p className="mt-3 whitespace-pre-line rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
            {message}
          </p>
        ) : null}

        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Existing locks
          </p>
          {locks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No locks yet.</p>
          ) : (
            <ul className="space-y-2">
              {locks.map((lock) => (
                <li
                  key={lock.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      #{lock.team_number ?? "?"}{" "}
                      {lock.partnership_name ?? lock.partnership_id}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatLockPosition(lock)} ·{" "}
                      {lock.apply_scope === "entire_season"
                        ? "Entire season"
                        : lock.apply_scope === "remaining"
                          ? "Remaining weeks"
                          : `Week ${lock.week_number}`}
                      {!lock.active ? " · Inactive" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onRemove(lock.id)}
                    className="rounded-lg border border-border px-2 py-1 text-xs hover:bg-muted disabled:opacity-50"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-5 space-y-3 border-t border-border pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Add lock
          </p>
          <label className="block text-sm">
            Partnership
            <select
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2"
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
            >
              <option value="">Select…</option>
              {availableTeams.map((t) => (
                <option key={t.league_team_id!} value={t.league_team_id!}>
                  #{t.team_number} {t.partnership_name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Tee position
            <select
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2"
              value={positionCode}
              onChange={(e) =>
                setPositionCode(e.target.value as TeeLockPositionCode)
              }
            >
              <option value="first">First tee time</option>
              <option value="second">Second tee time</option>
              <option value="third">Third tee time</option>
              <option value="last">Last tee time</option>
              <option value="index">Specific position #</option>
            </select>
          </label>
          {positionCode === "index" ? (
            <label className="block text-sm">
              Position number
              <input
                type="number"
                min={1}
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2"
                value={positionIndex}
                onChange={(e) => setPositionIndex(Number(e.target.value) || 1)}
              />
            </label>
          ) : null}
          <label className="block text-sm">
            Applies to
            <select
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2"
              value={applyScope}
              onChange={(e) =>
                setApplyScope(e.target.value as TeeLockApplyScope)
              }
            >
              <option value="entire_season">Entire season</option>
              <option value="remaining">Remaining eligible weeks</option>
              <option value="selected_week">Selected week only</option>
            </select>
          </label>
          {applyScope === "selected_week" ? (
            <label className="block text-sm">
              Week number
              <input
                type="number"
                min={1}
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2"
                value={weekNumber}
                onChange={(e) => setWeekNumber(Number(e.target.value) || 1)}
              />
            </label>
          ) : null}
          <button
            type="button"
            disabled={pending}
            onClick={onSave}
            className="w-full rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            Save lock
          </button>
        </div>
      </div>
    </div>
  );
}
