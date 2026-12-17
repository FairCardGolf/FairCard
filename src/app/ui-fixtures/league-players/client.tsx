"use client";

import { useSearchParams } from "next/navigation";
import { Search, UserPlus, Users } from "lucide-react";
import { formatHandicap } from "@/lib/handicaps/format";

const PLAYERS = [
  {
    name: "Alex Morgan",
    code: "FCGT00482",
    hcp: 12.4,
    eligibility: "Eligible clubhouse member",
  },
  {
    name: "Jordan Lee",
    code: "FCGT58321",
    hcp: 8.1,
    eligibility: "Eligible clubhouse member",
  },
  {
    name: "Casey Nguyen",
    code: "FCGT11029",
    hcp: 15.2,
    eligibility: "Pending",
  },
];

const CANDIDATES = [
  {
    name: "Alex Morgan",
    code: "FCGT00482",
    hcp: "12.4",
    label: "Already enrolled",
    selectable: false,
  },
  {
    name: "Jordan Lee",
    code: "FCGT58321",
    hcp: "8.1",
    label: "Already enrolled",
    selectable: false,
  },
  {
    name: "Pat Rivera",
    code: "FCGT22018",
    hcp: "6.3",
    label: "Eligible clubhouse member",
    selectable: true,
    checked: true,
  },
  {
    name: "Riley Chen",
    code: "FCGT33140",
    hcp: "18.0",
    label: "Eligible clubhouse member",
    selectable: true,
    checked: true,
  },
  {
    name: "Sam Patel",
    code: "FCGT44257",
    hcp: "—",
    label: "Pending handicap approval",
    selectable: false,
  },
];

export function LeaguePlayersFixtureClient() {
  const params = useSearchParams();
  const view = params.get("view") ?? "table";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Tuesday Men’s League
        </h1>
        <p className="mt-1 text-muted-foreground">Players · fixture layout</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
        >
          <UserPlus className="h-4 w-4" />
          Add Players
        </button>
        <button
          type="button"
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground"
        >
          <Users className="h-4 w-4" />
          Add Guest
        </button>
      </div>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Registered league golfers ({PLAYERS.length})
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Permanent league members only. Temporary guest substitutes are managed
          per week and do not count toward this total.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Player</th>
                <th className="px-2 py-2">Player ID</th>
                <th className="px-2 py-2">Current HCP</th>
                <th className="px-2 py-2">Eligibility</th>
                <th className="px-2 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {PLAYERS.map((p) => (
                <tr key={p.code} className="border-b border-border last:border-0">
                  <td className="px-2 py-3 font-medium text-foreground">
                    {p.name}
                  </td>
                  <td className="px-2 py-3 font-mono text-xs">{p.code}</td>
                  <td className="px-2 py-3">{formatHandicap(p.hcp)}</td>
                  <td className="px-2 py-3 text-muted-foreground">
                    {p.eligibility}
                  </td>
                  <td className="px-2 py-3">
                    <button
                      type="button"
                      className="text-sm font-semibold text-rose-700 dark:text-rose-400"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {view === "add" || view === "add-multi" ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-card p-5 shadow-xl">
            <h3 className="text-lg font-bold text-foreground">Add Players</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Clubhouse golfers for Tuesday Men’s League.
            </p>
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                readOnly
                defaultValue=""
                placeholder="Search name, Player ID, or email"
                className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-3 text-sm"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-lg border border-border px-3 py-1.5 font-semibold">
                Select All
              </span>
              <span className="rounded-lg border border-border px-3 py-1.5 font-semibold">
                Deselect All
              </span>
              <span className="text-muted-foreground">
                {view === "add-multi" ? "2 selected" : "0 selected"}
              </span>
            </div>
            <ul className="mt-3 divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {CANDIDATES.map((c) => (
                <li
                  key={c.code}
                  className={`flex items-start gap-3 px-3 py-3 text-sm ${
                    c.selectable ? "" : "bg-muted/40"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-fairway"
                    checked={view === "add-multi" ? Boolean(c.checked) : false}
                    disabled={!c.selectable}
                    readOnly
                  />
                  <div>
                    <p className="font-semibold text-foreground">{c.name}</p>
                    <p className="text-muted-foreground">
                      {c.code} · HCP {c.hcp}
                    </p>
                    <p
                      className={`mt-0.5 text-xs ${
                        c.selectable
                          ? "text-muted-foreground"
                          : "font-medium text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {c.label}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white"
              >
                Add Selected Players
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {view === "guest" || view === "guest-assign" ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-card p-5 shadow-xl">
            <h3 className="text-lg font-bold text-foreground">Add Guest</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Temporary weekly substitute only. Guests never become permanent
              league or partnership members.
            </p>
            <label className="mt-4 block text-sm font-medium">
              Guest roster
              <select className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3">
                <option>Smith, Chris (HCP 14.2)</option>
              </select>
            </label>
            <label className="mt-4 block text-sm font-medium">
              League week
              <select className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3">
                <option>Week 7 · 2026-05-12</option>
              </select>
            </label>
            <label className="mt-4 block text-sm font-medium">
              Registered golfer being replaced
              <select className="mt-1 h-11 w-full rounded-xl border border-border bg-background px-3">
                <option>Alex Morgan</option>
              </select>
            </label>
            {view === "guest-assign" ? (
              <div className="mt-3 rounded-xl border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                <p>
                  Partnership:{" "}
                  <span className="font-medium text-foreground">
                    Morgan / Lee
                  </span>
                </p>
                <p>
                  Matchup:{" "}
                  <span className="font-medium text-foreground">1–10</span>
                </p>
                <p>
                  Tee time:{" "}
                  <span className="font-medium text-foreground">4:40 PM</span>
                </p>
              </div>
            ) : null}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white"
              >
                Assign guest for week
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
