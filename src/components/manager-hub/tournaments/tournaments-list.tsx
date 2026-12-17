"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, Trophy } from "lucide-react";
import { JoinCodeBadge } from "@/components/manager-hub/leagues/join-code-badge";
import { TournamentOptionsMenu } from "@/components/manager-hub/tournaments/tournament-options-menu";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import {
  FORMAT_LABELS,
  STATUS_LABELS,
  TOURNAMENT_FORMATS,
  type Tournament,
  type TournamentFormat,
  type TournamentStats,
  type TournamentStatus,
} from "@/lib/tournaments/types";

const STATUS_FILTERS: Array<TournamentStatus | "all"> = [
  "all",
  "active",
  "upcoming",
  "completed",
  "draft",
];

function formatDateRange(start: string, end: string | null) {
  const s = new Date(`${start}T12:00:00`);
  const startLabel = Number.isNaN(s.getTime())
    ? start
    : s.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
  if (!end || end === start) return startLabel;
  const e = new Date(`${end}T12:00:00`);
  const endLabel = Number.isNaN(e.getTime())
    ? end
    : e.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
  return `${startLabel} – ${endLabel}`;
}

export function TournamentsList({
  tournaments,
  stats,
  courseName,
  databaseConfigured,
}: {
  tournaments: Tournament[];
  stats: TournamentStats;
  courseName: string;
  databaseConfigured: boolean;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<TournamentStatus | "all">("all");
  const [year, setYear] = useState<number | "all">("all");
  const [format, setFormat] = useState<TournamentFormat | "all">("all");

  const years = useMemo(() => {
    const set = new Set(
      tournaments.map((t) => Number(t.start_date.slice(0, 4))).filter(Boolean)
    );
    return Array.from(set).sort((a, b) => b - a);
  }, [tournaments]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (status !== "all" && t.status !== status) return false;
      if (year !== "all" && !t.start_date.startsWith(String(year))) return false;
      if (format !== "all" && t.tournament_format !== format) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.join_code.toLowerCase().includes(q)
      );
    });
  }, [tournaments, query, status, year, format]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Tournaments
          </h1>
          <p className="mt-1 text-base text-muted-foreground">
            Manage standalone events for {courseName}.
          </p>
        </div>
        <Link
          href="/dashboard/tournaments/new"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
        >
          <Plus className="h-4 w-4" />
          Create Tournament
        </Link>
      </div>

      {!databaseConfigured ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          Tournament storage needs your FairCard Supabase project. Run the
          tournaments SQL migration after setting server-side Supabase secrets.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total tournaments", value: stats.total },
          { label: "Active tournaments", value: stats.active },
          { label: "Upcoming tournaments", value: stats.upcoming },
          { label: "Completed tournaments", value: stats.completed },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-border bg-card p-4 shadow-sm"
          >
            <p className="text-sm text-muted-foreground">{card.label}</p>
            <p className="mt-1 text-3xl font-bold text-foreground">{card.value}</p>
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
            placeholder="Search tournaments by name or join code"
            className="h-11 w-full rounded-xl border border-border bg-card pl-10 pr-3 text-sm text-foreground outline-none ring-fairway/30 focus:ring-2"
          />
        </div>
        <label className="text-sm text-muted-foreground">
          Year
          <select
            value={year === "all" ? "all" : String(year)}
            onChange={(e) =>
              setYear(e.target.value === "all" ? "all" : Number(e.target.value))
            }
            className="ml-2 h-11 rounded-xl border border-border bg-card px-3 text-sm"
          >
            <option value="all">All years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-muted-foreground">
          Format
          <select
            value={format}
            onChange={(e) =>
              setFormat(e.target.value as TournamentFormat | "all")
            }
            className="ml-2 h-11 rounded-xl border border-border bg-card px-3 text-sm"
          >
            <option value="all">All formats</option>
            {TOURNAMENT_FORMATS.map((f) => (
              <option key={f} value={f}>
                {FORMAT_LABELS[f]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-inset ${
              status === s
                ? "bg-fairway text-white ring-fairway"
                : "bg-card text-muted-foreground ring-border hover:bg-muted"
            }`}
          >
            {s === "all" ? "All" : STATUS_LABELS[s]}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-12 text-center">
          <Trophy className="mx-auto h-8 w-8 text-muted-foreground/40" />
          <p className="mt-3 text-sm font-medium text-muted-foreground">
            {tournaments.length === 0
              ? "No tournaments yet for this clubhouse."
              : "No tournaments match your filters."}
          </p>
          {tournaments.length === 0 ? (
            <Link
              href="/dashboard/tournaments/new"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-fairway px-4 py-2.5 text-sm font-semibold text-white hover:brightness-105"
            >
              <Plus className="h-4 w-4" />
              Create Tournament
            </Link>
          ) : null}
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((tournament) => (
            <li
              key={tournament.id}
              className="rounded-2xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-foreground">
                      {tournament.name}
                    </h2>
                    <StatusBadge status={STATUS_LABELS[tournament.status]} />
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {formatDateRange(tournament.start_date, tournament.end_date)}{" "}
                    · {FORMAT_LABELS[tournament.tournament_format]}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-muted-foreground sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-muted-foreground">Golfers</dt>
                      <dd className="font-medium">
                        {tournament.registered_golfers}
                        {tournament.max_golfers
                          ? ` / ${tournament.max_golfers}`
                          : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Rounds</dt>
                      <dd className="font-medium">{tournament.rounds_count}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Holes / round</dt>
                      <dd className="font-medium">{tournament.holes}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Start</dt>
                      <dd className="font-medium">
                        {tournament.first_tee_time}
                      </dd>
                    </div>
                  </dl>
                  {tournament.join_code ? (
                    <div className="mt-3">
                      <JoinCodeBadge code={tournament.join_code} size="sm" />
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/dashboard/tournaments/${tournament.id}`}
                    className="inline-flex h-10 items-center rounded-xl bg-fairway px-3 text-sm font-semibold text-white hover:brightness-105"
                  >
                    Manage Tournament
                  </Link>
                  <Link
                    href={`/dashboard/tournaments/${tournament.id}?tab=pairings`}
                    className="inline-flex h-10 items-center rounded-xl border border-border px-3 text-sm font-semibold text-muted-foreground hover:bg-muted"
                  >
                    Pairings
                  </Link>
                  <Link
                    href={`/dashboard/tournaments/${tournament.id}?tab=leaderboard`}
                    className="inline-flex h-10 items-center rounded-xl border border-border px-3 text-sm font-semibold text-muted-foreground hover:bg-muted"
                  >
                    Leaderboard
                  </Link>
                  <TournamentOptionsMenu
                    tournamentId={tournament.id}
                    name={tournament.name}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
