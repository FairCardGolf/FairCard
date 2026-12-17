"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createLeagueAction,
  updateLeagueAction,
} from "@/app/dashboard/leagues/actions";
import { confirmPrizePotAction } from "@/app/dashboard/leagues/points-payout-actions";
import type { LeaguePointsSettings } from "@/lib/leagues/points-settings";
import {
  fixedWeeklyBudgetDollars,
  type LeaguePrizePot,
} from "@/lib/leagues/prize-pot";
import {
  POINTS_MODE_LABELS,
  type ExtraHolePointsRule,
} from "@/lib/leagues/points-engine";
import {
  countScheduledOccurrences,
  generateWeeklySchedule,
  formatDisplayDate,
  formatDisplayTime,
  MAX_SCHEDULED_WEEKS,
} from "@/lib/leagues/schedule";
import {
  buildTeeTimeSchedule,
  calculateGroupCount,
} from "@/lib/leagues/tee-times";
import type {
  CourseSide,
  League,
  LeagueInput,
  Weekday,
} from "@/lib/leagues/types";
import {
  COMPETITION_TYPES,
  NON_OPERATIONAL_COMPETITION_NOTES,
  PAIRING_MODES,
  SCORING_BASES,
  SCORING_FORMATS,
  SCORING_FORMAT_LABELS,
  START_STYLES,
  TEE_OPTIONS,
  WEEKDAYS,
  WEEKDAY_LABELS,
} from "@/lib/leagues/types";
import {
  choiceFromLeagueFields,
  courseSideLabel,
  leagueFieldsFromChoice,
  previewAlternatingSeason,
  type LeagueCourseSideChoice,
  LEAGUE_COURSE_SIDE_CHOICES,
  LEAGUE_COURSE_SIDE_CHOICE_LABELS,
} from "@/lib/leagues/course-sides";

type FormState = {
  name: string;
  description: string;
  season_year: number;
  start_date: string;
  end_date: string;
  scheduled_weeks: number;
  recurring_day: Weekday;
  default_start_time: string;
  holes: 9 | 18;
  course_side: LeagueInput["course_side"];
  course_side_mode: NonNullable<LeagueInput["course_side_mode"]>;
  alternate_start_side: "front_nine" | "back_nine";
  tee_selection: LeagueInput["tee_selection"];
  competition_type: LeagueInput["competition_type"];
  scoring_format: LeagueInput["scoring_format"];
  scoring_basis: LeagueInput["scoring_basis"];
  handicap_allowance_pct: number;
  skins_enabled: boolean;
  start_style: LeagueInput["start_style"];
  pairing_mode: LeagueInput["pairing_mode"];
  default_group_size: number;
  tee_interval_minutes: number;
  players_per_team: number;
  groups_count_override: string;
  starting_hole: number;
};

type Override = {
  week_number: number;
  event_date: string;
  start_time: string;
  holes: number;
  course_side: CourseSide;
  notes: string;
};

function defaults(courseYear: number): FormState {
  const today = new Date();
  const iso = today.toISOString().slice(0, 10);
  return {
    name: "",
    description: "",
    season_year: courseYear,
    start_date: iso,
    end_date: "",
    scheduled_weeks: 12,
    recurring_day: "tuesday",
    default_start_time: "17:30",
    holes: 18,
    course_side: "full_course",
    course_side_mode: "static",
    alternate_start_side: "front_nine",
    tee_selection: "white",
    competition_type: "individual",
    scoring_format: "stroke_play",
    scoring_basis: "net",
    handicap_allowance_pct: 100,
    skins_enabled: false,
    start_style: "tee_times",
    pairing_mode: "manual",
    default_group_size: 4,
    tee_interval_minutes: 7,
    players_per_team: 2,
    groups_count_override: "",
    starting_hole: 1,
  };
}

function fromLeague(league: League): FormState {
  return {
    name: league.name,
    description: league.description,
    season_year: league.season_year,
    start_date: league.start_date,
    end_date: league.end_date ?? "",
    scheduled_weeks: league.scheduled_weeks,
    recurring_day: league.recurring_day,
    default_start_time: league.default_start_time,
    holes: league.holes as 9 | 18,
    course_side: league.course_side,
    course_side_mode: league.course_side_mode ?? "static",
    alternate_start_side:
      league.alternate_start_side === "back_nine" ? "back_nine" : "front_nine",
    tee_selection: league.tee_selection,
    competition_type: league.competition_type,
    scoring_format: league.scoring_format,
    scoring_basis: league.scoring_basis,
    handicap_allowance_pct: league.handicap_allowance_pct,
    skins_enabled: league.skins_enabled,
    start_style: league.start_style,
    pairing_mode: league.pairing_mode,
    default_group_size: league.default_group_size,
    tee_interval_minutes: league.tee_interval_minutes,
    players_per_team: league.players_per_team,
    groups_count_override:
      league.groups_count_override === null
        ? ""
        : String(league.groups_count_override),
    starting_hole: league.starting_hole,
  };
}

const fieldClass =
  "mt-1.5 h-11 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none ring-fairway/30 focus:ring-2";
const labelClass = "block text-sm font-medium text-muted-foreground";

export function LeagueForm({
  mode,
  courseName,
  league,
  configuredTees = [],
  competitionDefaults,
  initialPointsSettings,
  initialPrizePot = null,
}: {
  mode: "create" | "edit";
  courseName: string;
  league?: League;
  configuredTees?: Array<{ id: string; name: string }>;
  competitionDefaults?: {
    tee_interval_minutes: number;
    default_group_size: number;
    default_start_time: string;
    default_holes: 9 | 18;
    start_style: LeagueInput["start_style"];
    pairing_mode: LeagueInput["pairing_mode"];
    scoring_basis: "gross" | "net" | "combined";
    handicap_allowance_pct: number;
    default_tee_name?: string | null;
  };
  initialPointsSettings?: Pick<
    LeaguePointsSettings,
    | "extra_hole_points_rule"
    | "overall_match_point_enabled"
    | "include_unenrolled_registered_subs"
    | "include_guest_subs"
    | "match_play_handicap_rounding"
    | "notes"
  >;
  initialPrizePot?: LeaguePrizePot | null;
}) {
  const router = useRouter();
  const teeChoices =
    configuredTees.length > 0
      ? configuredTees.map((t) => t.name)
      : [...TEE_OPTIONS];
  const [form, setForm] = useState<FormState>(() => {
    if (league) return fromLeague(league);
    const base = defaults(new Date().getFullYear());
    if (!competitionDefaults) return base;
    return {
      ...base,
      tee_interval_minutes: competitionDefaults.tee_interval_minutes,
      default_group_size: competitionDefaults.default_group_size,
      default_start_time: competitionDefaults.default_start_time,
      holes: competitionDefaults.default_holes,
      start_style: competitionDefaults.start_style,
      pairing_mode: competitionDefaults.pairing_mode,
      scoring_basis:
        competitionDefaults.scoring_basis === "combined"
          ? "net"
          : competitionDefaults.scoring_basis,
      handicap_allowance_pct: competitionDefaults.handicap_allowance_pct,
      tee_selection: (competitionDefaults.default_tee_name ||
        teeChoices[0] ||
        "white") as LeagueInput["tee_selection"],
    };
  });
  const [overrides, setOverrides] = useState<Override[]>(() =>
    (league?.events ?? []).map((e) => ({
      week_number: e.week_number,
      event_date: e.event_date,
      start_time: e.start_time,
      holes: e.holes,
      course_side: e.course_side ?? league?.course_side ?? "full_course",
      notes: e.notes,
    }))
  );
  const [pointsRule, setPointsRule] = useState<ExtraHolePointsRule>(
    initialPointsSettings?.extra_hole_points_rule ?? "strokes_only"
  );
  const [overallMatchPoint, setOverallMatchPoint] = useState(
    initialPointsSettings?.overall_match_point_enabled ?? true
  );
  const [matchPlayRounding, setMatchPlayRounding] = useState<
    "standard" | "floor" | "ceil"
  >(initialPointsSettings?.match_play_handicap_rounding ?? "standard");
  const [potTotal, setPotTotal] = useState(
    String(initialPrizePot?.total_pot_dollars ?? "")
  );
  const [potWeeks, setPotWeeks] = useState(
    String(initialPrizePot?.payout_week_count ?? "")
  );
  const [potTeamAlloc, setPotTeamAlloc] = useState(
    String(initialPrizePot?.team_allocation_dollars ?? "")
  );
  const [potIndivAlloc, setPotIndivAlloc] = useState(
    String(initialPrizePot?.individual_allocation_dollars ?? "")
  );
  const [potFlights, setPotFlights] = useState(
    String(initialPrizePot?.individual_flight_count ?? 4)
  );
  const [potPlacePrizes, setPotPlacePrizes] = useState(
    (initialPrizePot?.individual_place_prizes?.length
      ? initialPrizePot.individual_place_prizes
      : [40, 30, 20, 10]
    ).join(", ")
  );
  const [potTeamScope, setPotTeamScope] = useState<"division" | "league">(
    initialPrizePot?.team_payout_scope ?? "division"
  );
  const [pointsHelpOpen, setPointsHelpOpen] = useState(false);

  const potPreview = useMemo(() => {
    const total = Math.floor(Number(potTotal) || 0);
    const weeks = Math.floor(Number(potWeeks) || 0);
    const { weekly, remainder } = fixedWeeklyBudgetDollars(total, weeks);
    const team = Math.floor(Number(potTeamAlloc) || 0);
    const indiv = Math.floor(Number(potIndivAlloc) || 0);
    return { total, weeks, weekly, remainder, team, indiv };
  }, [potTotal, potWeeks, potTeamAlloc, potIndivAlloc]);
  const [showSchedulePreviewConfirm, setShowSchedulePreviewConfirm] =
    useState(false);
  const [pendingStatus, setPendingStatus] =
    useState<LeagueInput["status"]>("upcoming");

  const protectedEvents = useMemo(() => {
    if (mode !== "edit" || !league?.events) return [];
    return league.events.filter((e) => {
      const phase = String(e.competition_phase ?? "");
      return (
        e.status === "completed" ||
        e.status === "cancelled" ||
        Boolean(e.started_at) ||
        Boolean(e.finalized_at) ||
        phase === "in_progress" ||
        phase === "finalized"
      );
    });
  }, [mode, league?.events]);

  const courseSideChoice = choiceFromLeagueFields({
    mode: form.course_side_mode,
    course_side: form.course_side,
  });

  const alternatingPreview = useMemo(() => {
    if (form.course_side_mode !== "alternate") return [];
    const weeks =
      form.start_date && form.end_date
        ? countScheduledOccurrences({
            startDate: form.start_date,
            endDate: form.end_date,
            recurringDay: form.recurring_day,
            maxWeeks: MAX_SCHEDULED_WEEKS,
          })
        : form.scheduled_weeks;
    return previewAlternatingSeason({
      weekCount: Math.min(weeks || 0, 12),
      startSide: form.alternate_start_side,
    });
  }, [
    form.course_side_mode,
    form.scheduled_weeks,
    form.alternate_start_side,
    form.start_date,
    form.end_date,
    form.recurring_day,
  ]);

  function applyCourseSideChoice(choice: LeagueCourseSideChoice) {
    const fields = leagueFieldsFromChoice(choice, form.alternate_start_side);
    setForm((prev) => ({
      ...prev,
      course_side_mode: fields.course_side_mode,
      course_side: fields.course_side,
      alternate_start_side:
        fields.alternate_start_side ?? prev.alternate_start_side,
      holes: fields.holes,
      starting_hole: fields.starting_hole,
    }));
  }
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const calculatedWeeks = useMemo(() => {
    if (!form.start_date || !form.end_date) return 0;
    return countScheduledOccurrences({
      startDate: form.start_date,
      endDate: form.end_date,
      recurringDay: form.recurring_day,
      maxWeeks: MAX_SCHEDULED_WEEKS,
    });
  }, [form.start_date, form.end_date, form.recurring_day]);

  // Keep form.scheduled_weeks in sync with the date-range calculation.
  const scheduledWeeks = calculatedWeeks > 0 ? calculatedWeeks : form.scheduled_weeks;

  const scheduleChanged = useMemo(() => {
    if (mode !== "edit" || !league) return false;
    return (
      scheduledWeeks !== league.scheduled_weeks ||
      form.start_date !== league.start_date ||
      (form.end_date || null) !== (league.end_date || null) ||
      form.recurring_day !== league.recurring_day
    );
  }, [
    mode,
    league,
    form.start_date,
    form.end_date,
    form.recurring_day,
    scheduledWeeks,
  ]);

  const proposed = useMemo(() => {
    if (!form.start_date || (!form.end_date && !scheduledWeeks)) return [];
    const base = generateWeeklySchedule({
      startDate: form.start_date,
      recurringDay: form.recurring_day,
      startTime: form.default_start_time,
      holes: form.holes,
      weekCount: scheduledWeeks,
      endDate: form.end_date || null,
    });
    const map = new Map(overrides.map((o) => [o.week_number, o]));
    const altWeeks =
      form.course_side_mode === "alternate"
        ? previewAlternatingSeason({
            weekCount: scheduledWeeks,
            startSide: form.alternate_start_side,
          })
        : null;
    return base.map((event) => {
      const o = map.get(event.week_number);
      const patternedSide =
        altWeeks?.find((w) => w.weekNumber === event.week_number)?.course_side ??
        form.course_side;
      if (o) {
        return {
          ...event,
          event_date: o.event_date,
          start_time: o.start_time,
          holes: o.holes,
          course_side: o.course_side,
          notes: o.notes,
        };
      }
      return {
        ...event,
        holes:
          form.course_side_mode === "alternate"
            ? 9
            : event.holes,
        course_side: patternedSide,
        notes: "",
      };
    });
  }, [form, overrides, scheduledWeeks]);

  const teePreview = useMemo(() => {
    const override = form.groups_count_override.trim()
      ? Number(form.groups_count_override)
      : null;
    const groupCount = calculateGroupCount({
      participatingGolfers: league?.registered_players ?? 0,
      competitionType: form.competition_type,
      defaultGroupSize: form.default_group_size,
      playersPerTeam: form.players_per_team,
      groupsOverride: override,
    });
    return buildTeeTimeSchedule({
      firstTeeTime: form.default_start_time,
      intervalMinutes: form.tee_interval_minutes,
      groupCount: Math.min(groupCount, 8),
      competitionType: form.competition_type,
      playersPerTeam: form.players_per_team,
      defaultGroupSize: form.default_group_size,
      startStyle: form.start_style,
      startingHole: form.starting_hole,
    });
  }, [form, league?.registered_players]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function patchOverride(week: number, patch: Partial<Override>) {
    setOverrides((prev) => {
      const existing = prev.find((o) => o.week_number === week);
      const base = proposed.find((p) => p.week_number === week);
      if (!base) return prev;
      const next: Override = {
        week_number: week,
        event_date: existing?.event_date ?? base.event_date,
        start_time: existing?.start_time ?? base.start_time,
        holes: existing?.holes ?? base.holes,
        course_side:
          existing?.course_side ??
          ("course_side" in base
            ? (base as { course_side: CourseSide }).course_side
            : form.course_side),
        notes: existing?.notes ?? "",
        ...patch,
      };
      return [...prev.filter((o) => o.week_number !== week), next];
    });
  }

  function buildPayload(status: LeagueInput["status"]): Partial<LeagueInput> {
    return {
      ...form,
      scheduled_weeks: scheduledWeeks,
      alternate_start_side:
        form.course_side_mode === "alternate"
          ? form.alternate_start_side
          : null,
      end_date: form.end_date || null,
      groups_count_override: form.groups_count_override.trim()
        ? Number(form.groups_count_override)
        : null,
      status,
      schedule_overrides: proposed.map((p) => ({
        week_number: p.week_number,
        event_date: p.event_date,
        start_time: p.start_time,
        holes: p.holes,
        course_side: p.course_side,
        notes: "notes" in p ? String(p.notes ?? "") : "",
      })),
    };
  }

  function submit(status: LeagueInput["status"], confirmedSchedule = false) {
    setFormError(null);
    setFieldErrors({});
    if (mode === "edit" && scheduleChanged && !confirmedSchedule) {
      setPendingStatus(status);
      setShowSchedulePreviewConfirm(true);
      return;
    }
    setShowSchedulePreviewConfirm(false);
    const pointsConfig = {
      extra_hole_points_rule: pointsRule,
      overall_match_point_enabled: overallMatchPoint,
      match_play_handicap_rounding: matchPlayRounding,
    };
    startTransition(async () => {
      const payload = buildPayload(status);
      const result =
        mode === "edit" && league
          ? await updateLeagueAction(league.id, payload, pointsConfig)
          : await createLeagueAction(payload, pointsConfig);
      if (!result.ok) {
        setFormError(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      const leagueId = result.id ?? league?.id;
      if (leagueId && potPreview.total > 0) {
        const placePrizes = potPlacePrizes
          .split(",")
          .map((s) => Math.floor(Number(s.trim())))
          .filter((n) => Number.isFinite(n) && n >= 0);
        const potResult = await confirmPrizePotAction(leagueId, {
          total_pot_dollars: potPreview.total,
          team_allocation_dollars: potPreview.team,
          individual_allocation_dollars: potPreview.indiv,
          weekly_budget_dollars: potPreview.weekly,
          payout_week_count: potPreview.weeks || null,
          individual_flight_count: Math.floor(Number(potFlights) || 4),
          individual_place_prizes: placePrizes,
          team_payout_scope: potTeamScope,
        });
        if (!potResult.ok) {
          setFormError(potResult.message);
          return;
        }
      }
      const createdQuery = mode === "create" ? "?created=1" : "";
      router.push(
        result.id
          ? `/dashboard/leagues/${result.id}${createdQuery}`
          : "/dashboard/leagues"
      );
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-fairway">
            <Link href="/dashboard/leagues" className="hover:underline">
              Leagues
            </Link>
            <span className="text-muted-foreground"> / </span>
            {mode === "create" ? "Create" : "Edit"}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
            {mode === "create" ? "Create League" : "Edit League"}
          </h1>
          <p className="mt-1 text-muted-foreground">
            Simple setup for {courseName}. Save as draft anytime.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
        <p className="font-semibold">Competition settings note</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {NON_OPERATIONAL_COMPETITION_NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </div>

      {formError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {formError}
        </div>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">General information</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="name">
              League name *
            </label>
            <input
              id="name"
              className={fieldClass}
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
            />
            {fieldErrors.name ? (
              <p className="mt-1 text-xs text-rose-600">{fieldErrors.name}</p>
            ) : null}
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="description">
              League description
            </label>
            <textarea
              id="description"
              rows={3}
              className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none ring-fairway/30 focus:ring-2"
              value={form.description}
              onChange={(e) => update("description", e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="season_year">
              Season / year *
            </label>
            <input
              id="season_year"
              type="number"
              className={fieldClass}
              value={form.season_year}
              onChange={(e) => update("season_year", Number(e.target.value))}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="course">
              Golf course
            </label>
            <input
              id="course"
              className={fieldClass}
              value={courseName}
              readOnly
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Automatically set from your clubhouse.
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="start_date">
              Start date *
            </label>
            <input
              id="start_date"
              type="date"
              className={fieldClass}
              value={form.start_date}
              onChange={(e) => update("start_date", e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="end_date">
              End date *
            </label>
            <input
              id="end_date"
              type="date"
              required={mode === "create"}
              className={fieldClass}
              value={form.end_date}
              onChange={(e) => update("end_date", e.target.value)}
            />
            {fieldErrors.end_date ? (
              <p className="mt-1 text-xs text-rose-700">{fieldErrors.end_date}</p>
            ) : mode === "edit" && !form.end_date ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Set an end date when updating season dates. Existing leagues
                without one remain accessible until then.
              </p>
            ) : null}
          </div>
          <div>
            <label className={labelClass} htmlFor="scheduled_weeks">
              Scheduled weeks
            </label>
            <div
              id="scheduled_weeks"
              className={`${fieldClass} flex items-center bg-muted/40`}
              aria-readonly="true"
            >
              {form.start_date && form.end_date
                ? calculatedWeeks > 0
                  ? calculatedWeeks
                  : "—"
                : "—"}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Automatically calculated
            </p>
            {fieldErrors.scheduled_weeks ? (
              <p className="mt-1 text-xs text-rose-700">
                {fieldErrors.scheduled_weeks}
              </p>
            ) : null}
          </div>
          <div>
            <label className={labelClass} htmlFor="recurring_day">
              Recurring day *
            </label>
            <select
              id="recurring_day"
              className={fieldClass}
              value={form.recurring_day}
              onChange={(e) =>
                update("recurring_day", e.target.value as Weekday)
              }
            >
              {WEEKDAYS.map((day) => (
                <option key={day} value={day}>
                  {WEEKDAY_LABELS[day]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="default_start_time">
              Default starting time *
            </label>
            <input
              id="default_start_time"
              type="time"
              className={fieldClass}
              value={form.default_start_time}
              onChange={(e) => update("default_start_time", e.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Course configuration</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="course_side">
              Course side *
            </label>
            <select
              id="course_side"
              className={fieldClass}
              value={courseSideChoice}
              onChange={(e) =>
                applyCourseSideChoice(
                  e.target.value as LeagueCourseSideChoice
                )
              }
            >
              {LEAGUE_COURSE_SIDE_CHOICES.map((choice) => (
                <option key={choice} value={choice}>
                  {LEAGUE_COURSE_SIDE_CHOICE_LABELS[choice]}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              {form.course_side_mode === "alternate"
                ? "Holes are set to 9 and rotate Front/Back each week."
                : `Plays ${form.holes} holes (${courseSideLabel(form.course_side)}).`}
            </p>
          </div>
          {form.course_side_mode === "alternate" ? (
            <div>
              <label className={labelClass} htmlFor="alternate_start_side">
                Week 1 starts on *
              </label>
              <select
                id="alternate_start_side"
                className={fieldClass}
                value={form.alternate_start_side}
                onChange={(e) => {
                  const start =
                    e.target.value === "back_nine"
                      ? "back_nine"
                      : "front_nine";
                  const fields = leagueFieldsFromChoice("alternating", start);
                  setForm((prev) => ({
                    ...prev,
                    alternate_start_side: start,
                    course_side: fields.course_side,
                    holes: fields.holes,
                    starting_hole: fields.starting_hole,
                  }));
                }}
              >
                <option value="front_nine">Front 9</option>
                <option value="back_nine">Back 9</option>
              </select>
            </div>
          ) : (
            <div>
              <label className={labelClass} htmlFor="holes">
                Holes *
              </label>
              <select
                id="holes"
                className={fieldClass}
                value={form.holes}
                disabled
              >
                <option value={9}>9 holes</option>
                <option value={18}>18 holes</option>
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                Driven by the course side selection.
              </p>
            </div>
          )}
          <div>
            <label className={labelClass} htmlFor="tee_selection">
              Tee selection *
            </label>
            <select
              id="tee_selection"
              className={fieldClass}
              value={form.tee_selection}
              onChange={(e) =>
                update(
                  "tee_selection",
                  e.target.value as LeagueInput["tee_selection"]
                )
              }
            >
              {teeChoices.map((tee) => (
                <option key={tee} value={tee}>
                  {configuredTees.length > 0
                    ? tee
                    : `${tee.charAt(0).toUpperCase() + tee.slice(1)} tees`}
                </option>
              ))}
            </select>
            {configuredTees.length > 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Loaded from clubhouse course configuration.
              </p>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                Configure tee boxes in Settings to replace these defaults.
              </p>
            )}
          </div>
        </div>
        {form.course_side_mode === "alternate" &&
        alternatingPreview.length > 0 ? (
          <div className="mt-4 rounded-xl border border-border bg-muted/50 p-4">
            <p className="text-sm font-semibold text-foreground">
              Alternating side preview
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Week overrides later change only that week — the rest of the
              pattern stays intact.
            </p>
            <ul className="mt-2 grid gap-1 text-sm text-muted-foreground sm:grid-cols-2">
              {alternatingPreview.map((w) => (
                <li key={w.weekNumber}>
                  Week {w.weekNumber}: {courseSideLabel(w.course_side)}
                </li>
              ))}
            </ul>
            {form.scheduled_weeks > alternatingPreview.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Showing first {alternatingPreview.length} of{" "}
                {form.scheduled_weeks} weeks.
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Competition settings</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="competition_type">
              League type *
            </label>
            <select
              id="competition_type"
              className={fieldClass}
              value={form.competition_type}
              onChange={(e) =>
                update(
                  "competition_type",
                  e.target.value as LeagueInput["competition_type"]
                )
              }
            >
              {COMPETITION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type === "individual" ? "Individual" : "Team"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="scoring_format">
              Scoring format *
            </label>
            <select
              id="scoring_format"
              className={fieldClass}
              value={form.scoring_format}
              onChange={(e) =>
                update(
                  "scoring_format",
                  e.target.value as LeagueInput["scoring_format"]
                )
              }
            >
              {SCORING_FORMATS.map((format) => (
                <option key={format} value={format}>
                  {SCORING_FORMAT_LABELS[format]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="scoring_basis">
              Gross or net *
            </label>
            <select
              id="scoring_basis"
              className={fieldClass}
              value={form.scoring_basis}
              onChange={(e) =>
                update(
                  "scoring_basis",
                  e.target.value as LeagueInput["scoring_basis"]
                )
              }
            >
              {SCORING_BASES.map((basis) => (
                <option key={basis} value={basis}>
                  {basis === "gross" ? "Gross" : "Net"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="handicap_allowance_pct">
              Handicap allowance %
            </label>
            <input
              id="handicap_allowance_pct"
              type="number"
              min={0}
              max={100}
              className={fieldClass}
              value={form.handicap_allowance_pct}
              onChange={(e) =>
                update("handicap_allowance_pct", Number(e.target.value))
              }
            />
          </div>
          <div className="sm:col-span-2">
            <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={form.skins_enabled}
                onChange={(e) => update("skins_enabled", e.target.checked)}
                className="h-4 w-4 rounded border-border text-fairway"
              />
              Enable skins competition (setting only — not calculated yet)
            </label>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Season Prize Fund & Payouts
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Fixed weekly budgets use floor division of the starting fund. Leftovers
          stay in the season fund and are never auto-added to later weeks.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="pot_total">
              Starting season prize fund ($)
            </label>
            <input
              id="pot_total"
              type="number"
              min={0}
              step={1}
              className={fieldClass}
              value={potTotal}
              onChange={(e) => setPotTotal(e.target.value)}
              placeholder="4000"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pot_weeks">
              Number of payout weeks
            </label>
            <input
              id="pot_weeks"
              type="number"
              min={0}
              step={1}
              className={fieldClass}
              value={potWeeks}
              onChange={(e) => setPotWeeks(e.target.value)}
              placeholder="10"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pot_team">
              Team payout allocation ($)
            </label>
            <input
              id="pot_team"
              type="number"
              min={0}
              step={1}
              className={fieldClass}
              value={potTeamAlloc}
              onChange={(e) => setPotTeamAlloc(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pot_indiv">
              Individual payout allocation ($)
            </label>
            <input
              id="pot_indiv"
              type="number"
              min={0}
              step={1}
              className={fieldClass}
              value={potIndivAlloc}
              onChange={(e) => setPotIndivAlloc(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pot_flights">
              Handicap flights
            </label>
            <input
              id="pot_flights"
              type="number"
              min={1}
              step={1}
              className={fieldClass}
              value={potFlights}
              onChange={(e) => setPotFlights(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pot_places">
              Individual place prizes ($ comma-separated)
            </label>
            <input
              id="pot_places"
              className={fieldClass}
              value={potPlacePrizes}
              onChange={(e) => setPotPlacePrizes(e.target.value)}
              placeholder="40, 30, 20, 10"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pot_team_scope">
              Team payout scope
            </label>
            <select
              id="pot_team_scope"
              className={fieldClass}
              value={potTeamScope}
              onChange={(e) =>
                setPotTeamScope(e.target.value as "division" | "league")
              }
            >
              <option value="division">Per division (default)</option>
              <option value="league">League-wide</option>
            </select>
          </div>
          <div className="sm:col-span-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            {potPreview.total > 0 && potPreview.weeks > 0 ? (
              <>
                Fixed weekly budget:{" "}
                <span className="font-semibold text-foreground">
                  ${potPreview.weekly}
                </span>
                {potPreview.remainder > 0
                  ? ` · $${potPreview.remainder} retained in season fund from uneven division`
                  : null}
                {potPreview.team + potPreview.indiv > potPreview.total ? (
                  <span className="block text-destructive">
                    Team + individual allocations exceed the season fund.
                  </span>
                ) : null}
              </>
            ) : (
              "Enter a starting fund and payout week count to preview the fixed weekly budget."
            )}
            {initialPrizePot?.confirmed_at ? (
              <span className="mt-1 block text-xs">
                Prize fund confirmed. Awarded ${initialPrizePot.awarded_dollars}{" "}
                · Remaining ${initialPrizePot.remaining_dollars} · Retained $
                {initialPrizePot.retained_dollars}.
              </span>
            ) : null}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Points Format</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure how match points are awarded. Rules freeze when a week is
          started — changing them later does not recalculate finished weeks.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="points_rule">
              Match points format *
            </label>
            <select
              id="points_rule"
              className={fieldClass}
              value={pointsRule}
              onChange={(e) =>
                setPointsRule(e.target.value as ExtraHolePointsRule)
              }
            >
              {(Object.keys(POINTS_MODE_LABELS) as ExtraHolePointsRule[]).map(
                (rule) => (
                  <option key={rule} value={rule}>
                    {POINTS_MODE_LABELS[rule]}
                  </option>
                )
              )}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={overallMatchPoint}
                onChange={(e) => setOverallMatchPoint(e.target.checked)}
                className="h-4 w-4 rounded border-border text-fairway"
              />
              Award overall match point (lowest combined net)
            </label>
          </div>
          <div>
            <label className={labelClass} htmlFor="match_play_rounding">
              Match-play handicap rounding
            </label>
            <select
              id="match_play_rounding"
              className={fieldClass}
              value={matchPlayRounding}
              onChange={(e) =>
                setMatchPlayRounding(
                  e.target.value as "standard" | "floor" | "ceil"
                )
              }
            >
              <option value="standard">Standard (0.5 rounds up)</option>
              <option value="floor">Always round down</option>
              <option value="ceil">Always round up</option>
            </select>
            <p className="mt-1 text-xs text-muted-foreground">
              Converts decimal playing handicaps to whole numbers for stroke
              allocation. Individual/team payouts keep decimal precision
              separately. Default: standard.
            </p>
          </div>
          <div className="sm:col-span-2">
            <button
              type="button"
              className="text-sm font-medium text-fairway hover:underline"
              onClick={() => setPointsHelpOpen((o) => !o)}
            >
              {pointsHelpOpen ? "Hide scoring help" : "How match points work"}
            </button>
            {pointsHelpOpen ? (
              <div className="mt-2 rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground space-y-2">
                <p>
                  <strong className="text-foreground">
                    Standard Match Points:
                  </strong>{" "}
                  Combined team handicaps. Each hole is worth 1 point (0.5 on a
                  tie). Nine-hole matches award up to 10 points including the
                  overall match point.
                </p>
                <p>
                  <strong className="text-foreground">
                    Additional Hole Points:
                  </strong>{" "}
                  Same stroke allocation, plus the hardest N = (handicap
                  difference − 9) holes use a 2-point pool. Opt-in only.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          League tee time settings
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure how groups go off each league night. Tee times after the
          first are calculated automatically from the interval.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="start_style">
              Starting format *
            </label>
            <select
              id="start_style"
              className={fieldClass}
              value={form.start_style}
              onChange={(e) =>
                update("start_style", e.target.value as LeagueInput["start_style"])
              }
            >
              {START_STYLES.map((style) => (
                <option key={style} value={style}>
                  {style === "tee_times" ? "Tee times" : "Shotgun start"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="default_start_time_tee">
              First tee time *
            </label>
            <input
              id="default_start_time_tee"
              type="time"
              className={fieldClass}
              value={form.default_start_time}
              onChange={(e) => update("default_start_time", e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="tee_interval_minutes">
              Tee time interval (minutes) *
            </label>
            <input
              id="tee_interval_minutes"
              type="number"
              min={1}
              max={60}
              className={fieldClass}
              value={form.tee_interval_minutes}
              onChange={(e) =>
                update("tee_interval_minutes", Number(e.target.value))
              }
            />
            <p className="mt-1 text-xs text-muted-foreground">Default is 7 minutes.</p>
            {fieldErrors.tee_interval_minutes ? (
              <p className="mt-1 text-xs text-rose-600">
                {fieldErrors.tee_interval_minutes}
              </p>
            ) : null}
          </div>
          <div>
            <label className={labelClass} htmlFor="default_group_size">
              Golfers per group *
            </label>
            <input
              id="default_group_size"
              type="number"
              min={1}
              max={6}
              className={fieldClass}
              value={form.default_group_size}
              onChange={(e) =>
                update("default_group_size", Number(e.target.value))
              }
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="players_per_team">
              Players per team
            </label>
            <input
              id="players_per_team"
              type="number"
              min={1}
              max={4}
              className={fieldClass}
              value={form.players_per_team}
              onChange={(e) =>
                update("players_per_team", Number(e.target.value))
              }
              disabled={form.competition_type !== "team"}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Default is 2 for team leagues (two teams / four golfers per tee).
            </p>
          </div>
          <div>
            <label className={labelClass} htmlFor="groups_count_override">
              Number of groups (optional override)
            </label>
            <input
              id="groups_count_override"
              type="number"
              min={1}
              max={200}
              className={fieldClass}
              value={form.groups_count_override}
              placeholder="Auto from golfers/teams"
              onChange={(e) => update("groups_count_override", e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="starting_hole">
              Starting hole / course side hole *
            </label>
            <input
              id="starting_hole"
              type="number"
              min={1}
              max={18}
              className={fieldClass}
              value={form.starting_hole}
              onChange={(e) => update("starting_hole", Number(e.target.value))}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pairing_mode">
              Pairings *
            </label>
            <select
              id="pairing_mode"
              className={fieldClass}
              value={form.pairing_mode}
              onChange={(e) =>
                update(
                  "pairing_mode",
                  e.target.value as LeagueInput["pairing_mode"]
                )
              }
            >
              {PAIRING_MODES.map((modeOption) => (
                <option key={modeOption} value={modeOption}>
                  {modeOption === "manual" ? "Manual" : "Automatic"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="course_side_sched">
              Course side
            </label>
            <select
              id="course_side_sched"
              className={fieldClass}
              value={courseSideChoice}
              onChange={(e) =>
                applyCourseSideChoice(
                  e.target.value as LeagueCourseSideChoice
                )
              }
            >
              {LEAGUE_COURSE_SIDE_CHOICES.map((choice) => (
                <option key={choice} value={choice}>
                  {LEAGUE_COURSE_SIDE_CHOICE_LABELS[choice]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-border bg-muted p-4">
          <p className="text-sm font-semibold text-foreground">
            Sample tee sheet preview
          </p>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            {teePreview.map((slot) => (
              <li key={slot.groupNumber}>
                <span className="font-medium">
                  {formatDisplayTime(slot.teeTime)}
                </span>
                {" — "}
                {slot.label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          {mode === "edit" ? "Schedule preview" : "Proposed weekly schedule"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Generated from your dates and recurring day. Edit individual nights
          for holidays, rainouts, or changes.
        </p>
        {mode === "edit" && scheduleChanged ? (
          <div className="mt-3 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-100">
            Season dates changed: {league?.scheduled_weeks ?? "—"} weeks →{" "}
            {scheduledWeeks} weeks. Started, scored, and finalized weeks stay
            protected and are not removed or renumbered.
            {protectedEvents.length > 0
              ? ` ${protectedEvents.length} protected week${
                  protectedEvents.length === 1 ? "" : "s"
                } will be kept.`
              : null}
          </div>
        ) : null}
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Week</th>
                <th className="px-2 py-2">Date</th>
                <th className="px-2 py-2">Time</th>
                <th className="px-2 py-2">Course side</th>
                <th className="px-2 py-2">Notes</th>
              </tr>
            </thead>
            <tbody>
              {proposed.map((event) => (
                <tr
                  key={event.week_number}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-2 py-2 font-semibold text-foreground">
                    {event.week_number}
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="date"
                      className="h-9 rounded-lg border border-border px-2"
                      value={event.event_date}
                      onChange={(e) =>
                        patchOverride(event.week_number, {
                          event_date: e.target.value,
                        })
                      }
                      aria-label={`Week ${event.week_number} date`}
                    />
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDisplayDate(event.event_date)}
                    </p>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="time"
                      className="h-9 rounded-lg border border-border px-2"
                      value={event.start_time}
                      onChange={(e) =>
                        patchOverride(event.week_number, {
                          start_time: e.target.value,
                        })
                      }
                      aria-label={`Week ${event.week_number} time`}
                    />
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDisplayTime(event.start_time)}
                    </p>
                  </td>
                  <td className="px-2 py-2">
                    <select
                      className="h-9 rounded-lg border border-border px-2"
                      value={event.course_side}
                      onChange={(e) => {
                        const side = e.target.value as CourseSide;
                        const holes =
                          side === "full_course" ? 18 : 9;
                        patchOverride(event.week_number, {
                          course_side: side,
                          holes,
                        });
                      }}
                      aria-label={`Week ${event.week_number} course side`}
                    >
                      <option value="front_nine">Front 9</option>
                      <option value="back_nine">Back 9</option>
                      <option value="full_course">18 Holes</option>
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="text"
                      placeholder="Holiday / rainout note"
                      className="h-9 w-full min-w-[10rem] rounded-lg border border-border px-2"
                      value={"notes" in event ? String(event.notes ?? "") : ""}
                      onChange={(e) =>
                        patchOverride(event.week_number, {
                          notes: e.target.value,
                        })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showSchedulePreviewConfirm ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
        >
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-lg">
            <h3 className="text-lg font-bold text-foreground">
              Confirm schedule changes
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Saving will update the season to {scheduledWeeks} scheduled weeks
              from {form.start_date}
              {form.end_date ? ` through ${form.end_date}` : ""}. Protected
              weeks (started, scored, or finalized) are never removed or
              renumbered.
            </p>
            {protectedEvents.length > 0 ? (
              <ul className="mt-3 max-h-40 overflow-y-auto rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                {protectedEvents.map((e) => (
                  <li key={e.id}>
                    Week {e.week_number} · {formatDisplayDate(e.event_date)} ·
                    protected
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="inline-flex h-10 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold"
                onClick={() => setShowSchedulePreviewConfirm(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pending}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => submit(pendingStatus, true)}
              >
                Save schedule changes
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link
          href="/dashboard/leagues"
          className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-muted-foreground"
        >
          Cancel
        </Link>
        <button
          type="button"
          disabled={pending}
          onClick={() => submit("draft")}
          className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground disabled:opacity-50"
        >
          Save as draft
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => submit("upcoming")}
          className="inline-flex h-11 items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50"
        >
          {mode === "create" ? "Create league" : "Save changes"}
        </button>
      </div>
    </div>
  );
}
