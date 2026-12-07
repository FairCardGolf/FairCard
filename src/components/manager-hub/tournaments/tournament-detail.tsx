"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarDays,
  Flag,
  Lock,
  Shuffle,
  Trophy,
  Users,
} from "lucide-react";
import {
  finalizeTournamentAction,
  regenerateTournamentJoinCodeAction,
  startTournamentAction,
} from "@/app/dashboard/tournaments/actions";
import { JoinCodeBadge } from "@/components/manager-hub/leagues/join-code-badge";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import {
  formatDisplayDate,
  formatDisplayTime,
} from "@/lib/leagues/schedule";
import { TournamentLeaderboardPanel } from "@/components/manager-hub/tournaments/tournament-leaderboard-panel";
import { TournamentPairingsPanel } from "@/components/manager-hub/tournaments/tournament-pairings-panel";
import { TournamentPlayersPanel } from "@/components/manager-hub/tournaments/tournament-players-panel";
import { TournamentCourseSetupPanel } from "@/components/manager-hub/tournaments/tournament-course-setup-panel";
import { TournamentScorecardPanel } from "@/components/manager-hub/tournaments/tournament-scorecard-panel";
import { TournamentDivisionsPanel } from "@/components/manager-hub/tournaments/tournament-divisions-panel";
import { TournamentMatchesPanel } from "@/components/manager-hub/tournaments/tournament-matches-panel";
import { TournamentResultsPanel } from "@/components/manager-hub/tournaments/tournament-results-panel";
import type {
  TournamentPlayerRow,
  TournamentTeamRow,
} from "@/lib/tournaments/players";
import type { TournamentPairingRow } from "@/lib/tournaments/pairings-store";
import type {
  LeaderboardRow,
  LoadedScorecard,
} from "@/lib/tournaments/scoring-store";
import type { TournamentDivisionRow } from "@/lib/tournaments/divisions";
import type { TournamentMatchRow } from "@/lib/tournaments/matches";
import type { FinalizationPreview } from "@/lib/tournaments/lifecycle";
import type { HoleSetup } from "@/lib/scoring/types";
import {
  FORMAT_LABELS,
  STATUS_LABELS,
  type Tournament,
} from "@/lib/tournaments/types";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "players", label: "Players" },
  { id: "course", label: "Course" },
  { id: "flights", label: "Flights" },
  { id: "rounds", label: "Rounds" },
  { id: "pairings", label: "Pairings" },
  { id: "scoring", label: "Scoring" },
  { id: "matches", label: "Matches" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "results", label: "Results" },
  { id: "settings", label: "Settings" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const COURSE_SIDE_LABELS: Record<string, string> = {
  front_nine: "Front nine",
  back_nine: "Back nine",
  full_course: "Full course",
};

function formatDateRange(start: string, end: string | null) {
  const startLabel = formatDisplayDate(start);
  if (!end || end === start) return startLabel;
  return `${startLabel} – ${formatDisplayDate(end)}`;
}

export function TournamentDetail({
  tournament,
  players = [],
  teams = [],
  pairingsByRound = {},
  leaderboard = [],
  courseSetup,
  persistedHoles = [],
  divisions = [],
  matches = [],
  scorecard = null,
  selectedGolferId = null,
  selectedTeamId = null,
  finalizationPreview = null,
  handicapSummary = null,
}: {
  tournament: Tournament;
  players?: TournamentPlayerRow[];
  teams?: TournamentTeamRow[];
  pairingsByRound?: Record<string, TournamentPairingRow[]>;
  leaderboard?: LeaderboardRow[];
  courseSetup: {
    course_rating: number | null;
    slope_rating: number | null;
    tee_par: number | null;
    holes: HoleSetup[];
    netReady: boolean;
  };
  persistedHoles?: HoleSetup[];
  divisions?: TournamentDivisionRow[];
  matches?: TournamentMatchRow[];
  scorecard?: LoadedScorecard | null;
  selectedGolferId?: string | null;
  selectedTeamId?: string | null;
  finalizationPreview?: FinalizationPreview | null;
  handicapSummary?: {
    processed: number;
    pending: number;
    skipped: number;
    errors: number;
  } | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("tab") as TabId) || "overview";
  const justCreated = searchParams.get("created") === "1";
  const visibleTabs = TABS.filter((t) => {
    if (t.id === "matches") {
      return tournament.tournament_format === "match_play";
    }
    if (t.id === "flights") {
      return tournament.flights_enabled;
    }
    return true;
  });
  const [tab, setTab] = useState<TabId>(
    visibleTabs.some((t) => t.id === initialTab) ? initialTab : "overview"
  );
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState(tournament.join_code);

  const rounds = useMemo(
    () =>
      [...(tournament.rounds ?? [])].sort(
        (a, b) => a.round_number - b.round_number
      ),
    [tournament.rounds]
  );

  const currentRound =
    rounds.find((r) => r.status === "in_progress") ??
    rounds.find((r) => r.status === "scheduled") ??
    rounds[0] ??
    null;

  const nextRound = rounds.find(
    (r) => r.status === "scheduled" || r.status === "in_progress"
  );

  const handicapsLocked = Boolean(tournament.handicaps_locked_at);
  const canManagePlayers =
    !handicapsLocked &&
    (tournament.status === "draft" || tournament.status === "upcoming");
  const canStart =
    !tournament.started_at &&
    (tournament.status === "upcoming" || tournament.status === "draft");
  const canFinalize =
    Boolean(tournament.started_at) && !tournament.finalized_at;
  const [finalizeConfirm, setFinalizeConfirm] = useState("");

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
            <Link href="/dashboard/tournaments" className="hover:underline">
              Tournaments
            </Link>
            <span className="text-slate-400"> / </span>
            Manage
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              {tournament.name}
            </h1>
            <StatusBadge status={STATUS_LABELS[tournament.status]} />
          </div>
          <p className="mt-2 text-slate-600">
            {formatDateRange(tournament.start_date, tournament.end_date)} ·{" "}
            {FORMAT_LABELS[tournament.tournament_format]} ·{" "}
            {tournament.registered_golfers} golfers · {tournament.rounds_count}{" "}
            round{tournament.rounds_count === 1 ? "" : "s"}
            {currentRound
              ? ` · Current round ${currentRound.round_number}`
              : ""}
            {tournament.scheduled_groups
              ? ` · ${tournament.scheduled_groups} groups`
              : ""}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <JoinCodeBadge code={joinCode} size="lg" />
            <button
              type="button"
              disabled={
                pending ||
                tournament.status === "archived" ||
                tournament.status === "completed"
              }
              className="text-sm font-semibold text-slate-600 underline-offset-2 hover:underline disabled:opacity-50"
              onClick={() => {
                startTransition(async () => {
                  const result = await regenerateTournamentJoinCodeAction(
                    tournament.id
                  );
                  if (!result.ok) {
                    setMessage(result.message);
                    return;
                  }
                  if (result.joinCode) setJoinCode(result.joinCode);
                  router.refresh();
                });
              }}
            >
              Regenerate code
            </button>
          </div>
        </div>
        <Link
          href={`/dashboard/tournaments/${tournament.id}/edit`}
          className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Edit settings
        </Link>
      </div>

      {justCreated ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-900">
          <p className="font-semibold">Tournament created</p>
          <p className="mt-1">
            Share join code{" "}
            <span className="font-mono font-bold">{joinCode}</span> with golfers
            who already have a FairCard account. The code never grants manager
            access.
          </p>
          <div className="mt-3">
            <JoinCodeBadge code={joinCode} />
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto border-b border-slate-200">
        <nav className="flex min-w-max gap-1" aria-label="Tournament sections">
          {visibleTabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={
                  active
                    ? "border-b-2 border-fairway px-4 py-3 text-sm font-semibold text-fairway-dark"
                    : "border-b-2 border-transparent px-4 py-3 text-sm font-medium text-slate-500 hover:text-slate-800"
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
                value: tournament.registered_golfers,
                icon: Users,
              },
              {
                label:
                  tournament.competition_type === "team"
                    ? "Teams"
                    : "Competition",
                value:
                  tournament.competition_type === "team"
                    ? "—"
                    : "Individual",
                icon: Trophy,
              },
              {
                label: "Rounds",
                value: tournament.rounds_count,
                icon: Flag,
              },
              {
                label: "Scheduled groups",
                value: tournament.scheduled_groups || "—",
                icon: Shuffle,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-500">{card.label}</p>
                    <Icon className="h-4 w-4 text-fairway" />
                  </div>
                  <p className="mt-2 text-3xl font-bold text-slate-900">
                    {card.value}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Tournament snapshot
              </h2>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Format</dt>
                  <dd className="font-semibold text-slate-900">
                    {FORMAT_LABELS[tournament.tournament_format]}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Next starting time</dt>
                  <dd className="font-semibold text-slate-900">
                    {nextRound
                      ? `${formatDisplayDate(nextRound.round_date)} · ${formatDisplayTime(nextRound.start_time)}`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Course</dt>
                  <dd className="font-semibold text-slate-900">
                    {tournament.holes} holes ·{" "}
                    {COURSE_SIDE_LABELS[tournament.course_side] ??
                      tournament.course_side}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1 text-slate-500">
                    Tournament handicap
                    {handicapsLocked ? (
                      <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden />
                    ) : null}
                  </dt>
                  <dd className="font-semibold text-slate-900">
                    {handicapsLocked
                      ? "Locked for this event"
                      : "Not locked yet"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Live scoring progress</dt>
                  <dd className="mt-1 font-medium text-slate-700">
                    Scoring engine not connected yet. Progress will appear here
                    once scorecards can be submitted.
                  </dd>
                </div>
              </dl>
              <p className="mt-4 text-xs text-slate-500">
                FairCard Handicaps are internal estimates, not USGA or GHIN
                Handicap Indexes. Snapshots will lock when a tournament
                officially begins.
              </p>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">Quick actions</h2>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => selectTab("players")}
                  disabled={!canManagePlayers}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Manage Players
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("pairings")}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50"
                >
                  Create Pairings
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("rounds")}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50"
                >
                  Manage Tee Times
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("scoring")}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50"
                >
                  Enter Scores
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("leaderboard")}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50"
                >
                  View Leaderboard
                </button>
                <button
                  type="button"
                  disabled={!canStart || pending}
                  title={
                    canStart
                      ? "Locks each golfer's FairCard Handicap snapshot for the event."
                      : "Start is available before the tournament has begun."
                  }
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50 disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => {
                    setMessage(null);
                    startTransition(async () => {
                      const result = await startTournamentAction(tournament.id);
                      if (!result.ok) {
                        setMessage(result.message);
                        return;
                      }
                      setMessage(
                        result.netReady
                          ? `Tournament started. Locked ${result.lockedCount ?? 0} handicap snapshot(s). Net scoring is ready.`
                          : `Tournament started. Locked ${result.lockedCount ?? 0} handicap snapshot(s). Add course rating, slope, and par before enabling net scoring.`
                      );
                      router.refresh();
                    });
                  }}
                >
                  Start Tournament
                </button>
                <div className="rounded-xl border border-slate-200 px-3 py-3 sm:col-span-2">
                  <p className="text-sm font-semibold text-slate-800">
                    Finalize Tournament
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Type FINALIZE to confirm. Safe to retry. Eligible individual
                    rounds are marked for FairCard Handicap processing; team
                    scramble/alternate-shot scores are excluded.
                  </p>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      value={finalizeConfirm}
                      onChange={(e) => setFinalizeConfirm(e.target.value)}
                      placeholder="FINALIZE"
                      disabled={!canFinalize || pending}
                      className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-sm disabled:opacity-50"
                    />
                    <button
                      type="button"
                      disabled={
                        !canFinalize ||
                        pending ||
                        finalizeConfirm.trim().toUpperCase() !== "FINALIZE"
                      }
                      className="rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => {
                        setMessage(null);
                        startTransition(async () => {
                          const result = await finalizeTournamentAction(
                            tournament.id,
                            finalizeConfirm
                          );
                          if (!result.ok) {
                            setMessage(result.message);
                            return;
                          }
                          setFinalizeConfirm("");
                          setMessage("Tournament finalized.");
                          router.refresh();
                        });
                      }}
                    >
                      Confirm finalize
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
              <div className="mb-3 flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-fairway" />
                <h2 className="text-lg font-bold text-slate-900">
                  Upcoming rounds
                </h2>
              </div>
              {rounds.length === 0 ? (
                <p className="text-sm text-slate-600">
                  No rounds configured. Edit the tournament to add round
                  schedules.
                </p>
              ) : (
                <ul className="space-y-2">
                  {rounds.map((round) => (
                    <li
                      key={round.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2 text-sm"
                    >
                      <span className="font-medium text-slate-800">
                        Round {round.round_number} ·{" "}
                        {formatDisplayDate(round.round_date)}
                      </span>
                      <span className="text-slate-500 capitalize">
                        {formatDisplayTime(round.start_time)} ·{" "}
                        {round.holes ?? tournament.holes} holes ·{" "}
                        {round.status.replace("_", " ")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {tab === "players" ? (
        <TournamentPlayersPanel
          tournament={tournament}
          players={players}
          teams={teams}
        />
      ) : null}

      {tab === "rounds" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Round schedule</h2>
          <p className="mt-1 text-sm text-slate-600">
            Dates, start times, and tee settings saved with this tournament.
            Pairing and live tee-sheet overrides will use this schedule.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-2">Round</th>
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Start</th>
                  <th className="px-2 py-2">Tee</th>
                  <th className="px-2 py-2">Style</th>
                  <th className="px-2 py-2">Holes</th>
                  <th className="px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {rounds.map((round) => (
                  <tr
                    key={round.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="px-2 py-3 font-semibold text-slate-900">
                      {round.round_number}
                    </td>
                    <td className="px-2 py-3">
                      {formatDisplayDate(round.round_date)}
                    </td>
                    <td className="px-2 py-3">
                      {formatDisplayTime(round.start_time)}
                    </td>
                    <td className="px-2 py-3 capitalize">
                      {round.tee_selection ?? tournament.tee_selection}
                    </td>
                    <td className="px-2 py-3">
                      {(round.start_style ?? tournament.start_style) ===
                      "shotgun"
                        ? "Shotgun"
                        : "Tee times"}
                    </td>
                    <td className="px-2 py-3">
                      {round.holes ?? tournament.holes}
                    </td>
                    <td className="px-2 py-3 capitalize">{round.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {tab === "pairings" ? (
        <TournamentPairingsPanel
          tournament={tournament}
          pairingsByRound={pairingsByRound}
        />
      ) : null}

      {tab === "course" ? (
        <TournamentCourseSetupPanel
          tournament={tournament}
          initial={courseSetup}
        />
      ) : null}

      {tab === "flights" ? (
        <TournamentDivisionsPanel
          tournament={tournament}
          divisions={divisions}
        />
      ) : null}

      {tab === "scoring" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
            <p className="text-slate-600">
              Clubhouse-wide live monitoring and audited corrections use the
              shared Live Scoring backend.
            </p>
            <Link
              href={`/dashboard/scoring?kind=tournament&id=${tournament.id}${
                currentRound?.id ? `&round=${currentRound.id}` : ""
              }`}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              Open Live Scoring
            </Link>
          </div>
          <TournamentScorecardPanel
            tournament={tournament}
            roundId={currentRound?.id ?? null}
            holes={persistedHoles}
            players={players}
            teams={teams}
            initialScorecard={scorecard}
            initialGolferId={selectedGolferId}
            initialTeamId={selectedTeamId}
          />
        </div>
      ) : null}

      {tab === "matches" ? (
        <TournamentMatchesPanel
          tournament={tournament}
          roundId={currentRound?.id ?? null}
          holes={persistedHoles}
          players={players}
          matches={matches}
        />
      ) : null}

      {tab === "leaderboard" ? (
        <TournamentLeaderboardPanel
          tournament={tournament}
          rows={leaderboard}
          matches={matches}
        />
      ) : null}

      {tab === "results" ? (
        <TournamentResultsPanel
          tournament={tournament}
          leaderboard={leaderboard}
          matches={matches}
          preview={finalizationPreview}
          handicapSummary={handicapSummary}
        />
      ) : null}

      {tab === "settings" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Tournament settings
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Review saved configuration. Use Edit settings to change values.
              </p>
            </div>
            <Link
              href={`/dashboard/tournaments/${tournament.id}/edit`}
              className="inline-flex h-10 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
            >
              Edit Tournament
            </Link>
          </div>
          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            {[
              ["Name", tournament.name],
              ["Status", STATUS_LABELS[tournament.status]],
              ["Dates", formatDateRange(tournament.start_date, tournament.end_date)],
              ["Format", FORMAT_LABELS[tournament.tournament_format]],
              ["Scoring basis", tournament.scoring_basis],
              ["Handicap allowance", `${tournament.handicap_allowance_pct}%`],
              [
                "Start style",
                tournament.start_style === "shotgun"
                  ? "Shotgun"
                  : "Standard tee times",
              ],
              [
                "Tee interval",
                `${tournament.tee_interval_minutes} minutes`,
              ],
              ["Group size", String(tournament.default_group_size)],
              ["Max golfers", String(tournament.max_golfers)],
              [
                "Optional competitions",
                [
                  tournament.skins_enabled ? "Skins" : null,
                  tournament.closest_to_pin_enabled ? "Closest to pin" : null,
                  tournament.longest_drive_enabled ? "Longest drive" : null,
                  tournament.flights_enabled ? "Flights" : null,
                  tournament.payouts_enabled ? "Payouts" : null,
                ]
                  .filter(Boolean)
                  .join(", ") || "None",
              ],
              ["Join code", joinCode || "—"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-slate-500">{label}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
          {tournament.description ? (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="text-sm text-slate-500">Description</p>
              <p className="mt-1 text-sm text-slate-800">
                {tournament.description}
              </p>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
