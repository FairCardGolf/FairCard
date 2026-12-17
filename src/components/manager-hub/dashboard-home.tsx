"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Flag,
  Minus,
  Trophy,
  Users,
} from "lucide-react";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import { JoinCodeBadge } from "@/components/manager-hub/leagues/join-code-badge";
import { HandicapReviewSection } from "@/components/manager-hub/handicap-review-section";
import type { DashboardBundle } from "@/lib/clubhouse/types";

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

function statusLabel(status: string) {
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
    case "scheduled":
      return "Scheduled";
    case "postponed":
      return "Postponed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

function relativeTime(iso: string) {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  if (Number.isNaN(diffMs)) return "";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function DashboardHome({
  displayName,
  courseName,
  data,
}: {
  displayName: string;
  courseName: string;
  data: DashboardBundle;
}) {
  const updatedAt = new Date().toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const summaryCards = [
    {
      label: "Active Leagues",
      value: data.summary.activeLeagues,
      icon: Flag,
    },
    {
      label: "Clubhouse Golfers",
      value: data.summary.clubhouseGolfers,
      icon: Users,
    },
    {
      label: "Active Tournaments",
      value: data.summary.activeTournaments,
      icon: Trophy,
    },
    {
      label: "Total Rounds Played",
      value: data.summary.totalRoundsPlayed,
      icon: Calendar,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Dashboard
          </h1>
          <p className="mt-1 text-base text-muted-foreground">
            Welcome back, {displayName}. Here&apos;s what&apos;s happening at{" "}
            {courseName}.
          </p>
        </div>
        <p className="text-sm text-muted-foreground">Last updated {updatedAt}</p>
      </div>

      {/* Row 1 — summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-border bg-card p-5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-muted-foreground">{card.label}</p>
                <Icon className="h-4 w-4 text-fairway" />
              </div>
              <p className="mt-3 text-3xl font-bold tracking-tight text-foreground">
                {card.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Row 2 — Active Leagues + Active Tournaments */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-foreground">Active Leagues</h2>
            <Link
              href="/dashboard/leagues"
              className="text-sm font-semibold text-fairway hover:underline"
            >
              View All Leagues
            </Link>
          </div>
          {data.leagues.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted px-4 py-8 text-center">
              <p className="text-sm text-muted-foreground">
                No active or upcoming leagues for this clubhouse yet.
              </p>
              <Link
                href="/dashboard/leagues/new"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-fairway px-4 py-2.5 text-sm font-semibold text-white hover:bg-fairway-dark"
              >
                Create League
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <ul className="space-y-3">
              {data.leagues.map((league) => (
                <li
                  key={league.id}
                  className="rounded-xl border border-border p-4 transition hover:border-fairway/40 hover:bg-fairway-soft/40"
                >
                  <Link
                    href={`/dashboard/leagues/${league.id}`}
                    className="block"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-foreground">
                        {league.name}
                      </p>
                      <StatusBadge status={statusLabel(league.status)} />
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-muted-foreground sm:grid-cols-3">
                      <div>
                        <dt className="text-xs text-muted-foreground">Week</dt>
                        <dd className="font-medium">
                          {league.currentWeek} / {league.totalWeeks}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Next date</dt>
                        <dd className="font-medium">
                          {formatDate(league.nextEventDate)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">First tee</dt>
                        <dd className="font-medium">
                          {league.firstTeeTime || "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Holes</dt>
                        <dd className="font-medium">{league.holes}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Golfers</dt>
                        <dd className="font-medium">
                          {league.registeredGolfers}
                        </dd>
                      </div>
                    </dl>
                  </Link>
                  {league.joinCode ? (
                    <div className="mt-3">
                      <JoinCodeBadge code={league.joinCode} size="sm" />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-foreground">
              Active Tournaments
            </h2>
            <Link
              href="/dashboard/tournaments"
              className="text-sm font-semibold text-fairway hover:underline"
            >
              View All Tournaments
            </Link>
          </div>
          {data.tournaments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted px-4 py-8 text-center">
              <Trophy className="mx-auto h-8 w-8 text-muted-foreground/40" />
              <p className="mt-3 text-sm font-medium text-muted-foreground">
                No active tournaments
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Create a standalone event from the Tournaments page.
              </p>
              <Link
                href="/dashboard/tournaments/new"
                className="mt-4 inline-flex h-10 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
              >
                Create Tournament
              </Link>
            </div>
          ) : (
            <ul className="space-y-3">
              {data.tournaments.map((tournament) => (
                <li
                  key={tournament.id}
                  className="rounded-xl border border-border px-4 py-3"
                >
                  <Link
                    href={`/dashboard/tournaments/${tournament.id}`}
                    className="block"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-foreground">
                        {tournament.name}
                      </p>
                      <StatusBadge status={statusLabel(tournament.status)} />
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-2 text-sm text-muted-foreground sm:grid-cols-4">
                      <div>
                        <dt className="text-xs text-muted-foreground">Starts</dt>
                        <dd className="font-medium">
                          {formatDate(tournament.startDate)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Format</dt>
                        <dd className="font-medium">{tournament.formatLabel}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Rounds</dt>
                        <dd className="font-medium">
                          {tournament.roundsCount}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Golfers</dt>
                        <dd className="font-medium">
                          {tournament.registeredGolfers}
                        </dd>
                      </div>
                    </dl>
                  </Link>
                  {tournament.joinCode ? (
                    <div className="mt-3">
                      <JoinCodeBadge code={tournament.joinCode} size="sm" />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Row 3 — Handicap review */}
      <HandicapReviewSection pendingReviews={data.pendingReviews} />

      {/* Row 4 — Standings + Upcoming Events */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-bold text-foreground">
              Live Standings Preview
            </h2>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="standings-league">
                League
              </label>
              <select
                id="standings-league"
                className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm text-muted-foreground"
                defaultValue={data.standings.leagues[0]?.id ?? ""}
                disabled={data.standings.leagues.length === 0}
              >
                {data.standings.leagues.length === 0 ? (
                  <option value="">No leagues</option>
                ) : (
                  data.standings.leagues.map((league) => (
                    <option key={league.id} value={league.id}>
                      {league.name}
                    </option>
                  ))
                )}
              </select>
              <Link
                href="/dashboard/standings"
                className="text-sm font-semibold text-fairway hover:underline"
              >
                View Full Standings
              </Link>
            </div>
          </div>
          {!data.standings.available || data.standings.rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
              Standings will appear here once scoring data is available for this
              clubhouse.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 font-semibold">Rank</th>
                    <th className="px-2 py-2 font-semibold">Player</th>
                    <th className="px-2 py-2 font-semibold">Events</th>
                    <th className="px-2 py-2 font-semibold">Points</th>
                    <th className="px-2 py-2 font-semibold">Move</th>
                  </tr>
                </thead>
                <tbody>
                  {data.standings.rows.map((row) => (
                    <tr
                      key={row.rank}
                      className="border-b border-border last:border-0"
                    >
                      <td className="px-2 py-3 font-semibold text-foreground">
                        {row.rank}
                      </td>
                      <td className="px-2 py-3 text-foreground">{row.name}</td>
                      <td className="px-2 py-3 text-muted-foreground">{row.events}</td>
                      <td className="px-2 py-3 font-semibold text-fairway-dark">
                        {row.points}
                      </td>
                      <td className="px-2 py-3">
                        <Minus className="h-4 w-4 text-muted-foreground" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-foreground">Upcoming Events</h2>
            <Link
              href="/dashboard/leagues"
              className="inline-flex items-center gap-1 text-sm font-semibold text-fairway hover:underline"
            >
              <Calendar className="h-4 w-4" />
              View Calendar
            </Link>
          </div>
          {data.upcomingEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
              No upcoming league nights or tournaments scheduled.
            </div>
          ) : (
            <ul className="space-y-3">
              {data.upcomingEvents.map((event) => (
                <li key={event.id}>
                  <Link
                    href={event.href}
                    className="block rounded-xl border border-border p-4 transition hover:border-fairway/40 hover:bg-fairway-soft/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {formatDate(event.date)}
                      </p>
                      <StatusBadge status={event.eventType} />
                    </div>
                    <p className="mt-1 font-semibold text-foreground">
                      {event.name}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Tee {event.startTeeTime} · {event.registeredGolfers}{" "}
                      golfers · {statusLabel(event.status)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Row 5 — Needs Attention + Recent Activity */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section
          id="needs-attention"
          className="rounded-2xl border border-border bg-card p-5 shadow-sm"
        >
          <h2 className="mb-4 text-lg font-bold text-foreground">
            Needs Attention
          </h2>
          {data.needsAttention.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
              Nothing needs attention right now.
            </div>
          ) : (
            <ul className="space-y-3">
              {data.needsAttention.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50/60 p-4 transition hover:border-amber-200 dark:border-amber-800/40 dark:bg-amber-950/30 dark:hover:border-amber-700"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-semibold text-foreground">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {item.detail}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-foreground">
            Recent Activity
          </h2>
          {data.recentActivity.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
              Clubhouse activity will show here as leagues, golfers, and
              handicaps are updated.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {data.recentActivity.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="flex items-start justify-between gap-3 py-3 transition hover:bg-muted"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {item.title}
                      </p>
                      {item.summary ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {item.summary}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {relativeTime(item.createdAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
