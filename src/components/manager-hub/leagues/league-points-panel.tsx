"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  loadDivisionStandingsAction,
  loadWeeklyMatchPointsAction,
} from "@/app/dashboard/leagues/points-payout-actions";
import { courseSideLabel } from "@/lib/leagues/course-sides";
import type { LeagueDivision } from "@/lib/leagues/divisions";
import { formatDisplayDate } from "@/lib/leagues/schedule";
import type { League } from "@/lib/leagues/types";
import type { SeasonStandingRow } from "@/lib/leagues/points-engine";
import type { WeeklyMatchPointRow } from "@/lib/leagues/standings";

type Mode = "weekly" | "season";

export function LeaguePointsPanel({
  league,
  divisions = [],
}: {
  league: League;
  divisions?: LeagueDivision[];
}) {
  const events = useMemo(
    () =>
      [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number),
    [league.events]
  );
  const activeDivisions = useMemo(
    () => divisions.filter((d) => !d.archived_at),
    [divisions]
  );
  const showDivisionLanding =
    league.divisions_enabled && activeDivisions.length > 0;

  const [divisionId, setDivisionId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(true);
  const [mode, setMode] = useState<Mode>("weekly");
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [weeklyRows, setWeeklyRows] = useState<WeeklyMatchPointRow[]>([]);
  const [weeklyMeta, setWeeklyMeta] = useState<{
    week_number: number;
    event_date: string;
    course_side: string | null;
    status: string;
    competition_phase: string | null;
  } | null>(null);
  const [seasonRows, setSeasonRows] = useState<SeasonStandingRow[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selectedDivision = activeDivisions.find((d) => d.id === divisionId);
  const showLanding = showDivisionLanding && (!divisionId || pickerOpen);

  useEffect(() => {
    if (showLanding) return;
    if (mode === "weekly" && eventId) {
      startTransition(async () => {
        const result = await loadWeeklyMatchPointsAction(
          league.id,
          eventId,
          divisionId || null
        );
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
        const data = result.data as {
          event: {
            week_number: number;
            event_date: string;
            course_side: string | null;
            status: string;
            competition_phase: string | null;
          };
          rows: WeeklyMatchPointRow[];
        };
        setWeeklyMeta(data.event);
        setWeeklyRows(data.rows);
        setMessage(null);
      });
      return;
    }
    if (mode === "season") {
      startTransition(async () => {
        const result = await loadDivisionStandingsAction(
          league.id,
          divisionId || null
        );
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
        setSeasonRows((result.data as SeasonStandingRow[]) ?? []);
        setMessage(null);
      });
    }
  }, [league.id, eventId, divisionId, mode, showLanding]);

  if (showLanding) {
    return (
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-foreground">Points</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a division to view points. Scoring format is configured in
            League Settings.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {activeDivisions.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => {
                setDivisionId(d.id);
                setPickerOpen(false);
              }}
              className="rounded-2xl border border-border bg-card p-5 text-left shadow-sm transition hover:border-fairway/50 hover:bg-fairway-soft/30"
            >
              <p className="text-base font-bold text-foreground">{d.name}</p>
              <p className="mt-2 text-sm text-muted-foreground">
                {d.team_count} teams
              </p>
              <p className="text-sm text-muted-foreground">
                {league.scheduled_weeks} scheduled weeks
              </p>
              <span className="mt-4 inline-flex h-9 items-center rounded-xl bg-fairway px-3 text-sm font-semibold text-white">
                View Points
              </span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {showDivisionLanding && selectedDivision ? (
            <button
              type="button"
              className="mb-1 text-xs font-semibold text-fairway hover:underline"
              onClick={() => {
                setPickerOpen(true);
                setDivisionId("");
              }}
            >
              ← Back to Divisions
            </button>
          ) : null}
          <h2 className="text-lg font-bold text-foreground">
            {selectedDivision ? selectedDivision.name : "Points"}
          </h2>
          <p className="text-sm text-muted-foreground">
            Actual competition points only. Format settings live in League
            Settings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border p-0.5">
            <button
              type="button"
              onClick={() => setMode("weekly")}
              className={
                mode === "weekly"
                  ? "rounded-[10px] bg-fairway px-3 py-2 text-sm font-semibold text-white"
                  : "rounded-[10px] px-3 py-2 text-sm font-semibold text-muted-foreground"
              }
            >
              Weekly Points
            </button>
            <button
              type="button"
              onClick={() => setMode("season")}
              className={
                mode === "season"
                  ? "rounded-[10px] bg-fairway px-3 py-2 text-sm font-semibold text-white"
                  : "rounded-[10px] px-3 py-2 text-sm font-semibold text-muted-foreground"
              }
            >
              Full Season Points
            </button>
          </div>
          <details className="relative">
            <summary className="list-none cursor-pointer rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground">
              Print / Export
            </summary>
            <div className="absolute right-0 z-20 mt-1 min-w-[12rem] rounded-xl border border-border bg-card p-2 shadow-lg">
              {mode === "weekly" ? (
                <a
                  className="block rounded-lg px-3 py-2 text-sm hover:bg-muted"
                  href={
                    eventId
                      ? `/api/leagues/${league.id}/points/weekly-pdf?eventId=${encodeURIComponent(eventId)}${
                          divisionId
                            ? `&divisionId=${encodeURIComponent(divisionId)}`
                            : ""
                        }`
                      : undefined
                  }
                >
                  Weekly Points PDF
                </a>
              ) : (
                <a
                  className="block rounded-lg px-3 py-2 text-sm hover:bg-muted"
                  href={`/api/leagues/${league.id}/points/season-pdf${
                    divisionId
                      ? `?divisionId=${encodeURIComponent(divisionId)}`
                      : ""
                  }`}
                >
                  Full Season Points PDF
                </a>
              )}
              <button
                type="button"
                className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => window.print()}
              >
                Print page
              </button>
            </div>
          </details>
        </div>
      </div>

      {message ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          {message}
        </div>
      ) : null}

      {mode === "weekly" ? (
        <div className="space-y-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium text-muted-foreground">
              Week
            </span>
            <select
              className="h-10 min-w-[14rem] rounded-xl border border-border bg-background px-3"
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  Week {e.week_number} · {formatDisplayDate(e.event_date)}
                </option>
              ))}
            </select>
          </label>

          {weeklyMeta ? (
            <p className="text-sm text-muted-foreground">
              Week {weeklyMeta.week_number} ·{" "}
              {formatDisplayDate(weeklyMeta.event_date)}
              {weeklyMeta.course_side
                ? ` · ${courseSideLabel(weeklyMeta.course_side as "front_nine" | "back_nine" | "full_course")}`
                : ""}{" "}
              · {weeklyMeta.competition_phase || weeklyMeta.status}
            </p>
          ) : null}

          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Team 1</th>
                  <th className="px-4 py-3 font-semibold">Points</th>
                  <th className="px-4 py-3 font-semibold">Team 2</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {weeklyRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-6 text-muted-foreground"
                    >
                      {pending
                        ? "Loading…"
                        : "No matchups for this week yet."}
                    </td>
                  </tr>
                ) : (
                  weeklyRows.map((row) => (
                    <>
                      <tr
                        key={row.matchupId}
                        className="border-b border-border/70"
                      >
                        <td className="px-4 py-3 font-medium text-foreground">
                          {row.teamAName}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-foreground">
                          {row.pointsA == null || row.pointsB == null
                            ? "—"
                            : `${row.pointsA} – ${row.pointsB}`}
                        </td>
                        <td className="px-4 py-3 font-medium text-foreground">
                          {row.teamBName}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            className="text-xs font-semibold text-fairway hover:underline"
                            onClick={() =>
                              setExpandedId((id) =>
                                id === row.matchupId ? null : row.matchupId
                              )
                            }
                          >
                            {row.finalized
                              ? "Finalized"
                              : row.pointsA == null
                                ? "Unplayed"
                                : "Provisional"}{" "}
                            · Details
                          </button>
                        </td>
                      </tr>
                      {expandedId === row.matchupId ? (
                        <tr key={`${row.matchupId}-detail`}>
                          <td
                            colSpan={4}
                            className="bg-muted/30 px-4 py-3 text-xs text-muted-foreground"
                          >
                            {row.calculation ? (
                              <pre className="overflow-x-auto whitespace-pre-wrap">
                                {JSON.stringify(row.calculation, null, 2)}
                              </pre>
                            ) : (
                              "No hole-by-hole calculation stored yet for this matchup."
                            )}
                          </td>
                        </tr>
                      ) : null}
                    </>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="min-w-full border-collapse text-center text-xs">
            <thead className="sticky top-0 bg-muted/80 backdrop-blur">
              <tr>
                <th className="sticky left-0 z-10 bg-muted/80 px-3 py-2 text-left font-semibold text-muted-foreground">
                  Team
                </th>
                {Array.from(
                  { length: Math.max(league.scheduled_weeks, events.length) },
                  (_, i) => (
                    <th
                      key={`w${i + 1}`}
                      className="px-2 py-2 font-semibold text-muted-foreground"
                    >
                      W{i + 1}
                    </th>
                  )
                )}
                <th className="px-3 py-2 font-semibold text-muted-foreground">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {seasonRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={league.scheduled_weeks + 2}
                    className="px-4 py-6 text-left text-sm text-muted-foreground"
                  >
                    {pending
                      ? "Loading…"
                      : "No finalized season points yet."}
                  </td>
                </tr>
              ) : (
                seasonRows.map((row) => (
                  <tr key={row.teamId} className="border-t border-border/70">
                    <td className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-medium text-foreground">
                      {row.teamName}
                    </td>
                    {row.weeklyPoints.map((pts, idx) => (
                      <td
                        key={`${row.teamId}-w${idx + 1}`}
                        className="px-2 py-2 tabular-nums text-foreground"
                      >
                        {pts == null ? "—" : pts}
                      </td>
                    ))}
                    <td className="px-3 py-2 font-semibold tabular-nums text-foreground">
                      {row.totalPoints}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
