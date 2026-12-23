"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addPairingGroupAction,
  assignPairingPlayerAction,
  generatePairingsAction,
  publishPairingsAction,
  removePairingGroupAction,
  removePairingPlayerAction,
  updatePairingGroupAction,
} from "@/app/dashboard/leagues/actions";
import { PartnersPairingsPanel } from "@/components/manager-hub/leagues/partners-pairings-panel";
import { formatDisplayDate, formatDisplayTime } from "@/lib/leagues/schedule";
import type { League, LeagueEvent, LeaguePairing } from "@/lib/leagues/types";
import type { Partnership } from "@/lib/partners/types";
import { EnrollmentResolutionDialog } from "@/components/manager-hub/leagues/enrollment-resolution-dialog";
import type { LeagueEnrollmentIssue } from "@/lib/schedule/enrollment-types";

export function PairingsEditor({
  league,
  event,
  pairings: initialPairings,
  partnerships = [],
  selectedPartnershipIds = [],
  scheduleManaged = false,
}: {
  league: League;
  event: LeagueEvent;
  pairings: LeaguePairing[];
  partnerships?: Partnership[];
  selectedPartnershipIds?: string[];
  /** When true, Schedule is authoritative — block conflicting Pairings edits. */
  scheduleManaged?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [enrollmentIssue, setEnrollmentIssue] =
    useState<LeagueEnrollmentIssue | null>(null);
  const [enrollmentContinue, setEnrollmentContinue] = useState<
    (() => void) | null
  >(null);
  const [firstTeeTime, setFirstTeeTime] = useState(
    event.first_tee_time || event.start_time || league.default_start_time
  );
  const [intervalMinutes, setIntervalMinutes] = useState(
    event.tee_interval_minutes || league.tee_interval_minutes || 7
  );
  const [groupCount, setGroupCount] = useState(
    event.groups_count_override ||
      Math.max(initialPairings.length, 4)
  );
  const published = initialPairings.some((p) => p.status === "published");

  function run(
    action: () => Promise<{
      ok: boolean;
      message?: string;
      enrollment?: LeagueEnrollmentIssue;
    }>
  ) {
    setMessage(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        if (result.enrollment) {
          setEnrollmentIssue(result.enrollment);
          setEnrollmentContinue(() => () => run(action));
          return;
        }
        setMessage(result.message || "Something went wrong.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="text-sm font-medium text-fairway">
          <Link href="/dashboard/leagues" className="hover:underline">
            Leagues
          </Link>
          <span className="text-muted-foreground"> / </span>
          <Link
            href={`/dashboard/leagues/${league.id}?tab=schedule`}
            className="hover:underline"
          >
            {league.name}
          </Link>
          <span className="text-muted-foreground"> / </span>
          Pairings
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
          Week {event.week_number} pairings
        </h1>
        <p className="mt-1 text-muted-foreground">
          {formatDisplayDate(event.event_date)} ·{" "}
          {formatDisplayTime(event.start_time)} · {league.name}
        </p>
      </div>

      {scheduleManaged ? (
        <div className="rounded-xl border border-fairway/30 bg-fairway-soft/40 px-4 py-3 text-sm text-foreground dark:bg-fairway/10">
          <p className="font-semibold">Groups are managed from Schedule</p>
          <p className="mt-1 text-muted-foreground">
            Golfer assignments, tee times, partnerships and substitutes come
            from the league Schedule. Publish here for Live Scoring — change
            assignments on the Schedule page.
          </p>
          <Link
            href={`/dashboard/leagues/${league.id}?tab=schedule`}
            className="mt-2 inline-flex h-9 items-center rounded-xl bg-fairway px-3 text-sm font-semibold text-white"
          >
            Edit Schedule
          </Link>
        </div>
      ) : null}

      {message ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {message}
        </div>
      ) : null}

      {!scheduleManaged ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-bold text-foreground">
            Night tee time controls
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Legacy Pairings-only week. Prefer building the Schedule first for
            new leagues so groups stay in sync with Scoring.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-medium text-muted-foreground">
              First tee time
              <input
                type="time"
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={firstTeeTime}
                onChange={(e) => setFirstTeeTime(e.target.value)}
              />
            </label>
            <label className="text-sm font-medium text-muted-foreground">
              Interval (minutes)
              <input
                type="number"
                min={1}
                max={60}
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              />
            </label>
            <label className="text-sm font-medium text-muted-foreground">
              Number of groups
              <input
                type="number"
                min={1}
                max={200}
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={groupCount}
                onChange={(e) => setGroupCount(Number(e.target.value))}
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              className="inline-flex h-10 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
              onClick={() =>
                run(() =>
                  generatePairingsAction(league.id, event.id, {
                    firstTeeTime,
                    intervalMinutes,
                    groupCount,
                    overwrite: false,
                  })
                )
              }
            >
              Automatic pairings
            </button>
            <button
              type="button"
              disabled={pending}
              className="inline-flex h-10 items-center rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 disabled:opacity-50"
              onClick={() => {
                const ok = window.confirm(
                  "Regenerate tee times and overwrite existing group assignments for this night?"
                );
                if (!ok) return;
                run(() =>
                  generatePairingsAction(league.id, event.id, {
                    firstTeeTime,
                    intervalMinutes,
                    groupCount,
                    overwrite: true,
                  })
                );
              }}
            >
              Regenerate tee times
            </button>
            <button
              type="button"
              disabled={pending}
              className="inline-flex h-10 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-muted-foreground disabled:opacity-50"
              onClick={() =>
                run(() => addPairingGroupAction(league.id, event.id))
              }
            >
              Add group
            </button>
          </div>
        </section>
      ) : null}

      {!scheduleManaged ? (
        <PartnersPairingsPanel
          leagueId={league.id}
          eventId={event.id}
          firstTeeTime={firstTeeTime}
          intervalMinutes={intervalMinutes}
          partnerships={partnerships}
          initialSelectedIds={selectedPartnershipIds}
          hasExistingPairings={initialPairings.length > 0}
        />
      ) : null}

      <section className="space-y-3">
        {initialPairings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
            {scheduleManaged
              ? "No groups yet. Save a Schedule with tee times to populate Pairings automatically."
              : "No pairings yet. Generate automatic pairings or add a group manually."}
          </div>
        ) : (
          initialPairings.map((group) => (
            <div
              key={group.id}
              className="rounded-2xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="grid flex-1 gap-2 sm:grid-cols-3">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Group #
                    <input
                      type="number"
                      min={1}
                      disabled={scheduleManaged}
                      className="mt-1 h-10 w-full rounded-lg border border-border px-2 text-sm font-semibold text-foreground disabled:opacity-70"
                      defaultValue={group.group_number}
                      onBlur={(e) => {
                        if (scheduleManaged) return;
                        const value = Number(e.target.value);
                        if (value !== group.group_number) {
                          run(() =>
                            updatePairingGroupAction(
                              league.id,
                              event.id,
                              group.id,
                              { group_number: value }
                            )
                          );
                        }
                      }}
                    />
                  </label>
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Tee time
                    <input
                      type="time"
                      disabled={scheduleManaged}
                      className="mt-1 h-10 w-full rounded-lg border border-border px-2 text-sm text-foreground disabled:opacity-70"
                      defaultValue={group.tee_time ?? ""}
                      onBlur={(e) => {
                        if (scheduleManaged) return;
                        if (e.target.value !== (group.tee_time ?? "")) {
                          run(() =>
                            updatePairingGroupAction(
                              league.id,
                              event.id,
                              group.id,
                              { tee_time: e.target.value }
                            )
                          );
                        }
                      }}
                    />
                  </label>
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Label
                    <input
                      type="text"
                      disabled={scheduleManaged}
                      className="mt-1 h-10 w-full rounded-lg border border-border px-2 text-sm text-foreground disabled:opacity-70"
                      defaultValue={group.label ?? ""}
                      onBlur={(e) => {
                        if (scheduleManaged) return;
                        if (e.target.value !== (group.label ?? "")) {
                          run(() =>
                            updatePairingGroupAction(
                              league.id,
                              event.id,
                              group.id,
                              { label: e.target.value }
                            )
                          );
                        }
                      }}
                    />
                  </label>
                </div>
                {!scheduleManaged ? (
                  <button
                    type="button"
                    disabled={pending}
                    className="text-sm font-semibold text-rose-700 hover:underline disabled:opacity-50"
                    onClick={() => {
                      if (!window.confirm("Remove this group?")) return;
                      run(() =>
                        removePairingGroupAction(league.id, event.id, group.id)
                      );
                    }}
                  >
                    Remove
                  </button>
                ) : null}
              </div>

              <ul className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
                {group.players.length === 0 ? (
                  <li className="text-muted-foreground">
                    {scheduleManaged
                      ? "No golfers on this tee time yet. Assign them on the Schedule page."
                      : "No golfers assigned yet. Permanent FairCard golfer accounts will appear here after clubhouse enrollment."}
                  </li>
                ) : (
                  group.players.map((player) => (
                    <li
                      key={player.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <span>
                        {player.display_name ||
                          player.player_id ||
                          "Open slot"}
                        {player.team_slot
                          ? ` · Team slot ${player.team_slot}`
                          : ""}
                      </span>
                      {!scheduleManaged ? (
                        <button
                          type="button"
                          className="text-xs font-semibold text-muted-foreground hover:text-rose-700"
                          onClick={() =>
                            run(() =>
                              removePairingPlayerAction(
                                league.id,
                                event.id,
                                player.id
                              )
                            )
                          }
                        >
                          Remove
                        </button>
                      ) : null}
                    </li>
                  ))
                )}
              </ul>

              {!scheduleManaged ? (
                <form
                  className="mt-3 flex flex-col gap-2 sm:flex-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    const display_name = String(
                      data.get("display_name") ?? ""
                    ).trim();
                    if (!display_name) return;
                    run(() =>
                      assignPairingPlayerAction(league.id, event.id, group.id, {
                        display_name,
                        player_id: null,
                      })
                    );
                    e.currentTarget.reset();
                  }}
                >
                  <input
                    name="display_name"
                    placeholder="Add temporary name / placeholder"
                    className="h-10 flex-1 rounded-lg border border-border px-3 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={pending}
                    className="h-10 rounded-lg border border-border px-3 text-sm font-semibold text-muted-foreground disabled:opacity-50"
                  >
                    Add to group
                  </button>
                </form>
              ) : null}
            </div>
          ))
        )}
      </section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={pending}
          className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground disabled:opacity-50"
          onClick={() =>
            run(() => publishPairingsAction(league.id, event.id, false))
          }
        >
          Save Draft
        </button>
        <button
          type="button"
          disabled={pending}
          className="inline-flex h-11 items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
          onClick={() =>
            run(() => publishPairingsAction(league.id, event.id, true))
          }
        >
          {published ? "Publish updates" : "Publish Pairings"}
        </button>
      </div>

      <p className="text-xs text-muted-foreground">
        Scoring permission rule (server-ready): only authenticated golfers in
        the same published group may enter scores for others in that group.
        Permanent golfer accounts are not connected yet — join codes prepare
        mobile enrollment without granting manager access.
      </p>
      {enrollmentIssue ? (
        <EnrollmentResolutionDialog
          leagueId={league.id}
          issue={enrollmentIssue}
          onCancel={() => {
            setEnrollmentIssue(null);
            setEnrollmentContinue(null);
          }}
          onEnrolled={() => {
            const retry = enrollmentContinue;
            setEnrollmentIssue(null);
            setEnrollmentContinue(null);
            retry?.();
          }}
        />
      ) : null}
    </div>
  );
}
