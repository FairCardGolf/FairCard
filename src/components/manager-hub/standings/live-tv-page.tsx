"use client";

import { useEffect, useState, useTransition } from "react";
import {
  listLiveTvCompetitions,
  openLiveTvDisplayAction,
  type LiveTvCompetitionItem,
  type LiveTvFilter,
} from "@/app/dashboard/live-tv/actions";

const FILTER_OPTIONS: Array<{ value: LiveTvFilter; label: string }> = [
  { value: "current_leagues", label: "Current Leagues" },
  { value: "past_leagues", label: "Past Leagues" },
  { value: "current_tournaments", label: "Current Tournaments" },
  { value: "past_tournaments", label: "Past Tournaments" },
];

function emptyCopy(filter: LiveTvFilter, hasQuery: boolean) {
  if (hasQuery) return "No competitions match your search.";
  switch (filter) {
    case "current_leagues":
      return "No current leagues for this clubhouse.";
    case "past_leagues":
      return "No past leagues for this clubhouse.";
    case "current_tournaments":
      return "No current tournaments for this clubhouse.";
    case "past_tournaments":
      return "No past tournaments for this clubhouse.";
  }
}

function LiveIndicator({ className = "" }: { className?: string }) {
  return (
    <span
      className={`live-tv-indicator inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 ${className}`}
      aria-hidden
    />
  );
}

export function LiveTvPageClient({
  initialItems,
  initialFilter,
}: {
  initialItems: LiveTvCompetitionItem[];
  initialFilter: LiveTvFilter;
}) {
  const [filter, setFilter] = useState<LiveTvFilter>(initialFilter);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState(initialItems);
  const [pending, startTransition] = useTransition();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      startTransition(async () => {
        const next = await listLiveTvCompetitions(filter, query);
        setItems(next);
      });
    }, query ? 180 : 0);
    return () => window.clearTimeout(handle);
  }, [filter, query]);

  async function openCompetition(item: LiveTvCompetitionItem) {
    setError(null);
    setOpeningId(item.id);
    try {
      const result = await openLiveTvDisplayAction({
        kind: item.kind,
        id: item.id,
        filter,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      window.open(result.path, "_blank", "noopener,noreferrer");
    } catch {
      setError("Could not open the television display.");
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-2">
        <h1 className="flex items-center gap-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <LiveIndicator />
          Live TV Standings
        </h1>
        <p className="text-sm text-muted-foreground">
          Choose a competition to open the full-screen clubhouse television
          leaderboard in a new tab.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-muted-foreground">
          Competition
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as LiveTvFilter)}
            className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground outline-none focus:border-fairway"
          >
            {FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium text-muted-foreground">
          Search
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name"
            className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground outline-none focus:border-fairway"
          />
        </label>
      </div>

      {error ? (
        <p
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {pending && items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted-foreground">
            Loading competitions…
          </p>
        ) : items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted-foreground">
            {emptyCopy(filter, Boolean(query.trim()))}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => (
              <li key={`${item.kind}-${item.id}`}>
                <button
                  type="button"
                  onClick={() => openCompetition(item)}
                  disabled={openingId === item.id}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-muted disabled:opacity-60"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">
                      {item.name}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{item.meta}</p>
                  </div>
                  <span className="shrink-0 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                    {openingId === item.id ? "Opening…" : item.statusLabel}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
