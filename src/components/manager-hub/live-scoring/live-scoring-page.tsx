"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Flag,
  RefreshCw,
  Search,
  Trophy,
  Users,
} from "lucide-react";
import {
  setScorecardReviewAction,
  saveLiveScoresAction,
} from "@/app/dashboard/scoring/actions";
import { ScoreCorrectionModal } from "@/components/manager-hub/live-scoring/score-correction-modal";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import {
  GROUP_STATUS_LABELS,
  type GroupScoreStatus,
  type LiveEventCard,
  type LivePlayingGroup,
  type LiveScorecardDetail,
  type LiveScoringSummary,
  type ScoringIssue,
} from "@/lib/live-scoring/types";
import type { LeaderboardRow } from "@/lib/tournaments/scoring-store";
import type { FinalizationReadiness } from "@/lib/live-scoring/finalization";

function formatDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatTime(value: string | null) {
  if (!value) return "—";
  if (/^\d{1,2}:\d{2}/.test(value)) return value.slice(0, 5);
  return value;
}

function badgeLabel(status: string) {
  switch (status) {
    case "active":
      return "Active";
    case "upcoming":
      return "Upcoming";
    case "completed":
      return "Completed";
    case "draft":
      return "Draft";
    case "archived":
      return "Archived";
    case "finalized":
      return "Completed";
    case "needs_review":
    case "returned":
    case "submitted":
      return "Pending Review";
    case "approved":
      return "Manager Approved";
    case "playing":
    case "incomplete":
      return "In Progress";
    case "not_started":
      return "Scheduled";
    default:
      return status.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

export function LiveScoringPage({
  summary,
  events,
  issues,
  initialKind,
  initialEventId,
  initialRoundId,
  groups,
  scorecard,
  leaderboard,
  readiness,
  loadedAt,
}: {
  summary: LiveScoringSummary;
  events: LiveEventCard[];
  issues: ScoringIssue[];
  initialKind: "all" | "league" | "tournament";
  initialEventId: string | null;
  initialRoundId: string | null;
  groups: LivePlayingGroup[];
  scorecard: LiveScorecardDetail | null;
  leaderboard: LeaderboardRow[];
  readiness: FinalizationReadiness | null;
  loadedAt: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | "league" | "tournament">(initialKind);
  const [eventFilter, setEventFilter] = useState(initialEventId ?? "all");
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [lastUpdated, setLastUpdated] = useState(loadedAt);
  const [pending, startTransition] = useTransition();
  const [editHole, setEditHole] = useState<number | null>(null);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [scoreDraft, setScoreDraft] = useState<Record<number, string>>({});

  useEffect(() => {
    setLastUpdated(loadedAt);
  }, [loadedAt]);

  useEffect(() => {
    if (!scorecard) {
      setScoreDraft({});
      return;
    }
    const next: Record<number, string> = {};
    for (const h of scorecard.holes) {
      next[h.hole_number] = h.gross != null ? String(h.gross) : "";
    }
    setScoreDraft(next);
  }, [scorecard]);

  // Automatic live refresh — clubhouse-scoped via server query params.
  useEffect(() => {
    const id = window.setInterval(() => {
      startTransition(() => {
        router.refresh();
        setLastUpdated(new Date().toISOString());
      });
    }, 20_000);
    return () => window.clearInterval(id);
  }, [router]);

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      if (kind !== "all" && event.kind !== kind) return false;
      if (eventFilter !== "all" && event.id !== eventFilter) return false;
      if (dateFilter && event.eventDate !== dateFilter) return false;
      if (statusFilter !== "all" && event.status !== statusFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        if (
          !event.name.toLowerCase().includes(q) &&
          !event.formatLabel.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [events, kind, eventFilter, dateFilter, statusFilter, query]);

  const selectedEvent =
    filteredEvents.find((e) => e.id === initialEventId) ??
    events.find((e) => e.id === initialEventId) ??
    null;

  function openEvent(event: LiveEventCard) {
    const params = new URLSearchParams();
    params.set("kind", event.kind);
    params.set("id", event.id);
    if (event.roundOrEventId) params.set("round", event.roundOrEventId);
    router.push(`/dashboard/scoring?${params.toString()}`);
  }

  function openGroupScorecard(group: LivePlayingGroup, golferId?: string) {
    if (!selectedEvent?.roundOrEventId) return;
    const params = new URLSearchParams();
    params.set("kind", selectedEvent.kind);
    params.set("id", selectedEvent.id);
    params.set("round", selectedEvent.roundOrEventId);
    params.set("group", group.id);
    if (golferId) params.set("golfer", golferId);
    else if (group.golferIds[0]) params.set("golfer", group.golferIds[0]);
    if (group.scorecardIds[0]) params.set("scorecard", group.scorecardIds[0]);
    router.push(`/dashboard/scoring?${params.toString()}`);
  }

  function refresh() {
    startTransition(() => {
      router.refresh();
      setLastUpdated(new Date().toISOString());
    });
  }

  function saveScorecard(submit: boolean) {
    if (!scorecard || !selectedEvent) return;
    const scores = scorecard.holes.map((h) => ({
      hole_number: h.hole_number,
      gross:
        scoreDraft[h.hole_number]?.trim() === ""
          ? null
          : Number(scoreDraft[h.hole_number]),
      picked_up: h.picked_up,
      conceded: h.conceded,
    }));
    startTransition(async () => {
      const result = await saveLiveScoresAction({
        competitionType: scorecard.kind,
        competitionId: scorecard.competitionId,
        roundOrEventId: scorecard.roundOrEventId,
        golferId: scorecard.golferId,
        teamId: scorecard.teamId,
        pairingId: scorecard.pairingId,
        scores,
        submit,
      });
      setReviewMessage(result.ok ? "Scores saved." : result.message);
      if (result.ok) router.refresh();
    });
  }

  function review(status: "approved" | "returned" | "needs_review") {
    if (!scorecard || scorecard.id === "new") return;
    startTransition(async () => {
      const result = await setScorecardReviewAction({
        competitionType: scorecard.kind,
        competitionId: scorecard.competitionId,
        scorecardId: scorecard.id,
        roundOrEventId: scorecard.roundOrEventId,
        status,
      });
      setReviewMessage(result.ok ? `Scorecard marked ${status.replaceAll("_", " ")}.` : result.message);
      if (result.ok) router.refresh();
    });
  }

  const summaryCards = [
    { label: "Active Events", value: summary.activeEvents, icon: Trophy },
    {
      label: "Golfers Currently Playing",
      value: summary.golfersPlaying,
      icon: Users,
    },
    {
      label: "Active Playing Groups",
      value: summary.activeGroups,
      icon: Flag,
    },
    {
      label: "Submitted Scorecards",
      value: summary.submittedScorecards,
      icon: ClipboardList,
    },
    {
      label: "Scorecards Awaiting Review",
      value: summary.awaitingReview,
      icon: CheckCircle2,
    },
    {
      label: "Scoring Issues",
      value: summary.scoringIssues,
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-emerald-800">FairCard Manager Hub</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
            Live Scoring
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Monitor and manage scoring for every active league and tournament at
            this clubhouse. Pairings and tee times stay on each event&apos;s
            management page — this hub reads those assignments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>
            Last updated{" "}
            {new Date(lastUpdated).toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
          <button
            type="button"
            onClick={refresh}
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 font-medium text-foreground hover:bg-muted disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-border bg-gradient-to-br from-card to-muted px-4 py-4"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {card.label}
                </p>
                <Icon className="h-4 w-4 text-emerald-700" />
              </div>
              <p className="mt-3 text-3xl font-semibold tabular-nums text-foreground">
                {card.value}
              </p>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="grid gap-3 lg:grid-cols-5">
          <label className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search leagues and tournaments"
              className="w-full rounded-xl border border-border py-2.5 pl-10 pr-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <select
            value={kind}
            onChange={(e) =>
              setKind(e.target.value as "all" | "league" | "tournament")
            }
            className="rounded-xl border border-border px-3 py-2.5 text-sm"
          >
            <option value="all">League or Tournament</option>
            <option value="league">Leagues only</option>
            <option value="tournament">Tournaments only</option>
          </select>
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            className="rounded-xl border border-border px-3 py-2.5 text-sm"
          >
            <option value="all">All events</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-xl border border-border px-3 py-2.5 text-sm"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {["all", "active", "upcoming", "completed", "finalized"].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${
                statusFilter === s
                  ? "bg-emerald-700 text-white"
                  : "bg-muted text-muted-foreground hover:bg-muted"
              }`}
            >
              {s === "all" ? "All statuses" : s.replaceAll("_", " ")}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-foreground">Active Events</h2>
          <p className="text-sm text-muted-foreground">
            {filteredEvents.length} shown
          </p>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-muted px-6 py-12 text-center">
            <p className="text-base font-medium text-foreground">
              No active leagues or tournaments
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Create or activate an event, then publish pairings from its
              management page. Live Scoring will display those groups here.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                href="/dashboard/leagues"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
              >
                Manage Leagues
              </Link>
              <Link
                href="/dashboard/tournaments"
                className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                Manage Tournaments
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {filteredEvents.map((event) => (
              <article
                key={`${event.kind}-${event.id}`}
                className={`rounded-2xl border bg-card p-5 shadow-sm ${
                  selectedEvent?.id === event.id
                    ? "border-emerald-500 ring-2 ring-emerald-100"
                    : "border-border"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-foreground">
                        {event.name}
                      </h3>
                      <StatusBadge status={badgeLabel(event.status)} />
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium capitalize text-muted-foreground">
                        {event.kind}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {event.formatLabel} · {event.periodLabel}
                    </p>
                  </div>
                  <div className="text-right text-sm text-muted-foreground">
                    <p>{formatDate(event.eventDate)}</p>
                    <p>{formatTime(event.startTime)}</p>
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-muted-foreground">Holes</dt>
                    <dd className="font-semibold text-foreground">{event.holes}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Golfers</dt>
                    <dd className="font-semibold text-foreground">
                      {event.participatingGolfers}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Groups</dt>
                    <dd className="font-semibold text-foreground">
                      {event.completedGroups}/{event.playingGroups}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Submitted</dt>
                    <dd className="font-semibold text-foreground">
                      {event.submittedScorecards}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                    <span>Live scoring progress</span>
                    <span>{event.progressPct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${event.progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openEvent(event)}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    View Live Scores
                  </button>
                  <button
                    type="button"
                    onClick={() => openEvent(event)}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Review Scorecards
                  </button>
                  <button
                    type="button"
                    onClick={() => openEvent(event)}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Edit Scores
                  </button>
                  <Link
                    href={
                      event.kind === "tournament"
                        ? `${event.manageHref}?tab=leaderboard`
                        : event.manageHref
                    }
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    View Leaderboard
                  </Link>
                  <Link
                    href={event.manageHref}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Manage Event
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {selectedEvent ? (
        <section className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-foreground">
                  Playing Group Overview
                </h2>
                <p className="text-sm text-muted-foreground">
                  {selectedEvent.name} · {selectedEvent.periodLabel}
                </p>
              </div>
              {readiness ? (
                <div className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                  {readiness.finalized
                    ? "Event finalized — scores locked"
                    : readiness.ready
                      ? "Ready for finalization"
                      : `${readiness.blockers.length} finalization blocker(s)`}
                  {" · "}
                  <Link
                    href={readiness.manageHref}
                    className="font-medium text-emerald-800 underline-offset-2 hover:underline"
                  >
                    Open finalization
                  </Link>
                </div>
              ) : null}
            </div>

            {groups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-muted px-5 py-10 text-center">
                <p className="font-medium text-foreground">
                  No published playing groups
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Create and publish pairings on the event management page.
                  Live Scoring will not create a second pairing system.
                </p>
                <Link
                  href={selectedEvent.manageHref}
                  className="mt-4 inline-flex rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
                >
                  Manage Event
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-border bg-card">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-border bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Group</th>
                      <th className="px-4 py-3">Tee / Start</th>
                      <th className="px-4 py-3">Golfers</th>
                      <th className="px-4 py-3">Holes</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Updated</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((group) => (
                      <tr
                        key={group.id}
                        className="border-b border-border last:border-0"
                      >
                        <td className="px-4 py-3 font-medium text-foreground">
                          {group.groupNumber}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatTime(group.teeTime)}
                          {group.startingHole != null
                            ? ` · Hole ${group.startingHole}`
                            : ""}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {group.golferNames.length
                            ? group.golferNames.join(", ")
                            : "Unassigned"}
                          {group.teamNames.length
                            ? ` · ${group.teamNames.join(", ")}`
                            : ""}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-muted-foreground">
                          {group.holesCompleted}/{group.holesExpected}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            status={
                              GROUP_STATUS_LABELS[
                                group.status as GroupScoreStatus
                              ] ?? badgeLabel(group.status)
                            }
                          />
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {group.lastScoreUpdate
                            ? new Date(group.lastScoreUpdate).toLocaleTimeString(
                                undefined,
                                { hour: "numeric", minute: "2-digit" }
                              )
                            : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => openGroupScorecard(group)}
                              className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
                            >
                              View Scorecard
                            </button>
                            <button
                              type="button"
                              onClick={() => openGroupScorecard(group)}
                              className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
                            >
                              Edit Scores
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {scorecard ? (
              <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-foreground">
                      Digital Scorecard
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {scorecard.displayName}
                      {scorecard.playerCode
                        ? ` · Player Code ${scorecard.playerCode}`
                        : ""}
                      {scorecard.playingHandicap != null
                        ? ` · HCP ${scorecard.playingHandicap}`
                        : ""}
                    </p>
                    <p className="mt-1 text-xs capitalize text-muted-foreground">
                      {scorecard.format.replaceAll("_", " ")} ·{" "}
                      {scorecard.scoringBasis} ·{" "}
                      {scorecard.status.replaceAll("_", " ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={pending || scorecard.finalized}
                      onClick={() => saveScorecard(false)}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                    >
                      Save Scores
                    </button>
                    <button
                      type="button"
                      disabled={pending || scorecard.finalized}
                      onClick={() => saveScorecard(true)}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      Submit Scorecard
                    </button>
                    <button
                      type="button"
                      disabled={pending || scorecard.id === "new"}
                      onClick={() => review("approved")}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={pending || scorecard.id === "new"}
                      onClick={() => review("returned")}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50"
                    >
                      Return
                    </button>
                  </div>
                </div>

                {scorecard.holes.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
                    Course hole setup is missing. Configure pars and stroke
                    indexes before scoring. Missing course data is never
                    invented.
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="min-w-full border-collapse text-center text-sm">
                      <thead>
                        <tr className="bg-muted text-xs uppercase text-muted-foreground">
                          <th className="border border-border px-2 py-2 text-left">
                            Hole
                          </th>
                          {scorecard.holes.map((h) => (
                            <th
                              key={h.hole_number}
                              className="border border-border px-2 py-2"
                            >
                              {h.hole_number}
                            </th>
                          ))}
                          <th className="border border-border px-2 py-2">
                            Tot
                          </th>
                        </tr>
                        <tr className="text-xs text-muted-foreground">
                          <th className="border border-border px-2 py-1 text-left font-medium">
                            Par
                          </th>
                          {scorecard.holes.map((h) => (
                            <td
                              key={`par-${h.hole_number}`}
                              className="border border-border px-2 py-1"
                            >
                              {h.par}
                            </td>
                          ))}
                          <td className="border border-border px-2 py-1 font-medium">
                            {scorecard.holes.reduce((s, h) => s + h.par, 0)}
                          </td>
                        </tr>
                        <tr className="text-xs text-muted-foreground">
                          <th className="border border-border px-2 py-1 text-left font-medium">
                            SI
                          </th>
                          {scorecard.holes.map((h) => (
                            <td
                              key={`si-${h.hole_number}`}
                              className="border border-border px-2 py-1"
                            >
                              {h.stroke_index}
                            </td>
                          ))}
                          <td className="border border-border px-2 py-1">—</td>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <th className="border border-border px-2 py-2 text-left text-xs font-medium text-muted-foreground">
                            Gross
                          </th>
                          {scorecard.holes.map((h) => (
                            <td
                              key={`gross-${h.hole_number}`}
                              className="border border-border p-1"
                            >
                              <input
                                type="number"
                                min={1}
                                max={20}
                                disabled={scorecard.finalized}
                                value={scoreDraft[h.hole_number] ?? ""}
                                onChange={(e) =>
                                  setScoreDraft((prev) => ({
                                    ...prev,
                                    [h.hole_number]: e.target.value,
                                  }))
                                }
                                onDoubleClick={() => {
                                  if (scorecard.id !== "new") {
                                    setEditHole(h.hole_number);
                                  }
                                }}
                                className="w-12 rounded border border-transparent bg-transparent px-1 py-1 text-center tabular-nums outline-none focus:border-emerald-600 focus:bg-card"
                              />
                            </td>
                          ))}
                          <td className="border border-border px-2 py-2 font-semibold tabular-nums">
                            {scorecard.grossTotal ?? "—"}
                          </td>
                        </tr>
                        {scorecard.scoringBasis !== "gross" ? (
                          <tr className="bg-muted/70">
                            <th className="border border-border px-2 py-2 text-left text-xs font-medium text-muted-foreground">
                              Net
                            </th>
                            {scorecard.holes.map((h) => (
                              <td
                                key={`net-${h.hole_number}`}
                                className="border border-border px-2 py-2 tabular-nums text-muted-foreground"
                              >
                                {h.net ?? "—"}
                              </td>
                            ))}
                            <td className="border border-border px-2 py-2 font-semibold tabular-nums">
                              {scorecard.netTotal ?? "—"}
                            </td>
                          </tr>
                        ) : null}
                        {scorecard.format === "stableford" ||
                        scorecard.format === "points" ? (
                          <tr>
                            <th className="border border-border px-2 py-2 text-left text-xs font-medium text-muted-foreground">
                              Pts
                            </th>
                            {scorecard.holes.map((h) => (
                              <td
                                key={`pts-${h.hole_number}`}
                                className="border border-border px-2 py-2 tabular-nums"
                              >
                                {h.points ?? "—"}
                              </td>
                            ))}
                            <td className="border border-border px-2 py-2 font-semibold tabular-nums">
                              {scorecard.pointsTotal ?? "—"}
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Double-click a hole score to open the correction dialog
                      with audit history. Missing scores are never treated as
                      zero.
                    </p>
                  </div>
                )}

                {reviewMessage ? (
                  <p className="mt-3 text-sm text-muted-foreground">{reviewMessage}</p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-semibold text-foreground">
                  Live Leaderboard
                </h3>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  Provisional
                </span>
              </div>
              {selectedEvent.kind !== "tournament" ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  League live standings will use the same scoring engine once
                  the Standings page ships. Current hole scores are stored in
                  the shared scorecard tables.
                </p>
              ) : leaderboard.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  No scores entered yet. Rankings appear as scorecards are
                  saved.
                </p>
              ) : (
                <ol className="mt-4 space-y-2">
                  {leaderboard.slice(0, 12).map((row) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm"
                    >
                      <div>
                        <span className="mr-2 font-semibold tabular-nums text-muted-foreground">
                          {row.tied ? `T${row.rank}` : row.rank}
                        </span>
                        <span className="font-medium text-foreground">
                          {row.name}
                        </span>
                        <span className="ml-2 text-xs text-muted-foreground">
                          Thru {row.holesCompleted}
                        </span>
                      </div>
                      <div className="text-right tabular-nums text-foreground">
                        {row.pointsTotal != null
                          ? `${row.pointsTotal} pts`
                          : row.netTotal != null
                            ? `Net ${row.netTotal}`
                            : row.grossTotal != null
                              ? `Gross ${row.grossTotal}`
                              : "—"}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Provisional live rankings — distinct from finalized results.
              </p>
            </div>

            {readiness && readiness.blockers.length > 0 ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="font-medium">Finalization checklist</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {readiness.blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-foreground">
          Scorecards Requiring Attention
        </h2>
        {issues.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-muted px-5 py-8 text-center">
            <p className="font-medium text-foreground">
              No scoring issues requiring attention
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Submitted, incomplete, returned, and conflicting scorecards will
              appear here. Unusually high or low scores are not auto-flagged.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Golfer / Team</th>
                  <th className="px-4 py-3">Issue</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((issue) => (
                  <tr
                    key={issue.id}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-4 py-3 font-medium text-foreground">
                      {issue.competitionName}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {issue.displayName}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{issue.detail}</td>
                    <td className="px-4 py-3 capitalize text-muted-foreground">
                      {issue.status.replaceAll("_", " ")}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatDate(issue.eventDate)}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={issue.href}
                        className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
                      >
                        Open / Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {scorecard && editHole != null && scorecard.id !== "new" ? (
        <ScoreCorrectionModal
          scorecard={scorecard}
          holeNumber={editHole}
          onClose={() => setEditHole(null)}
          onSaved={() => {
            setEditHole(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
