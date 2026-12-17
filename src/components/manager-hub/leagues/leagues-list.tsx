"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, Users } from "lucide-react";
import { JoinCodeBadge } from "@/components/manager-hub/leagues/join-code-badge";
import { LeagueOptionsMenu } from "@/components/manager-hub/leagues/league-options-menu";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import {
  currentWeekFromEvents,
  formatDisplayTime,
} from "@/lib/leagues/schedule";
import type { League, LeagueStats, LeagueStatus } from "@/lib/leagues/types";
import { STATUS_LABELS, WEEKDAY_LABELS } from "@/lib/leagues/types";

const STATUS_FILTERS: Array<LeagueStatus | "all"> = [
  "all",
  "active",
  "upcoming",
  "completed",
  "draft",
];

export function LeaguesList({
  leagues,
  stats,
  courseName,
  databaseConfigured,
}: {
  leagues: League[];
  stats: LeagueStats;
  courseName: string;
  databaseConfigured: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<LeagueStatus | "all">("all");
  const [season, setSeason] = useState<number | "all">("all");

  const seasons = useMemo(() => {
    const years = Array.from(new Set(leagues.map((l) => l.season_year))).sort(
      (a, b) => b - a
    );
    return years;
  }, [leagues]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leagues.filter((league) => {
      if (status !== "all" && league.status !== status) return false;
      if (season !== "all" && league.season_year !== season) return false;
      if (!q) return true;
      return (
        league.name.toLowerCase().includes(q) ||
        league.description.toLowerCase().includes(q)
      );
    });
  }, [leagues, query, status, season]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Leagues
          </h1>
          <p className="mt-1 text-base text-muted-foreground">
            Manage weekly leagues for {courseName}.
          </p>
        </div>
        <Link
          href="/dashboard/leagues/new"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
        >
          <Plus className="h-4 w-4" />
          Create League
        </Link>
      </div>

      {!databaseConfigured ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          League storage needs your FairCard Supabase project configured with
          server-side database credentials, then the leagues SQL migration.
          Secrets stay server-side only.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total leagues", value: stats.total },
          { label: "Active leagues", value: stats.active },
          { label: "Upcoming leagues", value: stats.upcoming },
          {
            label: "Unique league players",
            value: stats.uniquePlayers,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-border bg-card p-4 shadow-sm"
          >
            <p className="text-sm text-muted-foreground">{card.label}</p>
            <p className="mt-1 text-3xl font-bold text-foreground">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search leagues by name"
            className="h-11 w-full rounded-xl border border-border bg-card pl-10 pr-3 text-sm text-foreground outline-none ring-fairway/30 focus:ring-2"
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="whitespace-nowrap">Season</span>
          <select
            value={season === "all" ? "all" : String(season)}
            onChange={(e) =>
              setSeason(
                e.target.value === "all" ? "all" : Number(e.target.value)
              )
            }
            className="h-11 rounded-xl border border-border bg-card px-3 text-sm text-foreground"
          >
            <option value="all">All years</option>
            {seasons.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((key) => {
          const label = key === "all" ? "All" : STATUS_LABELS[key];
          const active = status === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatus(key)}
              className={
                active
                  ? "rounded-full bg-fairway-soft px-3.5 py-1.5 text-sm font-semibold text-fairway-dark ring-1 ring-fairway/30"
                  : "rounded-full bg-card px-3.5 py-1.5 text-sm font-medium text-muted-foreground ring-1 ring-border hover:bg-muted"
              }
            >
              {label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <p className="text-lg font-semibold text-foreground">No leagues yet</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Create your first league to generate a weekly schedule for{" "}
            {courseName}.
          </p>
          <Link
            href="/dashboard/leagues/new"
            className="mt-5 inline-flex h-10 items-center rounded-full bg-fairway px-4 text-sm font-semibold text-white"
          >
            Create League
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {filtered.map((league) => {
            const events = league.events ?? [];
            const currentWeek = currentWeekFromEvents(events);
            const progress =
              league.scheduled_weeks > 0
                ? Math.min(
                    100,
                    Math.round((currentWeek / league.scheduled_weeks) * 100)
                  )
                : 0;
            return (
              <li
                key={league.id}
                className="rounded-2xl border border-border bg-card p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-lg font-bold text-foreground">
                        {league.name}
                      </h2>
                      <StatusBadge status={STATUS_LABELS[league.status]} />
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {WEEKDAY_LABELS[league.recurring_day]}s ·{" "}
                      {formatDisplayTime(league.default_start_time)} ·{" "}
                      {league.holes} holes · {league.season_year}
                    </p>
                  </div>
                  <LeagueOptionsMenu
                    leagueId={league.id}
                    leagueName={league.name}
                    archived={league.status === "archived"}
                  />
                </div>

                {league.description ? (
                  <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">
                    {league.description}
                  </p>
                ) : null}

                {league.join_code ? (
                  <div className="mt-3">
                    <JoinCodeBadge code={league.join_code} size="sm" />
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap gap-4 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    {league.registered_players} registered
                  </span>
                  <span>
                    Week {currentWeek || 0} of {league.scheduled_weeks}
                  </span>
                </div>

                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                    <span>Season progress</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-fairway"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <Link
                    href={`/dashboard/leagues/${league.id}`}
                    className="inline-flex h-10 items-center rounded-xl bg-fairway px-3.5 text-sm font-semibold text-white hover:brightness-105"
                  >
                    Manage League
                  </Link>
                  <Link
                    href={`/dashboard/leagues/${league.id}?tab=pairings`}
                    className="inline-flex h-10 items-center rounded-xl border border-border bg-card px-3.5 text-sm font-semibold text-muted-foreground hover:bg-muted"
                  >
                    Pairings
                  </Link>
                  <Link
                    href={`/dashboard/leagues/${league.id}?tab=standings`}
                    className="inline-flex h-10 items-center rounded-xl border border-border bg-card px-3.5 text-sm font-semibold text-muted-foreground hover:bg-muted"
                  >
                    Standings
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
