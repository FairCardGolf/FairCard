"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarDays,
  ClipboardList,
  Flag,
  Shuffle,
  Users,
} from "lucide-react";
import {
  finalizeLeagueWeekAction,
  previewFinalizeWeekAction,
  startLeagueWeekAction,
} from "@/app/dashboard/(hub)/handicaps/actions";
import { JoinCodeBadge } from "@/components/manager-hub/leagues/join-code-badge";
import { LeagueDivisionsPanel } from "@/components/manager-hub/leagues/league-divisions-panel";
import { LeaguePayoutsPanel } from "@/components/manager-hub/leagues/league-payouts-panel";
import { LeaguePlayersPanel } from "@/components/manager-hub/leagues/league-players-panel";
import { LeaguePointsPanel } from "@/components/manager-hub/leagues/league-points-panel";
import { LeagueSchedulePanel } from "@/components/manager-hub/leagues/league-schedule-panel";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import {
  currentWeekFromEvents,
  formatDisplayDate,
  formatDisplayTime,
} from "@/lib/leagues/schedule";
import type { LeagueDivision } from "@/lib/leagues/divisions";
import type { LeaguePlayerRow } from "@/lib/leagues/players";
import type { League } from "@/lib/leagues/types";
import type { LeagueTeamNumber } from "@/lib/schedule/types";
import {
  COURSE_SIDE_LABELS,
  SCORING_FORMAT_LABELS,
  STATUS_LABELS,
  WEEKDAY_LABELS,
} from "@/lib/leagues/types";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "players", label: "Players" },
  { id: "divisions", label: "Divisions" },
  { id: "schedule", label: "Schedule" },
  { id: "pairings", label: "Pairings" },
  { id: "scoring", label: "Scoring" },
  { id: "points", label: "Points" },
  { id: "payouts", label: "Payouts" },
  { id: "standings", label: "Standings" },
  { id: "results", label: "Results" },
  { id: "settings", label: "Settings" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function PlaceholderTab({
  title,
  body,
  nextSteps,
}: {
  title: string;
  body: string;
  nextSteps: string[];
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card p-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-amber-700">
        Placeholder — coming next
      </p>
      <h3 className="mt-2 text-xl font-bold text-foreground">{title}</h3>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {nextSteps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
    </div>
  );
}

export function LeagueDetail({
  league,
  clubhouseGolfers = [],
  guestGolfers = [],
  leaguePlayers = [],
  divisions = [],
  leagueTeams = [],
}: {
  league: League;
  clubhouseGolfers?: Array<{
    id: string;
    first_name: string;
    last_name: string;
  }>;
  guestGolfers?: Array<{
    id: string;
    first_name: string;
    last_name: string;
    handicap: number | null;
  }>;
  leaguePlayers?: LeaguePlayerRow[];
  divisions?: LeagueDivision[];
  leagueTeams?: LeagueTeamNumber[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("tab") as TabId) || "overview";
  const justCreated = searchParams.get("created") === "1";
  const [tab, setTab] = useState<TabId>(
    TABS.some((t) => t.id === initialTab) ? initialTab : "overview"
  );
  const [message, setMessage] = useState<string | null>(null);
  const [scoringPreview, setScoringPreview] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const joinCode = league.join_code;

  const events = useMemo(
    () =>
      [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number),
    [league.events]
  );
  const currentWeekNumber = currentWeekFromEvents(events);
  const currentWeekEvent =
    events.find((e) => e.week_number === currentWeekNumber) ?? events[0];
  const nextEvent = events.find(
    (e) => e.status === "scheduled" || e.status === "postponed"
  );
  const [scoringEventId, setScoringEventId] = useState(
    currentWeekEvent?.id ?? ""
  );
  const scoringEvent =
    events.find((e) => e.id === scoringEventId) ?? currentWeekEvent;

  function selectTab(next: TabId) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    router.replace(`${url.pathname}?${url.searchParams.toString()}`, {
      scroll: false,
    });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-sm font-medium text-fairway">
            <Link href="/dashboard/leagues" className="hover:underline">
              Leagues
            </Link>
            <span className="text-muted-foreground"> / </span>
            Manage
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              {league.name}
            </h1>
            <StatusBadge status={STATUS_LABELS[league.status]} />
          </div>
          <p className="mt-2 text-muted-foreground">
            {league.season_year} · {WEEKDAY_LABELS[league.recurring_day]}s ·{" "}
            {league.registered_players} players · Week{" "}
            {currentWeekNumber || 0} of {league.scheduled_weeks}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <JoinCodeBadge code={joinCode} size="lg" />
            <p className="text-xs text-muted-foreground">
              Permanent join code — cannot be changed or reused.
            </p>
          </div>
        </div>
        <Link
          href={`/dashboard/leagues/${league.id}/edit`}
          className="inline-flex h-10 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-muted-foreground hover:bg-muted"
        >
          Edit settings
        </Link>
      </div>

      {justCreated ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-900 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          <p className="font-semibold">League created</p>
          <p className="mt-1">
            Share join code <span className="font-mono font-bold">{joinCode}</span>{" "}
            with golfers after they have a FairCard account. The code never
            grants manager access.
          </p>
          <div className="mt-3">
            <JoinCodeBadge code={joinCode} />
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto border-b border-border">
        <nav className="flex min-w-max gap-1" aria-label="League sections">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={
                  active
                    ? "border-b-2 border-fairway px-4 py-3 text-sm font-semibold text-fairway-dark"
                    : "border-b-2 border-transparent px-4 py-3 text-sm font-medium text-muted-foreground hover:text-foreground"
                }
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {message ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {message}
        </div>
      ) : null}

      {tab === "overview" ? (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: "Registered golfers",
                value: league.registered_players,
                icon: Users,
              },
              {
                label: "Current week",
                value: currentWeekNumber || "—",
                icon: Flag,
              },
              {
                label: "Scheduled weeks",
                value: league.scheduled_weeks,
                icon: CalendarDays,
              },
              {
                label: "Scheduled groups",
                value: "—",
                icon: Shuffle,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-2xl border border-border bg-card p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-muted-foreground">{card.label}</p>
                    <Icon className="h-4 w-4 text-fairway" />
                  </div>
                  <p className="mt-2 text-3xl font-bold text-foreground">
                    {card.value}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="text-lg font-bold text-foreground">
                Next league night
              </h2>
              {nextEvent ? (
                <div className="mt-3 space-y-1 text-sm text-muted-foreground">
                  <p className="text-base font-semibold text-foreground">
                    Week {nextEvent.week_number} ·{" "}
                    {formatDisplayDate(nextEvent.event_date)}
                  </p>
                  <p>
                    {formatDisplayTime(nextEvent.start_time)} ·{" "}
                    {nextEvent.holes} holes
                  </p>
                  <StatusBadge
                    status={
                      nextEvent.status.charAt(0).toUpperCase() +
                      nextEvent.status.slice(1)
                    }
                  />
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">
                  No upcoming scheduled nights.
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="text-lg font-bold text-foreground">Quick actions</h2>
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => selectTab("players")}
                  className="rounded-xl border border-border px-3 py-3 text-left text-sm font-semibold text-foreground hover:bg-fairway-soft/50"
                >
                  Manage players
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("pairings")}
                  className="rounded-xl border border-border px-3 py-3 text-left text-sm font-semibold text-foreground hover:bg-fairway-soft/50"
                >
                  Create pairings
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("scoring")}
                  className="rounded-xl border border-border px-3 py-3 text-left text-sm font-semibold text-foreground hover:bg-fairway-soft/50"
                >
                  Enter scores
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="text-lg font-bold text-foreground">
                Recent league results
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Results will appear here after scoring is connected. No scores
                have been entered for this league yet.
              </p>
            </section>

            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <h2 className="text-lg font-bold text-foreground">
                Upcoming events
              </h2>
              <ul className="mt-3 space-y-2">
                {events
                  .filter((e) => e.status === "scheduled" || e.status === "postponed")
                  .slice(0, 4)
                  .map((event) => (
                    <li
                      key={event.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm"
                    >
                      <span className="font-medium text-foreground">
                        Week {event.week_number} ·{" "}
                        {formatDisplayDate(event.event_date)}
                      </span>
                      <span className="text-muted-foreground">
                        {formatDisplayTime(event.start_time)}
                      </span>
                    </li>
                  ))}
                {events.filter(
                  (e) => e.status === "scheduled" || e.status === "postponed"
                ).length === 0 ? (
                  <li className="text-sm text-muted-foreground">No upcoming events.</li>
                ) : null}
              </ul>
            </section>
          </div>
        </div>
      ) : null}

      {tab === "schedule" ? (
        <LeagueSchedulePanel
          league={league}
          clubhouseGolfers={clubhouseGolfers}
          guestGolfers={guestGolfers}
          leaguePlayers={leaguePlayers}
          divisions={divisions}
        />
      ) : null}

      {tab === "players" ? (
        <LeaguePlayersPanel
          league={league}
          players={leaguePlayers}
          guestGolfers={guestGolfers}
        />
      ) : null}

      {tab === "divisions" ? (
        <LeagueDivisionsPanel
          league={league}
          leaguePlayers={leaguePlayers}
          teams={leagueTeams}
          initialDivisions={divisions}
        />
      ) : null}

      {tab === "pairings" ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-bold text-foreground">Weekly pairings</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Open any league night to generate, edit, save draft, or publish
            pairings. Published groups will be available to the FairCard mobile
            apps. Score entry is limited to golfers in the same published group.
          </p>
          <ul className="mt-4 space-y-2">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex flex-col gap-2 rounded-xl border border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-semibold text-foreground">
                    Week {event.week_number} · {formatDisplayDate(event.event_date)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {formatDisplayTime(
                      event.first_tee_time || event.start_time
                    )}{" "}
                    · {event.holes} holes
                  </p>
                </div>
                <Link
                  href={`/dashboard/leagues/${league.id}/events/${event.id}/pairings`}
                  className="inline-flex h-10 items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
                >
                  Manage pairings
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === "points" ? (
        <LeaguePointsPanel league={league} divisions={divisions} />
      ) : null}

      {tab === "payouts" ? <LeaguePayoutsPanel league={league} /> : null}

      {tab === "scoring" ? (
        <section className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-lg font-bold text-foreground">League scoring</h2>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Live score entry, review, and corrections use the centralized Live
              Scoring system. Start Week freezes FairCard Handicaps for the
              selected competition night. Finalize Week processes eligible
              rounds after scoring is complete.
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <label className="text-sm">
                <span className="mb-1 block font-medium text-muted-foreground">
                  Competition week
                </span>
                <select
                  className="h-10 rounded-xl border border-border bg-background px-3"
                  value={scoringEvent?.id ?? ""}
                  onChange={(e) => setScoringEventId(e.target.value)}
                >
                  {events.map((e) => (
                    <option key={e.id} value={e.id}>
                      Week {e.week_number} · {formatDisplayDate(e.event_date)} ·{" "}
                      {e.status}
                    </option>
                  ))}
                </select>
              </label>
              {scoringEvent ? (
                <p className="pb-2 text-sm text-muted-foreground">
                  Status:{" "}
                  <span className="font-semibold capitalize text-foreground">
                    {scoringEvent.status}
                  </span>
                </p>
              ) : null}
            </div>
            {message ? (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
                {message}
              </div>
            ) : null}
            {scoringPreview ? (
              <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl border border-border bg-muted px-4 py-3 text-xs text-muted-foreground">
                {scoringPreview}
              </pre>
            ) : null}
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={pending || !scoringEvent}
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                onClick={() => {
                  if (!scoringEvent) return;
                  setMessage(null);
                  startTransition(async () => {
                    const result = await startLeagueWeekAction(
                      league.id,
                      scoringEvent.id
                    );
                    if (!result.ok) {
                      setMessage(result.message);
                      return;
                    }
                    setMessage(
                      result.alreadyStarted
                        ? "Week already started — handicaps locked."
                        : `Week started. Locked ${result.lockedCount} handicap snapshot(s).`
                    );
                    router.refresh();
                  });
                }}
              >
                Start Week
              </button>
              <button
                type="button"
                disabled={pending || !scoringEvent}
                className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => {
                  if (!scoringEvent) return;
                  setMessage(null);
                  startTransition(async () => {
                    const pre = await previewFinalizeWeekAction(
                      league.id,
                      scoringEvent.id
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
                    setScoringPreview(summary);
                    if (!p.canFinalize) {
                      setMessage(
                        "Week is not ready to finalize. Review the preview."
                      );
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
                      scoringEvent.id,
                      true
                    );
                    if (!result.ok) {
                      setMessage(result.message);
                      return;
                    }
                    setMessage(
                      `Week finalized. Processed ${result.processed} round(s); updated ${result.updatedGolfers} golfer handicap(s).`
                    );
                    router.refresh();
                  });
                }}
              >
                Finalize Week
              </button>
              <Link
                href={`/dashboard/scoring?kind=league&id=${league.id}${
                  scoringEvent ? `&event=${scoringEvent.id}` : ""
                }`}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Open Live Scoring
              </Link>
              <button
                type="button"
                onClick={() => selectTab("pairings")}
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted"
              >
                Manage pairings
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {tab === "standings" ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-bold text-foreground">League standings</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Weekly boards and exports live on the shared Standings page. Season
            place-points are not configured yet — weekly ranks use entered
            scorecards and the FairCard scoring engine only.
          </p>
          <a
            href={`/dashboard/standings?tab=leagues&league=${league.id}`}
            className="mt-4 inline-flex h-10 items-center rounded-full bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
          >
            Open Standings
          </a>
        </section>
      ) : null}

      {tab === "results" ? (
        <PlaceholderTab
          title="League results"
          body="Completed round summaries and skins results will appear here after scoring ships."
          nextSteps={[
            "Week-by-week result cards",
            "Historical preservation when schedules change",
          ]}
        />
      ) : null}

      {tab === "settings" ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-bold text-foreground">League settings</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
            {[
              ["Course", league.course_name],
              ["Season", String(league.season_year)],
              ["Day", WEEKDAY_LABELS[league.recurring_day]],
              ["Start time", formatDisplayTime(league.default_start_time)],
              ["Holes", String(league.holes)],
              ["Side", COURSE_SIDE_LABELS[league.course_side]],
              ["Tees", league.tee_selection],
              ["Type", league.competition_type],
              ["Format", SCORING_FORMAT_LABELS[league.scoring_format]],
              ["Basis", league.scoring_basis],
              ["Handicap %", `${league.handicap_allowance_pct}%`],
              ["Skins", league.skins_enabled ? "Enabled (not calculated)" : "Off"],
              ["Start style", league.start_style.replace("_", " ")],
              ["Pairings", league.pairing_mode],
              ["Group size", String(league.default_group_size)],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-xl border border-border px-3 py-2"
              >
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  {label}
                </dt>
                <dd className="mt-0.5 font-medium capitalize text-foreground">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          {league.description ? (
            <p className="mt-4 text-sm text-muted-foreground">{league.description}</p>
          ) : null}
          <Link
            href={`/dashboard/leagues/${league.id}/edit`}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
          >
            <ClipboardList className="h-4 w-4" />
            Edit league settings
          </Link>
        </section>
      ) : null}
    </div>
  );
}
