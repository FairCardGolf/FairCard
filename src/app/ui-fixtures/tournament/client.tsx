"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";

const TABS = [
  "Overview",
  "Players",
  "Rounds",
  "Pairings",
  "Scoring",
  "Leaderboard",
  "Results",
  "Settings",
] as const;

export function TournamentFixtureClient() {
  const params = useSearchParams();
  const tab = params.get("tab") === "rounds" ? "Rounds" : "Overview";
  const editingRound = params.get("edit") === "1";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <p className="text-sm font-medium text-fairway">
          Tournaments <span className="text-muted-foreground">/</span> Manage
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
          Two-Day Classic
        </h1>
        <p className="mt-2 text-muted-foreground">
          Fixture preview — Course tab removed; round tees load from Settings →
          Course.
        </p>
      </div>

      <div className="overflow-x-auto border-b border-border">
        <nav className="flex min-w-max gap-1" aria-label="Tournament sections">
          {TABS.map((item) => {
            const active = tab === item;
            return (
              <span
                key={item}
                className={
                  active
                    ? "border-b-2 border-fairway px-4 py-3 text-sm font-semibold text-fairway-dark"
                    : "border-b-2 border-transparent px-4 py-3 text-sm font-medium text-muted-foreground"
                }
              >
                {item}
              </span>
            );
          })}
        </nav>
      </div>

      {tab === "Overview" ? (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-bold text-foreground">
            Tournament snapshot
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Course configuration is managed under{" "}
            <Link
              href="/dashboard/settings?tab=course"
              className="font-medium text-fairway underline-offset-2 hover:underline"
            >
              Settings → Course
            </Link>{" "}
            and per-round tee selection on the Rounds tab. The standalone Course
            tab is removed.
          </p>
        </section>
      ) : (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              Round schedule
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Configure each round&apos;s date, start time, holes, side, and
              tee. Ratings load automatically from Settings → Course.
            </p>
          </div>

          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">Round 1</h3>
                <p className="text-xs text-muted-foreground">
                  Status: scheduled
                </p>
              </div>
              {!editingRound ? (
                <span className="inline-flex h-9 items-center rounded-xl border border-border px-3 text-xs font-semibold">
                  Configure
                </span>
              ) : null}
            </div>

            {editingRound ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block text-xs font-semibold text-muted-foreground">
                  Round date
                  <input
                    type="date"
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm"
                    defaultValue="2026-07-11"
                    readOnly
                  />
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Starting time
                  <input
                    type="time"
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm"
                    defaultValue="08:00"
                    readOnly
                  />
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Course side
                  <select
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm"
                    defaultValue="full_course"
                    disabled
                  >
                    <option value="full_course">Full 18 holes</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Tee box
                  <select
                    className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm"
                    defaultValue="White"
                    disabled
                  >
                    <option>White</option>
                    <option>Blue</option>
                  </select>
                </label>
                <div className="rounded-xl border border-dashed border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:col-span-2 lg:col-span-2">
                  <p className="font-semibold text-foreground">
                    From Settings → Course
                  </p>
                  <p className="mt-1">CR 71.2 · Slope 128 · Par 72</p>
                  <p className="mt-1">Holes: 18 · Full 18 holes</p>
                </div>
              </div>
            ) : (
              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <p>
                  <span className="text-muted-foreground">Date · </span>
                  Sat, Jul 11
                </p>
                <p>
                  <span className="text-muted-foreground">Tee · </span>
                  White
                </p>
                <p>
                  <span className="text-muted-foreground">CR · </span>
                  71.2
                </p>
                <p>
                  <span className="text-muted-foreground">Slope · </span>
                  128
                </p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-background p-4">
            <h3 className="text-sm font-bold text-foreground">Round 2</h3>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <p>
                <span className="text-muted-foreground">Date · </span>
                Sun, Jul 12
              </p>
              <p>
                <span className="text-muted-foreground">Tee · </span>
                Blue
              </p>
              <p>
                <span className="text-muted-foreground">CR · </span>
                72.4
              </p>
              <p>
                <span className="text-muted-foreground">Slope · </span>
                135
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
