"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  GripVertical,
  Printer,
  RefreshCw,
  UsersRound,
} from "lucide-react";
import {
  applyWeekSettingsAction,
  assignSubstituteAction,
  generateSeasonScheduleAction,
  loadFullSeasonAction,
  loadWeekScheduleAction,
  previewSeasonScheduleAction,
  previewWeekSettingsAction,
  removeSubstituteAction,
  saveScheduleNotesAction,
  saveWeekTeeTimesAction,
} from "@/app/dashboard/(hub)/leagues/schedule-actions";
import {
  finalizeLeagueWeekAction,
  previewFinalizeWeekAction,
  startLeagueWeekAction,
} from "@/app/dashboard/(hub)/handicaps/actions";
import {
  formatDisplayDate,
  formatDisplayTime,
} from "@/lib/leagues/schedule";
import type { League } from "@/lib/leagues/types";
import { formatGolferInitialLastName } from "@/lib/schedule/display-names";
import { cascadeTeeTimesAfterChange } from "@/lib/schedule/tee-time-adjust";
import type {
  FullSeasonScheduleView,
  ScheduleMatchup,
  WeekScheduleView,
  WeekSettingsApplyScope,
} from "@/lib/schedule/types";

type Mode = "weekly" | "season";

function formatClock(hhmm: string | null): string {
  if (!hhmm) return "—";
  return formatDisplayTime(hhmm);
}

export function LeagueSchedulePanel({
  league,
  clubhouseGolfers,
  guestGolfers,
}: {
  league: League;
  clubhouseGolfers: Array<{
    id: string;
    first_name: string;
    last_name: string;
  }>;
  guestGolfers: Array<{
    id: string;
    first_name: string;
    last_name: string;
    handicap: number | null;
  }>;
}) {
  const router = useRouter();
  const events = useMemo(
    () =>
      [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number),
    [league.events]
  );
  const [mode, setMode] = useState<Mode>("weekly");
  const [selectedEventId, setSelectedEventId] = useState(
    events[0]?.id ?? ""
  );
  const [week, setWeek] = useState<WeekScheduleView | null>(null);
  const [season, setSeason] = useState<FullSeasonScheduleView | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [notes, setNotes] = useState(league.schedule_notes ?? "");
  const [pending, startTransition] = useTransition();
  const [dragMatchupId, setDragMatchupId] = useState<string | null>(null);
  const [subTarget, setSubTarget] = useState<{
    participantId: string;
    label: string;
  } | null>(null);
  const [subGolferId, setSubGolferId] = useState("");
  const [subGuestId, setSubGuestId] = useState("");
  const [confirmHistorical, setConfirmHistorical] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const [weekDate, setWeekDate] = useState("");
  const [weekStart, setWeekStart] = useState("");
  const [weekInterval, setWeekInterval] = useState(7);
  const [weekHoles, setWeekHoles] = useState<9 | 18>(18);
  const [applyScope, setApplyScope] =
    useState<WeekSettingsApplyScope>("this");
  const [settingsPreview, setSettingsPreview] = useState<string | null>(null);

  function refreshWeek(eventId: string) {
    startTransition(async () => {
      const result = await loadWeekScheduleAction(league.id, eventId);
      if (!result.ok) {
        setMessage(result.message);
        setWeek(null);
        return;
      }
      setWeek(result.week);
      setMessage(null);
    });
  }

  function refreshSeason() {
    startTransition(async () => {
      const result = await loadFullSeasonAction(league.id);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setSeason(result.view);
      setNotes(result.view.schedule_notes);
    });
  }

  useEffect(() => {
    if (selectedEventId) refreshWeek(selectedEventId);
    const ev = events.find((e) => e.id === selectedEventId);
    if (ev) {
      setWeekDate(ev.event_date);
      setWeekStart(ev.start_time?.slice(0, 5) ?? "");
      setWeekInterval(ev.tee_interval_minutes ?? league.tee_interval_minutes ?? 7);
      setWeekHoles((ev.holes === 9 ? 9 : 18) as 9 | 18);
      setSettingsPreview(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEventId, league.id]);

  useEffect(() => {
    if (mode === "season") refreshSeason();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, league.id]);

  function onGenerate() {
    setMessage(null);
    setPreview(null);
    startTransition(async () => {
      const pre = await previewSeasonScheduleAction(league.id);
      if (!pre.ok) {
        setMessage(pre.message);
        if (pre.conflicts?.length) {
          setPreview(pre.conflicts.join("\n"));
        }
        return;
      }
      setPreview(
        `Will write ${pre.weeks} weeks (${pre.matchupCount} matchups).\nSample: ${pre.sampleLabels.join(", ")}${
          pre.warnings.length ? `\nWarnings: ${pre.warnings.join("; ")}` : ""
        }`
      );
      const confirmed = window.confirm(
        "Generate or regenerate the full-season partnership schedule? Existing future matchups will be replaced. Weeks with scores stay protected unless you confirm separately."
      );
      if (!confirmed) return;
      const result = await generateSeasonScheduleAction(league.id, {
        regenerateFutureOnly: true,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setMessage(`Generated schedule for ${result.weeksWritten} week(s).`);
      refreshWeek(selectedEventId);
      if (mode === "season") refreshSeason();
      router.refresh();
    });
  }

  function onCascadeTeeTime(matchupId: string, newTime: string) {
    if (!week) return;
    const slots = week.matchups.map((m) => ({
      id: m.id,
      teeTime: m.tee_time ?? "00:00",
      sessionIndex: m.session_index,
    }));
    const { slots: next } = cascadeTeeTimesAfterChange({
      slots,
      changedSlotId: matchupId,
      newTeeTime: newTime,
      intervalMinutes:
        events.find((e) => e.id === week.event_id)?.tee_interval_minutes ??
        league.tee_interval_minutes ??
        7,
    });
    const byId = new Map(next.map((s) => [s.id, s.teeTime]));
    setWeek({
      ...week,
      matchups: week.matchups.map((m) => ({
        ...m,
        tee_time: byId.get(m.id) ?? m.tee_time,
      })),
    });
  }

  function swapMatchups(aId: string, bId: string) {
    if (!week || aId === bId) return;
    const copy = week.matchups.map((m) => ({ ...m }));
    const ai = copy.findIndex((m) => m.id === aId);
    const bi = copy.findIndex((m) => m.id === bId);
    if (ai < 0 || bi < 0) return;
    const aTime = copy[ai].tee_time;
    const aSlot = copy[ai].slot_index;
    const aSession = copy[ai].session_index;
    copy[ai] = {
      ...copy[ai],
      tee_time: copy[bi].tee_time,
      slot_index: copy[bi].slot_index,
      session_index: copy[bi].session_index,
    };
    copy[bi] = {
      ...copy[bi],
      tee_time: aTime,
      slot_index: aSlot,
      session_index: aSession,
    };
    const next = {
      ...week,
      matchups: copy.sort((a, b) => a.slot_index - b.slot_index),
    };
    setWeek(next);
    startTransition(async () => {
      const result = await saveWeekTeeTimesAction({
        leagueId: league.id,
        eventId: week.event_id,
        matchups: next.matchups.map((m) => ({
          id: m.id,
          tee_time: m.tee_time ?? "",
          slot_index: m.slot_index,
          session_index: m.session_index,
        })),
      });
      if (!result.ok) setMessage(result.message);
      else setMessage("Matchup order saved.");
    });
  }

  function saveCurrentWeekTeeTimes() {
    if (!week) return;
    startTransition(async () => {
      const result = await saveWeekTeeTimesAction({
        leagueId: league.id,
        eventId: week.event_id,
        matchups: week.matchups.map((m) => ({
          id: m.id,
          tee_time: m.tee_time ?? "",
          slot_index: m.slot_index,
          session_index: m.session_index,
        })),
      });
      if (!result.ok) setMessage(result.message);
      else setMessage("Tee times saved.");
    });
  }

  function renderMatchupLine(m: ScheduleMatchup) {
    const sideA = m.participants.filter((p) => p.side === "a");
    const sideB = m.participants.filter((p) => p.side === "b");
    const left =
      sideA.length === 0
        ? "BYE"
        : sideA
            .map((p) =>
              formatGolferInitialLastName(p, { isSubstitute: p.is_substitute })
            )
            .join(" / ");
    const right =
      m.is_bye || sideB.length === 0
        ? "BYE"
        : sideB
            .map((p) =>
              formatGolferInitialLastName(p, { isSubstitute: p.is_substitute })
            )
            .join(" / ");
    return (
      <span>
        <span className="font-medium text-foreground">{left}</span>
        <span className="mx-2 font-semibold text-muted-foreground">VS.</span>
        <span className="font-medium text-foreground">{right}</span>
      </span>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-bold text-foreground">League schedule</h2>
          <p className="text-sm text-muted-foreground">
            Weekly tee sheet, full-season grid, PDF download, and substitutes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMode("weekly")}
            className={
              mode === "weekly"
                ? "rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white"
                : "rounded-xl border border-border px-3 py-2 text-sm font-semibold text-muted-foreground"
            }
          >
            Weekly Schedule
          </button>
          <button
            type="button"
            onClick={() => setMode("season")}
            className={
              mode === "season"
                ? "rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white"
                : "rounded-xl border border-border px-3 py-2 text-sm font-semibold text-muted-foreground"
            }
          >
            Full Season Schedule
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onGenerate}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" />
            Generate Schedule
          </button>
          {mode === "weekly" && selectedEventId ? (
            <>
              <button
                type="button"
                disabled={pending}
                className="rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground disabled:opacity-50"
                onClick={() => {
                  startTransition(async () => {
                    const result = await startLeagueWeekAction(
                      league.id,
                      selectedEventId
                    );
                    if (!result.ok) setMessage(result.message);
                    else {
                      setMessage(
                        result.alreadyStarted
                          ? "Week already started — handicaps locked."
                          : `Week started. Locked ${result.lockedCount} handicap snapshot(s).`
                      );
                      router.refresh();
                    }
                  });
                }}
              >
                Start Week
              </button>
              <button
                type="button"
                disabled={pending}
                className="rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => {
                  startTransition(async () => {
                    const pre = await previewFinalizeWeekAction(
                      league.id,
                      selectedEventId
                    );
                    if (!pre.ok) {
                      setMessage(pre.message);
                      return;
                    }
                    const p = pre.preview;
                    const summary = [
                      `Expected scorecards: ${p.expectedScorecards}`,
                      `Submitted: ${p.submittedScorecards}`,
                      `Incomplete: ${p.incompleteScorecards}`,
                      `Missing: ${p.missingScorecards}`,
                      `Eligible HCP rounds: ${p.eligibleHandicapRounds}`,
                      `Substitutes: ${p.substituteRounds}`,
                      `Guests: ${p.guestRounds}`,
                      p.outstandingIssues.length
                        ? `Issues: ${p.outstandingIssues.join("; ")}`
                        : "No outstanding blockers",
                    ].join("\n");
                    setPreview(summary);
                    if (!p.canFinalize) {
                      setMessage("Week is not ready to finalize. Review the preview.");
                      return;
                    }
                    if (
                      !window.confirm(
                        `${summary}\n\nFinalize this league week and process eligible handicap rounds?`
                      )
                    ) {
                      return;
                    }
                    const result = await finalizeLeagueWeekAction(
                      league.id,
                      selectedEventId,
                      true
                    );
                    if (!result.ok) setMessage(result.message);
                    else {
                      setMessage(
                        `Week finalized. Processed ${result.processed} round(s); updated ${result.updatedGolfers} golfer handicap(s).`
                      );
                      router.refresh();
                    }
                  });
                }}
              >
                Finalize Week
              </button>
            </>
          ) : null}
          {mode === "weekly" && selectedEventId ? (
            <>
              <a
                href={`/api/leagues/${league.id}/schedule/weekly-pdf?eventId=${selectedEventId}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted"
              >
                <Download className="h-4 w-4" />
                Download PDF
              </a>
              <button
                type="button"
                onClick={() =>
                  window.open(
                    `/api/leagues/${league.id}/schedule/weekly-pdf?eventId=${selectedEventId}`,
                    "_blank"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground"
              >
                <Printer className="h-4 w-4" />
                Print
              </button>
            </>
          ) : null}
          {mode === "season" ? (
            <>
              <a
                href={`/api/leagues/${league.id}/schedule/season-pdf`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground"
              >
                <Download className="h-4 w-4" />
                Download PDF
              </a>
              <button
                type="button"
                onClick={() =>
                  window.open(
                    `/api/leagues/${league.id}/schedule/season-pdf`,
                    "_blank"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground"
              >
                <Printer className="h-4 w-4" />
                Print
              </button>
            </>
          ) : null}
        </div>
      </div>

      {message ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          {message}
        </div>
      ) : null}
      {preview ? (
        <pre className="overflow-x-auto rounded-xl border border-border bg-muted px-4 py-3 text-xs text-muted-foreground whitespace-pre-wrap">
          {preview}
        </pre>
      ) : null}

      {mode === "weekly" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="mb-1 block font-medium text-muted-foreground">Week</span>
              <select
                className="h-10 rounded-xl border border-border px-3"
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
              >
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    Week {e.week_number} · {formatDisplayDate(e.event_date)}
                  </option>
                ))}
              </select>
            </label>
            {week ? (
              <p className="text-sm text-muted-foreground">
                {formatDisplayDate(week.event_date)} · starting{" "}
                {formatClock(week.start_time)} · {week.holes} holes ·{" "}
                {week.status}
              </p>
            ) : null}
            {week?.matchups?.length ? (
              <button
                type="button"
                disabled={pending}
                onClick={saveCurrentWeekTeeTimes}
                className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Save Changes
              </button>
            ) : null}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 w-10" aria-label="Drag" />
                  <th className="px-3 py-2">Tee time</th>
                  <th className="px-3 py-2">Matchup</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {(week?.matchups ?? []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-3 py-10 text-center text-muted-foreground"
                    >
                      No matchups yet. Select partnerships for this league, then
                      use Generate Schedule.
                    </td>
                  </tr>
                ) : (
                  week!.matchups.map((m) => (
                    <tr
                      key={m.id}
                      className="border-b border-border last:border-0"
                      draggable
                      onDragStart={() => setDragMatchupId(m.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragMatchupId) swapMatchups(dragMatchupId, m.id);
                        setDragMatchupId(null);
                      }}
                    >
                      <td className="px-3 py-3 text-muted-foreground">
                        <button
                          type="button"
                          className="cursor-grab p-1"
                          aria-label="Drag matchup"
                          title="Drag to swap with another tee time"
                        >
                          <GripVertical className="h-4 w-4" />
                        </button>
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="time"
                          className="h-9 rounded-lg border border-border px-2"
                          value={m.tee_time ?? ""}
                          onChange={(e) =>
                            onCascadeTeeTime(m.id, e.target.value)
                          }
                        />
                      </td>
                      <td className="px-3 py-3">{renderMatchupLine(m)}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          {m.participants.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              className="rounded-lg border border-border px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-fairway-soft/40"
                              onClick={() =>
                                setSubTarget({
                                  participantId: p.id,
                                  label: formatGolferInitialLastName(p, {
                                    isSubstitute: p.is_substitute,
                                  }),
                                })
                              }
                            >
                              {p.is_substitute ? "Change SUB" : "Add SUB"}
                            </button>
                          ))}
                          <select
                            className="h-8 rounded-lg border border-border px-2 text-xs"
                            defaultValue=""
                            aria-label="Move matchup to another tee time"
                            onChange={(e) => {
                              if (e.target.value) {
                                swapMatchups(m.id, e.target.value);
                                e.target.value = "";
                              }
                            }}
                          >
                            <option value="">Move / swap…</option>
                            {week!.matchups
                              .filter((x) => x.id !== m.id)
                              .map((x) => (
                                <option key={x.id} value={x.id}>
                                  Swap with {formatClock(x.tee_time)}
                                </option>
                              ))}
                          </select>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Per-week settings (completed weeks remain editable with warning) */}
          {week ? (
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground">
                Edit week settings
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Completed weeks stay editable. Date changes keep weekly spacing
                when applied to multiple weeks. Substitutions are never copied
                to other weeks.
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <label className="text-sm">
                  Date
                  <input
                    type="date"
                    className="mt-1 block h-9 rounded-lg border border-border px-2"
                    value={weekDate}
                    onChange={(e) => setWeekDate(e.target.value)}
                  />
                </label>
                <label className="text-sm">
                  Start time
                  <input
                    type="time"
                    className="mt-1 block h-9 rounded-lg border border-border px-2"
                    value={weekStart}
                    onChange={(e) => setWeekStart(e.target.value)}
                  />
                </label>
                <label className="text-sm">
                  Tee interval (min)
                  <input
                    type="number"
                    min={1}
                    max={60}
                    className="mt-1 block h-9 w-24 rounded-lg border border-border px-2"
                    value={weekInterval}
                    onChange={(e) =>
                      setWeekInterval(Number(e.target.value) || 7)
                    }
                  />
                </label>
                <label className="text-sm">
                  Holes
                  <select
                    className="mt-1 block h-9 rounded-lg border border-border px-2"
                    value={weekHoles}
                    onChange={(e) =>
                      setWeekHoles(Number(e.target.value) as 9 | 18)
                    }
                  >
                    <option value={9}>9</option>
                    <option value={18}>18</option>
                  </select>
                </label>
                <label className="text-sm">
                  Apply scope
                  <select
                    className="mt-1 block h-9 rounded-lg border border-border px-2"
                    value={applyScope}
                    onChange={(e) =>
                      setApplyScope(e.target.value as WeekSettingsApplyScope)
                    }
                  >
                    <option value="this">This week only</option>
                    <option value="following">
                      This week and all following weeks
                    </option>
                    <option value="all">All weeks</option>
                  </select>
                </label>
              </div>
              {settingsPreview ? (
                <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-muted p-3 text-xs text-muted-foreground">
                  {settingsPreview}
                </pre>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  className="rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground disabled:opacity-50"
                  onClick={() => {
                    startTransition(async () => {
                      const result = await previewWeekSettingsAction({
                        leagueId: league.id,
                        eventId: week.event_id,
                        scope: applyScope,
                        patch: {
                          event_date: weekDate,
                          start_time: weekStart,
                          tee_interval_minutes: weekInterval,
                          holes: weekHoles,
                          first_tee_time: weekStart || null,
                        },
                      });
                      if (!result.ok) {
                        setMessage(result.message);
                        return;
                      }
                      setSettingsPreview(
                        result.affected
                          .map(
                            (a) =>
                              `Week ${a.weekNumber}: ${a.fromDate} → ${a.toDate}${
                                a.hasScores ? " [has scores]" : ""
                              } (${a.status})`
                          )
                          .join("\n")
                      );
                    });
                  }}
                >
                  Preview affected weeks
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className="rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  onClick={() => {
                    if (
                      week.status === "completed" &&
                      !window.confirm(
                        "This week is completed. Editing may affect historical results. Continue?"
                      )
                    ) {
                      return;
                    }
                    startTransition(async () => {
                      const patch = {
                        event_date: weekDate,
                        start_time: weekStart,
                        tee_interval_minutes: weekInterval,
                        holes: weekHoles,
                        first_tee_time: weekStart || null,
                      };
                      let result = await applyWeekSettingsAction({
                        leagueId: league.id,
                        eventId: week.event_id,
                        scope: applyScope,
                        patch,
                      });
                      if (
                        !result.ok &&
                        "requiresScoreConfirm" in result &&
                        result.requiresScoreConfirm
                      ) {
                        const ok = window.confirm(
                          `${result.message}\n\nScores will not be deleted. Apply anyway?`
                        );
                        if (!ok) return;
                        result = await applyWeekSettingsAction({
                          leagueId: league.id,
                          eventId: week.event_id,
                          scope: applyScope,
                          patch,
                          confirmAffectsScores: true,
                        });
                      }
                      if (!result.ok) {
                        setMessage(result.message);
                        return;
                      }
                      setMessage(`Updated ${result.updated} week(s).`);
                      setSettingsPreview(null);
                      refreshWeek(week.event_id);
                      router.refresh();
                    });
                  }}
                >
                  Apply settings
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h3 className="text-center text-base font-bold text-foreground">
              {season?.clubhouse_name}
            </h3>
            <p className="text-center text-sm font-semibold text-foreground">
              {season?.season_year} {season?.league_name}
            </p>
            <p className="mb-3 text-center text-xs text-muted-foreground">
              Season Schedule
            </p>
            {!season || season.weeks.every((w) => w.cells.length === 0) ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No full-season matchups yet. Generate a schedule first.
              </p>
            ) : (
              <table className="min-w-full border-collapse text-center text-xs">
                <thead>
                  <tr>
                    <th className="border border-border px-2 py-1">Date</th>
                    {season.tee_times.map((t) => (
                      <th key={t} className="border border-border px-2 py-1">
                        {formatClock(t)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {season.weeks.map((w) => {
                    const byTee = new Map(
                      w.cells.map((c) => [c.tee_time, c])
                    );
                    return (
                      <tr key={w.event_id}>
                        <td className="border border-border px-2 py-1 font-medium">
                          {formatDisplayDate(w.event_date)}
                        </td>
                        {season.tee_times.map((t) => {
                          const cell = byTee.get(t);
                          return (
                            <td
                              key={`${w.event_id}-${t}`}
                              className="border border-border px-2 py-1"
                            >
                              {cell ? (
                                <button
                                  type="button"
                                  className="font-semibold text-fairway-dark hover:underline"
                                  onClick={() => {
                                    setSelectedEventId(w.event_id);
                                    setMode("weekly");
                                  }}
                                >
                                  {cell.label}
                                </button>
                              ) : (
                                ""
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {season?.teams?.length ? (
              <div className="mt-4 grid gap-1 sm:grid-cols-2">
                {season.teams.map((t) => (
                  <p key={t.partnership_id} className="text-xs text-muted-foreground">
                    <span className="font-semibold">{t.team_number}.</span>{" "}
                    {t.members
                      .map((m) => formatGolferInitialLastName(m))
                      .join(" / ")}
                  </p>
                ))}
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-foreground">
              League notes and rules
            </h3>
            <textarea
              className="mt-2 min-h-28 w-full rounded-xl border border-border p-3 text-sm"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes for the printed season schedule…"
            />
            <button
              type="button"
              disabled={pending}
              className="mt-2 rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              onClick={() => {
                startTransition(async () => {
                  const result = await saveScheduleNotesAction(
                    league.id,
                    notes
                  );
                  if (!result.ok) setMessage(result.message);
                  else setMessage("Schedule notes saved.");
                });
              }}
            >
              Save notes
            </button>
          </div>
        </div>
      )}

      {subTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-card p-5 shadow-xl">
            <div className="flex items-center gap-2">
              <UsersRound className="h-5 w-5 text-fairway" />
              <h3 className="text-lg font-bold text-foreground">
                Substitute for {subTarget.label}
              </h3>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Applies to this league week only. Permanent partnership membership
              is unchanged.
            </p>
            <label className="mt-4 block text-sm">
              Registered clubhouse golfer
              <select
                className="mt-1 h-10 w-full rounded-xl border border-border px-3"
                value={subGolferId}
                onChange={(e) => {
                  setSubGolferId(e.target.value);
                  setSubGuestId("");
                }}
              >
                <option value="">Select golfer…</option>
                {clubhouseGolfers.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.last_name}, {g.first_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-sm">
              Or guest golfer
              <select
                className="mt-1 h-10 w-full rounded-xl border border-border px-3"
                value={subGuestId}
                onChange={(e) => {
                  setSubGuestId(e.target.value);
                  setSubGolferId("");
                }}
              >
                <option value="">Select guest…</option>
                {guestGolfers.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.last_name}, {g.first_name}
                    {g.handicap != null ? ` (HCP ${g.handicap})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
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
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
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
                className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white"
                onClick={() => {
                  startTransition(async () => {
                    const result = await assignSubstituteAction({
                      leagueId: league.id,
                      eventId: selectedEventId,
                      matchupParticipantId: subTarget.participantId,
                      replacementGolferId: subGolferId || null,
                      guestGolferId: subGuestId || null,
                      confirmHistorical,
                      correctionReason: correctionReason.trim() || undefined,
                    });
                    if (!result.ok) {
                      setMessage(result.message);
                      return;
                    }
                    setSubTarget(null);
                    setSubGolferId("");
                    setSubGuestId("");
                    setConfirmHistorical(false);
                    setCorrectionReason("");
                    refreshWeek(selectedEventId);
                  });
                }}
              >
                Assign substitute
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
                onClick={() => {
                  startTransition(async () => {
                    const result = await removeSubstituteAction({
                      leagueId: league.id,
                      eventId: selectedEventId,
                      matchupParticipantId: subTarget.participantId,
                    });
                    if (!result.ok) {
                      setMessage(result.message);
                      return;
                    }
                    setSubTarget(null);
                    refreshWeek(selectedEventId);
                  });
                }}
              >
                Restore original
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
                onClick={() => setSubTarget(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
