import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  ClipboardList,
  Flag,
  Minus,
  Trophy,
  Users,
  FileBarChart,
  Shuffle,
} from "lucide-react";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import {
  DEMO_EVENTS,
  DEMO_LEAGUES,
  DEMO_PLAYERS,
  DEMO_STANDINGS,
  DEMO_TOURNAMENTS,
  initialsFromName,
} from "@/lib/manager-demo-data";

export function DashboardHome({
  displayName,
  courseName,
}: {
  displayName: string;
  courseName: string;
}) {
  const updatedAt = new Date().toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const previewPlayers = DEMO_PLAYERS.filter((p) => p.status === "Active").slice(
    0,
    5
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Dashboard
          </h1>
          <p className="mt-1 text-base text-slate-600">
            Welcome back, {displayName}. Here&apos;s what&apos;s happening at{" "}
            {courseName}.
          </p>
        </div>
        <p className="text-sm text-slate-500">Last updated {updatedAt}</p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Sample demonstration data is shown below until live league, tournament,
        and clubhouse player records are connected for this course.
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* Active Leagues */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">Active Leagues</h2>
            <Link
              href="/dashboard/leagues"
              className="text-sm font-semibold text-fairway hover:underline"
            >
              View All Leagues
            </Link>
          </div>
          <ul className="space-y-3">
            {DEMO_LEAGUES.map((league) => (
              <li key={league.id}>
                <Link
                  href={`/dashboard/leagues/${league.id}`}
                  className="block rounded-xl border border-slate-200 p-4 transition hover:border-fairway/40 hover:bg-fairway-soft/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{league.name}</p>
                      <p className="mt-0.5 text-sm text-slate-500">
                        {league.description}
                      </p>
                    </div>
                    <StatusBadge status={league.status} />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-600 sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-slate-400">Week</dt>
                      <dd className="font-medium">
                        {league.week} / {league.totalRounds}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Start</dt>
                      <dd className="font-medium">{league.startTime}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Holes</dt>
                      <dd className="font-medium">{league.holes}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Rounds</dt>
                      <dd className="font-medium">{league.totalRounds}</dd>
                    </div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Active Tournaments */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">
              Active Tournaments
            </h2>
            <Link
              href="/dashboard/tournaments"
              className="text-sm font-semibold text-fairway hover:underline"
            >
              View All Tournaments
            </Link>
          </div>
          <ul className="space-y-3">
            {DEMO_TOURNAMENTS.map((event) => (
              <li key={event.id}>
                <Link
                  href={`/dashboard/tournaments/${event.id}`}
                  className="block rounded-xl border border-slate-200 p-4 transition hover:border-fairway/40 hover:bg-fairway-soft/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{event.name}</p>
                      <p className="mt-0.5 text-sm text-slate-500">
                        {event.format}
                      </p>
                    </div>
                    <StatusBadge status={event.status} />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-600">
                    <div>
                      <dt className="text-xs text-slate-400">Golfers</dt>
                      <dd className="font-medium">{event.golfers}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-400">Round</dt>
                      <dd className="font-medium">{event.round}</dd>
                    </div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Live Standings Preview */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              Live Standings Preview
            </h2>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="standings-league">
                League
              </label>
              <select
                id="standings-league"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700"
                defaultValue="Tuesday Night League"
              >
                <option>Tuesday Night League</option>
                <option>Twilight Scramble</option>
              </select>
              <Link
                href="/dashboard/standings"
                className="text-sm font-semibold text-fairway hover:underline"
              >
                View Full Standings
              </Link>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-2 font-semibold">Rank</th>
                  <th className="px-2 py-2 font-semibold">Player</th>
                  <th className="px-2 py-2 font-semibold">Events</th>
                  <th className="px-2 py-2 font-semibold">Points</th>
                  <th className="px-2 py-2 font-semibold">Move</th>
                </tr>
              </thead>
              <tbody>
                {DEMO_STANDINGS.map((row) => (
                  <tr key={row.rank} className="border-b border-slate-100 last:border-0">
                    <td className="px-2 py-3 font-semibold text-slate-900">
                      {row.rank}
                    </td>
                    <td className="px-2 py-3 text-slate-800">{row.name}</td>
                    <td className="px-2 py-3 text-slate-600">{row.events}</td>
                    <td className="px-2 py-3 font-semibold text-fairway-dark">
                      {row.points}
                    </td>
                    <td className="px-2 py-3">
                      {row.movement === "up" ? (
                        <ArrowUpRight className="h-4 w-4 text-emerald-600" />
                      ) : row.movement === "down" ? (
                        <ArrowDownRight className="h-4 w-4 text-rose-500" />
                      ) : (
                        <Minus className="h-4 w-4 text-slate-400" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Upcoming Events */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">Upcoming Events</h2>
            <Link
              href="/dashboard/leagues"
              className="inline-flex items-center gap-1 text-sm font-semibold text-fairway hover:underline"
            >
              <Calendar className="h-4 w-4" />
              View Calendar
            </Link>
          </div>
          <ul className="space-y-3">
            {DEMO_EVENTS.map((event) => (
              <li
                key={event.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {event.date}
                  </p>
                  <StatusBadge status={event.type} />
                </div>
                <p className="mt-1 font-semibold text-slate-900">{event.name}</p>
                <p className="mt-1 text-sm text-slate-600">
                  {event.time} · {event.holes} holes · {event.course}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Clubhouse Players */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Clubhouse Players
              </h2>
              <p className="text-sm text-slate-500">
                {DEMO_PLAYERS.length} golfers joined this course through FairCard
              </p>
            </div>
            <Link
              href="/dashboard/players"
              className="text-sm font-semibold text-fairway hover:underline"
            >
              View All Players
            </Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {previewPlayers.map((player) => {
              const fullName = `${player.firstName} ${player.lastName}`;
              return (
                <li
                  key={player.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fairway-soft text-sm font-bold text-fairway-dark">
                      {initialsFromName(fullName)}
                    </span>
                    <div>
                      <p className="font-semibold text-slate-900">{fullName}</p>
                      <p className="text-xs text-slate-500">
                        Code {player.playerCode}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm font-medium text-slate-700">
                    HCP {player.handicap.toFixed(1)}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Quick Actions */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-slate-900">Quick Actions</h2>
          <div className="grid grid-cols-2 gap-3">
            {[
              {
                href: "/dashboard/leagues",
                label: "Create League",
                icon: Flag,
              },
              {
                href: "/dashboard/tournaments",
                label: "Create Tournament",
                icon: Trophy,
              },
              {
                href: "/dashboard/players",
                label: "Manage Players",
                icon: Users,
              },
              {
                href: "/dashboard/scoring",
                label: "Create Pairings",
                icon: Shuffle,
              },
              {
                href: "/dashboard/scoring",
                label: "Enter Scores",
                icon: ClipboardList,
              },
              {
                href: "/dashboard/results",
                label: "View Reports",
                icon: FileBarChart,
              },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.label}
                  href={action.href}
                  className="group flex min-h-24 flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 transition hover:border-fairway/40 hover:bg-fairway-soft/50"
                >
                  <Icon className="h-5 w-5 text-fairway" />
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900">
                    {action.label}
                    <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:text-fairway" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
