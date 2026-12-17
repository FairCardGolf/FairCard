"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { updateTournamentRoundConfigAction } from "@/app/dashboard/tournaments/actions";
import {
  applyCourseSide,
  inferRoundCourseSide,
  resolveRatingsFromLayout,
  type ResolvedTeeRatings,
} from "@/lib/tournaments/clubhouse-course";
import { formatDisplayDate, formatDisplayTime } from "@/lib/leagues/schedule";
import type { CourseLayoutBundle, CourseTeeInput } from "@/lib/settings/types";
import type {
  CourseSide,
  Tournament,
  TournamentRound,
} from "@/lib/tournaments/types";

const COURSE_SIDE_LABELS: Record<CourseSide, string> = {
  front_nine: "Front nine",
  back_nine: "Back nine",
  full_course: "Full 18 holes",
};

type RoundDraft = {
  round_date: string;
  start_time: string;
  tee_selection: string;
  course_side: CourseSide;
  start_style: string;
};

function ratingsForDraft(
  layout: CourseLayoutBundle | null,
  draft: RoundDraft,
  round: TournamentRound
): ResolvedTeeRatings {
  const auto = resolveRatingsFromLayout(
    layout,
    draft.tee_selection,
    draft.course_side
  );
  // Show saved round ratings when present (locked / override snapshot).
  if (
    round.course_rating != null &&
    round.slope_rating != null &&
    round.tee_par != null &&
    draft.tee_selection === (round.tee_selection ?? draft.tee_selection) &&
    draft.course_side ===
      inferRoundCourseSide({
        holes: round.holes,
        starting_hole: round.starting_hole,
      })
  ) {
    return {
      course_rating: round.course_rating,
      slope_rating: round.slope_rating,
      tee_par: round.tee_par,
      missing: [],
      source: "clubhouse",
    };
  }
  return auto;
}

export function TournamentRoundsPanel({
  tournament,
  courseLayout,
}: {
  tournament: Tournament;
  courseLayout: CourseLayoutBundle | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const rounds = useMemo(
    () =>
      [...(tournament.rounds ?? [])].sort(
        (a, b) => a.round_number - b.round_number
      ),
    [tournament.rounds]
  );

  const teeOptions: CourseTeeInput[] = courseLayout?.tees?.length
    ? courseLayout.tees
    : [];

  const locked = Boolean(tournament.started_at || tournament.finalized_at);
  const canEdit = !tournament.finalized_at;

  const [drafts, setDrafts] = useState<Record<string, RoundDraft>>(() => {
    const initial: Record<string, RoundDraft> = {};
    for (const round of rounds) {
      initial[round.id] = {
        round_date: round.round_date,
        start_time: round.start_time,
        tee_selection:
          round.tee_selection ?? tournament.tee_selection ?? "white",
        course_side: inferRoundCourseSide({
          holes: round.holes ?? tournament.holes,
          starting_hole: round.starting_hole ?? tournament.starting_hole,
          tournamentSide: tournament.course_side,
        }),
        start_style: round.start_style ?? tournament.start_style,
      };
    }
    return initial;
  });

  function patchDraft(roundId: string, patch: Partial<RoundDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [roundId]: { ...prev[roundId], ...patch },
    }));
  }

  function saveRound(round: TournamentRound) {
    const draft = drafts[round.id];
    if (!draft) return;
    setMessage(null);
    startTransition(async () => {
      const result = await updateTournamentRoundConfigAction(
        tournament.id,
        round.id,
        {
          round_date: draft.round_date,
          start_time: draft.start_time,
          tee_selection: draft.tee_selection,
          holes: applyCourseSide(draft.course_side).holes,
          course_side: draft.course_side,
          start_style: draft.start_style as TournamentRound["start_style"],
        }
      );
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setEditingId(null);
      router.refresh();
    });
  }

  function cancelEdit(round: TournamentRound) {
    patchDraft(round.id, {
      round_date: round.round_date,
      start_time: round.start_time,
      tee_selection:
        round.tee_selection ?? tournament.tee_selection ?? "white",
      course_side: inferRoundCourseSide({
        holes: round.holes ?? tournament.holes,
        starting_hole: round.starting_hole ?? tournament.starting_hole,
        tournamentSide: tournament.course_side,
      }),
      start_style: round.start_style ?? tournament.start_style,
    });
    setEditingId(null);
    setMessage(null);
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div>
        <h2 className="text-lg font-bold text-foreground">Round schedule</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure each round&apos;s date, start time, holes, side, and tee.
          Course Rating, Slope, and par load automatically from{" "}
          <Link
            href="/dashboard/settings?tab=course"
            className="font-medium text-fairway underline-offset-2 hover:underline"
          >
            Settings → Course
          </Link>
          . Playing handicaps use the tournament-wide frozen FairCard index with
          each round&apos;s tee ratings.
        </p>
      </div>

      {!courseLayout ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">Clubhouse course not configured</p>
          <p className="mt-1">
            Hole cards and tee ratings are missing. Configure them before net
            scoring or handicap processing can proceed.
          </p>
          <Link
            href="/dashboard/settings?tab=course"
            className="mt-2 inline-flex font-semibold text-fairway underline-offset-2 hover:underline"
          >
            Open Settings → Course
          </Link>
        </div>
      ) : null}

      {message ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/40 dark:text-rose-300">
          {message}
        </div>
      ) : null}

      <div className="space-y-4">
        {rounds.map((round) => {
          const draft = drafts[round.id];
          const editing = editingId === round.id;
          const ratings = draft
            ? ratingsForDraft(courseLayout, draft, round)
            : null;
          const missing = ratings?.missing ?? [];

          return (
            <div
              key={round.id}
              className="rounded-xl border border-border bg-background p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    Round {round.round_number}
                  </h3>
                  <p className="text-xs capitalize text-muted-foreground">
                    Status: {round.status}
                    {locked ? " · course snapshot locked after start" : ""}
                  </p>
                </div>
                {canEdit ? (
                  editing ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => saveRound(round)}
                        className="inline-flex h-9 items-center rounded-xl bg-fairway px-3 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Save round
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => cancelEdit(round)}
                        className="inline-flex h-9 items-center rounded-xl border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => setEditingId(round.id)}
                      className="inline-flex h-9 items-center rounded-xl border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Configure
                    </button>
                  )
                ) : null}
              </div>

              {editing && draft ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Round date
                    <input
                      type="date"
                      className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground"
                      value={draft.round_date}
                      disabled={pending}
                      onChange={(e) =>
                        patchDraft(round.id, { round_date: e.target.value })
                      }
                    />
                  </label>
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Starting time
                    <input
                      type="time"
                      className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground"
                      value={draft.start_time}
                      disabled={pending}
                      onChange={(e) =>
                        patchDraft(round.id, { start_time: e.target.value })
                      }
                    />
                  </label>
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Course side
                    <select
                      className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground"
                      value={draft.course_side}
                      disabled={pending}
                      onChange={(e) =>
                        patchDraft(round.id, {
                          course_side: e.target.value as CourseSide,
                        })
                      }
                    >
                      <option value="full_course">Full 18 holes</option>
                      <option value="front_nine">Front nine</option>
                      <option value="back_nine">Back nine</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Tee box
                    <select
                      className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground"
                      value={draft.tee_selection}
                      disabled={pending}
                      onChange={(e) =>
                        patchDraft(round.id, {
                          tee_selection: e.target.value,
                        })
                      }
                    >
                      {(teeOptions.length
                        ? teeOptions.map((t) => t.name)
                        : [
                            "championship",
                            "blue",
                            "white",
                            "gold",
                            "red",
                            "forward",
                          ]
                      ).map((name) => (
                        <option key={name} value={name}>
                          {name.charAt(0).toUpperCase() + name.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Start style
                    <select
                      className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground"
                      value={draft.start_style}
                      disabled={pending}
                      onChange={(e) =>
                        patchDraft(round.id, { start_style: e.target.value })
                      }
                    >
                      <option value="tee_times">Tee times</option>
                      <option value="shotgun">Shotgun</option>
                    </select>
                  </label>
                  <div className="rounded-xl border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:col-span-2 lg:col-span-1">
                    <p className="font-semibold text-foreground">
                      From Settings → Course
                    </p>
                    <p className="mt-1">
                      CR{" "}
                      {ratings?.course_rating != null
                        ? ratings.course_rating
                        : "—"}{" "}
                      · Slope{" "}
                      {ratings?.slope_rating != null
                        ? ratings.slope_rating
                        : "—"}{" "}
                      · Par{" "}
                      {ratings?.tee_par != null ? ratings.tee_par : "—"}
                    </p>
                    <p className="mt-1">
                      Holes: {applyCourseSide(draft.course_side).holes} ·{" "}
                      {COURSE_SIDE_LABELS[draft.course_side]}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-3 grid gap-2 text-sm text-foreground sm:grid-cols-2 lg:grid-cols-4">
                  <p>
                    <span className="text-muted-foreground">Date · </span>
                    {formatDisplayDate(round.round_date)}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Start · </span>
                    {formatDisplayTime(round.start_time)}
                  </p>
                  <p className="capitalize">
                    <span className="text-muted-foreground">Tee · </span>
                    {round.tee_selection ?? tournament.tee_selection}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Holes · </span>
                    {round.holes ?? tournament.holes} (
                    {
                      COURSE_SIDE_LABELS[
                        inferRoundCourseSide({
                          holes: round.holes ?? tournament.holes,
                          starting_hole:
                            round.starting_hole ?? tournament.starting_hole,
                          tournamentSide: tournament.course_side,
                        })
                      ]
                    }
                    )
                  </p>
                  <p>
                    <span className="text-muted-foreground">CR · </span>
                    {round.course_rating ?? tournament.course_rating ?? "—"}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Slope · </span>
                    {round.slope_rating ?? tournament.slope_rating ?? "—"}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Par · </span>
                    {round.tee_par ?? tournament.tee_par ?? "—"}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Style · </span>
                    {(round.start_style ?? tournament.start_style) ===
                    "shotgun"
                      ? "Shotgun"
                      : "Tee times"}
                  </p>
                </div>
              )}

              {missing.length > 0 ? (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-semibold">
                    Missing course information — net scoring and handicap
                    processing need complete ratings
                  </p>
                  <ul className="mt-1 list-disc pl-4">
                    {missing.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <Link
                    href="/dashboard/settings?tab=course"
                    className="mt-2 inline-flex font-semibold text-fairway underline-offset-2 hover:underline"
                  >
                    Configure in Settings → Course
                  </Link>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
