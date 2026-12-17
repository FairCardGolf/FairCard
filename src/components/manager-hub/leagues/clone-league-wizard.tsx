"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  cloneLeagueAction,
  previewCloneLeagueAction,
} from "@/app/dashboard/leagues/clone-actions";
import {
  DEFAULT_CLONE_COPY,
  type CloneCopyOptions,
  type CloneLeagueInput,
  type CloneScheduleMode,
} from "@/lib/leagues/clone-league";
import {
  countScheduledOccurrences,
  MAX_SCHEDULED_WEEKS,
} from "@/lib/leagues/schedule";
import type { League, Weekday } from "@/lib/leagues/types";
import { WEEKDAYS, WEEKDAY_LABELS } from "@/lib/leagues/types";

const COPY_LABELS: Record<keyof CloneCopyOptions, string> = {
  golfer_enrollment: "Golfer enrollment",
  partnerships: "Existing partnerships",
  league_teams: "League teams",
  divisions: "Divisions",
  division_assignments: "Division assignments",
  division_settings: "Division settings",
  course_tee_settings: "Course and tee settings",
  alternating_course_sides: "Alternating course-side configuration",
  points_configuration: "Points configuration",
  payout_configuration: "Payout configuration",
  existing_schedule: "Existing schedule",
  tee_time_locks: "Recurring tee time locks",
};

type Step = 1 | 2 | 3 | 4 | 5;

export function CloneLeagueWizard({ source }: { source: League }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const nextYear = source.season_year + 1;
  const [name, setName] = useState(`${source.name} ${nextYear}`);
  const [seasonYear, setSeasonYear] = useState(nextYear);
  const [startDate, setStartDate] = useState(source.start_date);
  const [endDate, setEndDate] = useState(source.end_date ?? "");
  const [recurringDay, setRecurringDay] = useState<Weekday>(
    source.recurring_day
  );
  const [firstTee, setFirstTee] = useState(source.default_start_time);
  const [interval, setInterval] = useState(source.tee_interval_minutes);
  const [copy, setCopy] = useState<CloneCopyOptions>({ ...DEFAULT_CLONE_COPY });
  const [scheduleMode, setScheduleMode] = useState<CloneScheduleMode>("copy");
  const [prizePot, setPrizePot] = useState(0);
  const [teamAlloc, setTeamAlloc] = useState(0);
  const [indivAlloc, setIndivAlloc] = useState(0);
  const [weeklyBudget, setWeeklyBudget] = useState(0);

  const calculatedWeeks = useMemo(() => {
    if (!startDate || !endDate) return 0;
    return countScheduledOccurrences({
      startDate,
      endDate,
      recurringDay,
      maxWeeks: MAX_SCHEDULED_WEEKS,
    });
  }, [startDate, endDate, recurringDay]);

  const input: CloneLeagueInput = useMemo(
    () => ({
      name,
      season_year: seasonYear,
      start_date: startDate,
      end_date: endDate,
      scheduled_weeks: calculatedWeeks,
      recurring_day: recurringDay,
      default_start_time: firstTee,
      tee_interval_minutes: interval,
      copy: {
        ...copy,
        existing_schedule: scheduleMode === "copy" ? copy.existing_schedule : false,
      },
      schedule_mode: scheduleMode,
      prize_pot_dollars: prizePot,
      team_allocation_dollars: teamAlloc,
      individual_allocation_dollars: indivAlloc,
      weekly_budget_dollars: weeklyBudget,
    }),
    [
      name,
      seasonYear,
      startDate,
      endDate,
      calculatedWeeks,
      recurringDay,
      firstTee,
      interval,
      copy,
      scheduleMode,
      prizePot,
      teamAlloc,
      indivAlloc,
      weeklyBudget,
    ]
  );

  const allocOk = teamAlloc + indivAlloc <= prizePot;

  function goNext() {
    setMessage(null);
    if (step === 1) {
      if (!name.trim()) {
        setMessage("League name is required.");
        return;
      }
      if (!endDate) {
        setMessage("End date is required.");
        return;
      }
      if (endDate < startDate) {
        setMessage("End date must be on or after the start date.");
        return;
      }
      if (calculatedWeeks < 1) {
        setMessage(
          "No scheduled nights fall on the selected day between these dates."
        );
        return;
      }
    }
    if (step === 4 && !allocOk) {
      setMessage("Team + individual allocations cannot exceed the prize pot.");
      return;
    }
    if (step === 4) {
      startTransition(async () => {
        const result = await previewCloneLeagueAction(source.id, input);
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
        const preview = result.preview as { warnings?: string[] };
        setWarnings(preview?.warnings ?? []);
        setStep(5);
      });
      return;
    }
    setStep((s) => (s < 5 ? ((s + 1) as Step) : s));
  }

  function onCreate() {
    setMessage(null);
    startTransition(async () => {
      const result = await cloneLeagueAction(source.id, input);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      if (result.id) {
        router.push(`/dashboard/leagues/${result.id}`);
      } else {
        router.push("/dashboard/leagues");
      }
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            Clone from {source.name} ({source.season_year})
          </p>
          <h1 className="text-2xl font-bold text-foreground">
            Clone League — Step {step} of 5
          </h1>
        </div>
        <Link
          href={`/dashboard/leagues/${source.id}`}
          className="text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          Cancel
        </Link>
      </div>

      <ol className="flex flex-wrap gap-2 text-xs font-medium text-muted-foreground">
        {[
          "Season details",
          "What to copy",
          "Schedule",
          "Prize pot",
          "Review",
        ].map((label, i) => (
          <li
            key={label}
            className={
              step === i + 1
                ? "rounded-full bg-fairway px-3 py-1 text-white"
                : "rounded-full border border-border px-3 py-1"
            }
          >
            {i + 1}. {label}
          </li>
        ))}
      </ol>

      {step === 1 ? (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">New season details</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm sm:col-span-2">
              <span className="mb-1 block text-muted-foreground">League name</span>
              <input
                className="h-10 w-full rounded-xl border border-border px-3"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">Season year</span>
              <input
                type="number"
                className="h-10 w-full rounded-xl border border-border px-3"
                value={seasonYear}
                onChange={(e) => setSeasonYear(Number(e.target.value) || nextYear)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">Start date</span>
              <input
                type="date"
                className="h-10 w-full rounded-xl border border-border px-3"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">End date *</span>
              <input
                type="date"
                className="h-10 w-full rounded-xl border border-border px-3"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
            <div className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                Scheduled weeks
              </span>
              <div className="flex h-10 w-full items-center rounded-xl border border-border bg-muted/40 px-3">
                {endDate ? (calculatedWeeks > 0 ? calculatedWeeks : "—") : "—"}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Automatically calculated
              </p>
            </div>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                Recurring day
              </span>
              <select
                className="h-10 w-full rounded-xl border border-border bg-background px-3"
                value={recurringDay}
                onChange={(e) => setRecurringDay(e.target.value as Weekday)}
              >
                {WEEKDAYS.map((d) => (
                  <option key={d} value={d}>
                    {WEEKDAY_LABELS[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                First tee time
              </span>
              <input
                type="time"
                className="h-10 w-full rounded-xl border border-border px-3"
                value={firstTee.slice(0, 5)}
                onChange={(e) => setFirstTee(e.target.value)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                Tee time interval (minutes)
              </span>
              <input
                type="number"
                min={1}
                className="h-10 w-full rounded-xl border border-border px-3"
                value={interval}
                onChange={(e) => setInterval(Number(e.target.value) || 8)}
              />
            </label>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">Choose what to copy</h2>
          <p className="text-sm text-muted-foreground">
            Scores, handicap locks, points, standings, payouts, guests, and
            finalizations are never copied. The cloned league starts in Draft.
          </p>
          <ul className="space-y-2">
            {(Object.keys(COPY_LABELS) as Array<keyof CloneCopyOptions>).map(
              (key) => (
                <li key={key}>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={copy[key]}
                      onChange={(e) =>
                        setCopy((c) => ({ ...c, [key]: e.target.checked }))
                      }
                    />
                    {COPY_LABELS[key]}
                  </label>
                </li>
              )
            )}
          </ul>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">Schedule options</h2>
          <p className="text-sm text-muted-foreground">
            Copy preserves relative date spacing, matchup order, division
            assignments, tee time spacing, and intentional breaks. You can
            regenerate after cloning.
          </p>
          {(
            [
              ["copy", "Copy existing schedule (default)"],
              ["generate", "Generate a new schedule"],
              ["empty", "Leave schedule empty"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="schedule_mode"
                checked={scheduleMode === value}
                onChange={() => setScheduleMode(value)}
              />
              {label}
            </label>
          ))}
        </section>
      ) : null}

      {step === 4 ? (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">Prize pot</h2>
          <p className="text-sm text-muted-foreground">
            Confirm the new season’s prize pot. Historical balances and paid
            records are never copied.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                Season prize pot ($)
              </span>
              <input
                type="number"
                min={0}
                className="h-10 w-full rounded-xl border border-border px-3"
                value={prizePot}
                onChange={(e) => setPrizePot(Number(e.target.value) || 0)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                Weekly individual budget ($)
              </span>
              <input
                type="number"
                min={0}
                className="h-10 w-full rounded-xl border border-border px-3"
                value={weeklyBudget}
                onChange={(e) => setWeeklyBudget(Number(e.target.value) || 0)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                Team allocation ($)
              </span>
              <input
                type="number"
                min={0}
                className="h-10 w-full rounded-xl border border-border px-3"
                value={teamAlloc}
                onChange={(e) => setTeamAlloc(Number(e.target.value) || 0)}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                Individual allocation ($)
              </span>
              <input
                type="number"
                min={0}
                className="h-10 w-full rounded-xl border border-border px-3"
                value={indivAlloc}
                onChange={(e) => setIndivAlloc(Number(e.target.value) || 0)}
              />
            </label>
          </div>
          {!allocOk ? (
            <p className="text-sm text-rose-700">
              Allocations exceed the season pot.
            </p>
          ) : null}
        </section>
      ) : null}

      {step === 5 ? (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-bold">Review and create</h2>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">New league</dt>
              <dd className="font-semibold">
                {name} ({seasonYear})
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Start</dt>
              <dd className="font-semibold">
                {startDate}
                {endDate ? ` – ${endDate}` : ""} · {calculatedWeeks} weeks ·{" "}
                {WEEKDAY_LABELS[recurringDay]}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Schedule</dt>
              <dd className="font-semibold">{scheduleMode}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Prize pot</dt>
              <dd className="font-semibold">${prizePot}</dd>
            </div>
          </dl>
          <ul className="text-sm text-muted-foreground">
            {(Object.keys(COPY_LABELS) as Array<keyof CloneCopyOptions>)
              .filter((k) => copy[k] && (k !== "existing_schedule" || scheduleMode === "copy"))
              .map((k) => (
                <li key={k}>• Copy {COPY_LABELS[k]}</li>
              ))}
          </ul>
          {warnings.length ? (
            <ul className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Creates a new Draft league with a permanent join code. Original
            league is unchanged. Failed clones roll back.
          </p>
        </section>
      ) : null}

      {message ? <p className="text-sm text-rose-700">{message}</p> : null}

      <div className="flex flex-wrap gap-3">
        {step > 1 ? (
          <button
            type="button"
            className="h-10 rounded-xl border border-border px-4 text-sm font-semibold"
            disabled={pending}
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as Step) : s))}
          >
            Back
          </button>
        ) : null}
        {step < 5 ? (
          <button
            type="button"
            className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
            disabled={pending}
            onClick={goNext}
          >
            Continue
          </button>
        ) : (
          <button
            type="button"
            className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
            disabled={pending}
            onClick={onCreate}
          >
            {pending ? "Creating…" : "Create cloned league"}
          </button>
        )}
      </div>
    </div>
  );
}
