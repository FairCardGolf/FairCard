"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createTournamentAction,
  updateTournamentAction,
} from "@/app/dashboard/tournaments/actions";
import { buildTeeTimeSchedule } from "@/lib/leagues/tee-times";
import { getFormatCompetitionDefaults } from "@/lib/scoring/format-defaults";
import {
  FORMAT_LABELS,
  isFormatSupported,
  TOURNAMENT_FORMATS,
  type Tournament,
  type TournamentFormat,
  type TournamentInput,
  type TournamentRoundInput,
} from "@/lib/tournaments/types";

type FormState = TournamentInput;

function defaultRounds(
  count: number,
  startDate: string,
  firstTee: string,
  holes: 9 | 18,
  tee: FormState["tee_selection"],
  startStyle: FormState["start_style"],
  interval: number,
  startingHole: number
): TournamentRoundInput[] {
  return Array.from({ length: count }, (_, i) => ({
    round_number: i + 1,
    round_date: startDate,
    start_time: firstTee,
    first_tee_time: firstTee,
    tee_selection: tee,
    start_style: startStyle,
    tee_interval_minutes: interval,
    starting_hole: startingHole,
    holes,
    course_rating: null,
    slope_rating: null,
    tee_par: null,
  }));
}

function tournamentToForm(t: Tournament): FormState {
  return {
    name: t.name,
    description: t.description,
    status:
      t.status === "active" || t.status === "upcoming" || t.status === "draft"
        ? t.status
        : "draft",
    start_date: t.start_date,
    end_date: t.end_date,
    rounds_count: t.rounds_count,
    max_golfers: t.max_golfers,
    holes: t.holes,
    course_side: t.course_side,
    tee_selection: t.tee_selection,
    competition_type: t.competition_type,
    team_size: t.team_size,
    tournament_format: t.tournament_format,
    scoring_basis: t.scoring_basis,
    handicap_allowance_pct: t.handicap_allowance_pct,
    start_style: t.start_style,
    first_tee_time: t.first_tee_time,
    tee_interval_minutes: t.tee_interval_minutes,
    default_group_size: t.default_group_size,
    starting_hole: t.starting_hole,
    pairing_mode: t.pairing_mode,
    skins_enabled: t.skins_enabled,
    closest_to_pin_enabled: t.closest_to_pin_enabled,
    longest_drive_enabled: t.longest_drive_enabled,
    flights_enabled: t.flights_enabled,
    payouts_enabled: t.payouts_enabled,
    rounds:
      t.rounds?.map((r) => ({
        round_number: r.round_number,
        round_date: r.round_date,
        start_time: r.start_time,
        first_tee_time: r.first_tee_time,
        tee_selection: r.tee_selection,
        start_style: r.start_style,
        tee_interval_minutes: r.tee_interval_minutes,
        starting_hole: r.starting_hole,
        holes: r.holes,
        course_rating: r.course_rating ?? null,
        slope_rating: r.slope_rating ?? null,
        tee_par: r.tee_par ?? null,
      })) ??
      defaultRounds(
        t.rounds_count,
        t.start_date,
        t.first_tee_time,
        t.holes,
        t.tee_selection,
        t.start_style,
        t.tee_interval_minutes,
        t.starting_hole
      ),
  };
}

const emptyForm = (): FormState => {
  const today = new Date().toISOString().slice(0, 10);
  return {
    name: "",
    description: "",
    status: "draft",
    start_date: today,
    end_date: null,
    rounds_count: 1,
    max_golfers: 144,
    holes: 18,
    course_side: "full_course",
    tee_selection: "white",
    competition_type: "individual",
    team_size: 2,
    tournament_format: "stroke_play",
    scoring_basis: "gross",
    handicap_allowance_pct: 95,
    start_style: "tee_times",
    first_tee_time: "08:00",
    tee_interval_minutes: 7,
    default_group_size: 4,
    starting_hole: 1,
    pairing_mode: "manual",
    skins_enabled: false,
    closest_to_pin_enabled: false,
    longest_drive_enabled: false,
    flights_enabled: false,
    payouts_enabled: false,
    rounds: defaultRounds(1, today, "08:00", 18, "white", "tee_times", 7, 1),
  };
};

export function TournamentForm({
  mode,
  courseName,
  tournament,
  configuredTees = [],
  competitionDefaults,
}: {
  mode: "create" | "edit";
  courseName: string;
  tournament?: Tournament;
  configuredTees?: Array<{
    id: string;
    name: string;
    rating?: number | null;
    slope?: number | null;
  }>;
  competitionDefaults?: {
    tee_interval_minutes: number;
    default_group_size: number;
    default_start_time: string;
    default_holes: 9 | 18;
    start_style: FormState["start_style"];
    pairing_mode: FormState["pairing_mode"];
    scoring_basis: FormState["scoring_basis"];
    handicap_allowance_pct: number;
    default_tee_name?: string | null;
  };
}) {
  const router = useRouter();
  const teeChoices =
    configuredTees.length > 0
      ? configuredTees.map((t) => t.name)
      : ["championship", "blue", "white", "gold", "red", "forward"];
  const [form, setForm] = useState<FormState>(() => {
    if (tournament) return tournamentToForm(tournament);
    const base = emptyForm();
    if (!competitionDefaults) return base;
    return {
      ...base,
      tee_interval_minutes: competitionDefaults.tee_interval_minutes,
      default_group_size: competitionDefaults.default_group_size,
      first_tee_time: competitionDefaults.default_start_time,
      holes: competitionDefaults.default_holes,
      start_style: competitionDefaults.start_style,
      pairing_mode: competitionDefaults.pairing_mode,
      scoring_basis: competitionDefaults.scoring_basis,
      handicap_allowance_pct: competitionDefaults.handicap_allowance_pct,
      tee_selection: (competitionDefaults.default_tee_name ||
        teeChoices[0] ||
        "white") as FormState["tee_selection"],
    };
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function patch<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "tournament_format") {
        const defaults = getFormatCompetitionDefaults(
          value as TournamentFormat
        );
        next.competition_type = defaults.competition_type;
        next.team_size = defaults.team_size;
        next.handicap_allowance_pct = defaults.handicap_allowance_pct;
      }
      if (
        key === "rounds_count" ||
        key === "start_date" ||
        key === "first_tee_time" ||
        key === "holes" ||
        key === "tee_selection" ||
        key === "start_style" ||
        key === "tee_interval_minutes" ||
        key === "starting_hole"
      ) {
        const count = Number(
          key === "rounds_count" ? value : next.rounds_count
        );
        const existing = new Map(
          next.rounds.map((r) => [r.round_number, r] as const)
        );
        next.rounds = Array.from({ length: count }, (_, i) => {
          const n = i + 1;
          const prevRound = existing.get(n);
          return (
            prevRound ?? {
              round_number: n,
              round_date: next.start_date,
              start_time: next.first_tee_time,
              first_tee_time: next.first_tee_time,
              tee_selection: next.tee_selection,
              start_style: next.start_style,
              tee_interval_minutes: next.tee_interval_minutes,
              starting_hole: next.starting_hole,
              holes: next.holes,
            }
          );
        });
      }
      return next;
    });
  }

  function patchRound(
    roundNumber: number,
    key: keyof TournamentRoundInput,
    value: string | number | null
  ) {
    setForm((prev) => ({
      ...prev,
      rounds: prev.rounds.map((r) =>
        r.round_number === roundNumber ? { ...r, [key]: value } : r
      ),
    }));
  }

  const preview = useMemo(
    () =>
      buildTeeTimeSchedule({
        firstTeeTime: form.first_tee_time,
        intervalMinutes: form.tee_interval_minutes,
        groupCount: 5,
        competitionType: form.competition_type,
        playersPerTeam: form.team_size,
        defaultGroupSize: form.default_group_size,
        startStyle: form.start_style,
        startingHole: form.starting_hole,
      }),
    [form]
  );

  function submit(asDraft: boolean) {
    setError(null);
    setFieldErrors({});
    const payload: TournamentInput = {
      ...form,
      status: asDraft ? "draft" : form.status === "draft" ? "upcoming" : form.status,
      end_date: form.end_date?.trim() ? form.end_date : null,
    };
    startTransition(async () => {
      const result =
        mode === "edit" && tournament
          ? await updateTournamentAction(tournament.id, payload)
          : await createTournamentAction(payload);
      if (!result.ok) {
        setError(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      router.push(
        result.id
          ? `/dashboard/tournaments/${result.id}${mode === "create" ? "?created=1" : ""}`
          : "/dashboard/tournaments"
      );
      router.refresh();
    });
  }

  const fieldClass =
    "mt-1.5 h-11 w-full rounded-xl border border-border px-3 text-sm outline-none focus:border-fairway";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/dashboard/tournaments"
          className="text-sm font-semibold text-fairway hover:underline"
        >
          ← Back to Tournaments
        </Link>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground">
          {mode === "create" ? "Create Tournament" : "Edit Tournament"}
        </h1>
        <p className="mt-1 text-base text-muted-foreground">
          Standalone event settings for {courseName}. FairCard Handicaps used in
          tournaments are internal estimates, not USGA Handicap Indexes.
        </p>
      </div>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">General information</h2>
        <label className="block text-sm font-semibold text-foreground">
          Tournament name
          <input
            className={fieldClass}
            value={form.name}
            onChange={(e) => patch("name", e.target.value)}
          />
          {fieldErrors.name ? (
            <span className="mt-1 block text-xs text-rose-600">
              {fieldErrors.name}
            </span>
          ) : null}
        </label>
        <label className="block text-sm font-semibold text-foreground">
          Description
          <textarea
            rows={3}
            className="mt-1.5 w-full rounded-xl border border-border px-3 py-2 text-sm outline-none focus:border-fairway"
            value={form.description}
            onChange={(e) => patch("description", e.target.value)}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-foreground">
            Start date
            <input
              type="date"
              className={fieldClass}
              value={form.start_date}
              onChange={(e) => patch("start_date", e.target.value)}
            />
          </label>
          <label className="block text-sm font-semibold text-foreground">
            End date (optional)
            <input
              type="date"
              className={fieldClass}
              value={form.end_date ?? ""}
              onChange={(e) =>
                patch("end_date", e.target.value ? e.target.value : null)
              }
            />
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Number of rounds
            <input
              type="number"
              min={1}
              max={8}
              className={fieldClass}
              value={form.rounds_count}
              onChange={(e) => patch("rounds_count", Number(e.target.value))}
            />
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Maximum golfers
            <input
              type="number"
              min={1}
              max={500}
              className={fieldClass}
              value={form.max_golfers}
              onChange={(e) => patch("max_golfers", Number(e.target.value))}
            />
          </label>
          <label className="block text-sm font-semibold text-foreground sm:col-span-2">
            Golf course
            <input
              className={`${fieldClass} bg-muted`}
              value={courseName}
              readOnly
            />
          </label>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Course configuration</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block text-sm font-semibold text-foreground">
            Holes per round
            <select
              className={fieldClass}
              value={form.holes}
              onChange={(e) => patch("holes", Number(e.target.value) as 9 | 18)}
            >
              <option value={18}>18</option>
              <option value={9}>9</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Side
            <select
              className={fieldClass}
              value={form.course_side}
              onChange={(e) =>
                patch("course_side", e.target.value as FormState["course_side"])
              }
            >
              <option value="full_course">Full course</option>
              <option value="front_nine">Front nine</option>
              <option value="back_nine">Back nine</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Tee selection
            <select
              className={fieldClass}
              value={form.tee_selection}
              onChange={(e) =>
                patch(
                  "tee_selection",
                  e.target.value as FormState["tee_selection"]
                )
              }
            >
              {teeChoices.map((tee) => (
                <option key={tee} value={tee}>
                  {tee.charAt(0).toUpperCase() + tee.slice(1)}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs font-normal text-muted-foreground">
              {configuredTees.length > 0
                ? "Loaded from clubhouse course configuration."
                : "Configure tee boxes in Settings to replace these defaults."}
            </span>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          Different tees per division will be available when Flights / Divisions
          are enabled and division management is completed.
        </p>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Competition settings</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-foreground sm:col-span-2">
            Tournament format
            <select
              className={fieldClass}
              value={form.tournament_format}
              onChange={(e) =>
                patch(
                  "tournament_format",
                  e.target.value as FormState["tournament_format"]
                )
              }
            >
              {TOURNAMENT_FORMATS.map((f) => (
                <option key={f} value={f} disabled={!isFormatSupported(f)}>
                  {FORMAT_LABELS[f]}
                  {isFormatSupported(f) ? "" : " — Coming soon"}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-muted-foreground">
              Competition type, team size, and default handicap allowance update
              automatically for the selected format. Playing group size stays
              separate under Scheduling.
            </span>
            {fieldErrors.tournament_format ? (
              <span className="mt-1 block text-xs text-rose-600">
                {fieldErrors.tournament_format}
              </span>
            ) : null}
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Individual or team
            <select
              className={fieldClass}
              value={form.competition_type}
              disabled
              onChange={(e) =>
                patch(
                  "competition_type",
                  e.target.value as FormState["competition_type"]
                )
              }
            >
              <option value="individual">Individual</option>
              <option value="team">Team</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Team size
            <input
              type="number"
              min={1}
              max={4}
              disabled
              className={fieldClass}
              value={form.team_size}
              onChange={(e) => patch("team_size", Number(e.target.value))}
            />
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Scoring basis
            <select
              className={fieldClass}
              value={form.scoring_basis}
              onChange={(e) =>
                patch(
                  "scoring_basis",
                  e.target.value as FormState["scoring_basis"]
                )
              }
            >
              <option value="gross">Gross</option>
              <option value="net">Net</option>
              <option value="combined">Combined</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Handicap allowance %
            <input
              type="number"
              min={0}
              max={100}
              className={fieldClass}
              value={form.handicap_allowance_pct}
              onChange={(e) =>
                patch("handicap_allowance_pct", Number(e.target.value))
              }
            />
          </label>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Scheduling settings</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-foreground">
            Start style
            <select
              className={fieldClass}
              value={form.start_style}
              onChange={(e) =>
                patch("start_style", e.target.value as FormState["start_style"])
              }
            >
              <option value="tee_times">Standard tee times</option>
              <option value="shotgun">Shotgun start</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-foreground">
            First tee time
            <input
              type="time"
              className={fieldClass}
              value={form.first_tee_time}
              onChange={(e) => patch("first_tee_time", e.target.value)}
            />
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Tee interval (minutes)
            <input
              type="number"
              min={1}
              max={60}
              className={fieldClass}
              value={form.tee_interval_minutes}
              onChange={(e) =>
                patch("tee_interval_minutes", Number(e.target.value))
              }
            />
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Default group size
            <input
              type="number"
              min={1}
              max={6}
              className={fieldClass}
              value={form.default_group_size}
              onChange={(e) =>
                patch("default_group_size", Number(e.target.value))
              }
            />
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Starting hole
            <input
              type="number"
              min={1}
              max={18}
              className={fieldClass}
              value={form.starting_hole}
              onChange={(e) => patch("starting_hole", Number(e.target.value))}
            />
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Pairings
            <select
              className={fieldClass}
              value={form.pairing_mode}
              onChange={(e) =>
                patch(
                  "pairing_mode",
                  e.target.value as FormState["pairing_mode"]
                )
              }
            >
              <option value="manual">Manual</option>
              <option value="automatic">Automatic (coming soon)</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-foreground">
            Status
            <select
              className={fieldClass}
              value={form.status}
              onChange={(e) =>
                patch("status", e.target.value as FormState["status"])
              }
            >
              <option value="draft">Draft</option>
              <option value="upcoming">Upcoming</option>
              <option value="active">Active</option>
            </select>
          </label>
        </div>

        <div className="rounded-xl border border-border bg-muted p-4">
          <p className="text-sm font-semibold text-foreground">
            Example tee sheet preview
          </p>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            {preview.map((slot) => (
              <li key={slot.groupNumber}>
                {slot.label} — {slot.teeTime}
              </li>
            ))}
          </ul>
        </div>

        {form.rounds_count > 1 ? (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-foreground">
              Per-round schedule
            </h3>
            <p className="text-xs text-muted-foreground">
              Each round can use its own date, start time, tee, hole count, and
              optional course rating / slope / par. Playing handicaps are
              computed from the tournament-wide frozen FairCard index and that
              round&apos;s tee. Handicap history updates only after the entire
              tournament is finalized.
            </p>
            {form.rounds.map((round) => (
              <div
                key={round.round_number}
                className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                <p className="sm:col-span-2 lg:col-span-3 text-sm font-semibold text-foreground">
                  Round {round.round_number}
                </p>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Date
                  <input
                    type="date"
                    className={fieldClass}
                    value={round.round_date}
                    onChange={(e) =>
                      patchRound(round.round_number, "round_date", e.target.value)
                    }
                  />
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Start time
                  <input
                    type="time"
                    className={fieldClass}
                    value={round.start_time}
                    onChange={(e) =>
                      patchRound(round.round_number, "start_time", e.target.value)
                    }
                  />
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Tee
                  <select
                    className={fieldClass}
                    value={round.tee_selection ?? form.tee_selection}
                    onChange={(e) =>
                      patchRound(
                        round.round_number,
                        "tee_selection",
                        e.target.value
                      )
                    }
                  >
                    <option value="championship">Championship</option>
                    <option value="blue">Blue</option>
                    <option value="white">White</option>
                    <option value="gold">Gold</option>
                    <option value="red">Red</option>
                    <option value="forward">Forward</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Holes
                  <select
                    className={fieldClass}
                    value={round.holes ?? form.holes}
                    onChange={(e) =>
                      patchRound(
                        round.round_number,
                        "holes",
                        Number(e.target.value) as 9 | 18
                      )
                    }
                  >
                    <option value={18}>18</option>
                    <option value={9}>9</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Start style
                  <select
                    className={fieldClass}
                    value={round.start_style ?? form.start_style}
                    onChange={(e) =>
                      patchRound(
                        round.round_number,
                        "start_style",
                        e.target.value
                      )
                    }
                  >
                    <option value="tee_times">Tee times</option>
                    <option value="shotgun">Shotgun</option>
                  </select>
                </label>
                <div className="rounded-xl border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">
                  <p className="font-semibold text-foreground">
                    Ratings from Settings → Course
                  </p>
                  <p className="mt-1">
                    On save, Course Rating, Slope, and par are filled from the
                    selected tee and hole side. Leave override fields blank
                    unless an authorized correction is required. FairCard never
                    invents ratings or substitutes zeros.
                  </p>
                </div>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Course rating override (optional)
                  <input
                    type="number"
                    step="0.1"
                    className={fieldClass}
                    placeholder="Auto from clubhouse tee"
                    value={round.course_rating ?? ""}
                    onChange={(e) =>
                      patchRound(
                        round.round_number,
                        "course_rating",
                        e.target.value === "" ? null : Number(e.target.value)
                      )
                    }
                  />
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Slope override (optional)
                  <input
                    type="number"
                    className={fieldClass}
                    placeholder="Auto from clubhouse tee"
                    value={round.slope_rating ?? ""}
                    onChange={(e) =>
                      patchRound(
                        round.round_number,
                        "slope_rating",
                        e.target.value === "" ? null : Number(e.target.value)
                      )
                    }
                  />
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Tee par override (optional)
                  <input
                    type="number"
                    className={fieldClass}
                    placeholder="Auto from clubhouse layout"
                    value={round.tee_par ?? ""}
                    onChange={(e) =>
                      patchRound(
                        round.round_number,
                        "tee_par",
                        e.target.value === "" ? null : Number(e.target.value)
                      )
                    }
                  />
                </label>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Optional competitions
        </h2>
        <p className="text-sm text-muted-foreground">
          Enable tracking options. Automated payouts and scoring for these
          competitions are placeholders until the scoring engine is ready. No
          real-money transfers are collected here.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["skins_enabled", "Skins"],
              ["closest_to_pin_enabled", "Closest to the pin"],
              ["longest_drive_enabled", "Longest drive"],
              ["flights_enabled", "Flights or divisions"],
              ["payouts_enabled", "Automated payout calculations"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-2 text-sm font-medium text-foreground"
            >
              <input
                type="checkbox"
                checked={Boolean(form[key])}
                onChange={(e) => patch(key, e.target.checked)}
                className="h-4 w-4 rounded border-border text-fairway"
              />
              {label}
            </label>
          ))}
        </div>
      </section>

      {error ? (
        <p className="text-sm font-medium text-rose-600">{error}</p>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link
          href="/dashboard/tournaments"
          className="inline-flex h-11 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold text-muted-foreground hover:bg-muted"
        >
          Cancel
        </Link>
        <button
          type="button"
          disabled={pending}
          onClick={() => submit(true)}
          className="inline-flex h-11 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold text-muted-foreground hover:bg-muted disabled:opacity-60"
        >
          Save Draft
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => submit(false)}
          className="inline-flex h-11 items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-60"
        >
          {pending
            ? "Saving…"
            : mode === "create"
              ? "Create Tournament"
              : "Save Tournament"}
        </button>
      </div>
    </div>
  );
}
