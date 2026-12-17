"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calculator,
  Download,
  Search,
} from "lucide-react";
import { HandicapReviewSection } from "@/components/manager-hub/handicap-review-section";
import { GuestGolfersPanel } from "@/components/manager-hub/guests/guest-golfers-panel";
import { formatHandicap } from "@/lib/handicaps/format";
import { manualAdjustHandicapAction } from "@/app/dashboard/(hub)/handicaps/actions";
import type { PendingHandicapReview } from "@/lib/clubhouse/types";
import type { GuestGolfer } from "@/lib/guests/types";
import type {
  HandicapGolferRow,
  HandicapsSummary,
} from "@/lib/handicaps/hub-store";

type Tab =
  | "all"
  | "pending"
  | "history"
  | "locks"
  | "guests"
  | "issues";

type LockRow = {
  golferId: string;
  golferName: string;
  competitionName: string;
  competitionType: "league" | "tournament";
  detail: string;
  startedAt: string | null;
  frozenIndex: number;
  playingHandicap: number | null;
  currentFaircard: number | null;
  status: string;
};

type IssueRow = {
  scorecardId: string;
  golferName: string;
  leagueId: string;
  eventId: string;
  status: string;
  reason: string;
  isError: boolean;
  isExpectedIneligible: boolean;
  updatedAt: string;
};

type HistoryRow = {
  id: string;
  changedAt: string;
  golferName: string;
  previous: number | null;
  next: number;
  source: string;
  reason: string;
  managerId: string | null;
};

export function HandicapsPage({
  summary,
  golfers,
  pendingReviews,
  locks,
  issues,
  history,
  guests,
  clubhouseName,
}: {
  summary: HandicapsSummary;
  golfers: HandicapGolferRow[];
  pendingReviews: PendingHandicapReview[];
  locks: LockRow[];
  issues: IssueRow[];
  history: HistoryRow[];
  guests: GuestGolfer[];
  clubhouseName: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"name" | "low" | "high" | "rounds" | "change">(
    "name"
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [newHcp, setNewHcp] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = golfers.filter((g) => {
      if (!q) return true;
      return `${g.firstName} ${g.lastName}`.toLowerCase().includes(q);
    });
    list = [...list].sort((a, b) => {
      if (sort === "low") {
        return (a.currentHandicap ?? 99) - (b.currentHandicap ?? 99);
      }
      if (sort === "high") {
        return (b.currentHandicap ?? -99) - (a.currentHandicap ?? -99);
      }
      if (sort === "rounds") return b.recordedRounds - a.recordedRounds;
      if (sort === "change") {
        return Math.abs(b.latestChange ?? 0) - Math.abs(a.latestChange ?? 0);
      }
      return a.lastName.localeCompare(b.lastName, undefined, {
        sensitivity: "base",
      });
    });
    return list;
  }, [golfers, query, sort]);

  const selected = golfers.find((g) => g.golferId === selectedId) ?? null;

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "all", label: "All Golfers" },
    { id: "pending", label: "Pending Approvals" },
    { id: "history", label: "Handicap History" },
    { id: "locks", label: "Active Locks" },
    { id: "guests", label: "Guest Handicaps" },
    { id: "issues", label: "Processing Issues" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-fairway">Manager Hub</p>
          <h1 className="mt-1 flex items-center gap-2 text-3xl font-bold tracking-tight text-foreground">
            <Calculator className="h-7 w-7 text-fairway" />
            Handicaps
          </h1>
          <p className="mt-1 text-muted-foreground">
            Central FairCard Handicap management for {clubhouseName}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/handicaps/export?format=pdf"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted"
          >
            <Download className="h-4 w-4" />
            Export PDF
          </a>
          <a
            href="/api/handicaps/export?format=csv"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Export CSV
          </a>
          <a
            href="/api/handicaps/export?format=csv&guests=1"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted"
          >
            Guest CSV
          </a>
        </div>
      </div>

      {message ? (
        <div className="rounded-xl border border-border bg-muted px-4 py-3 text-sm text-foreground">
          {message}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard label="Approved Golfers" value={String(summary.approvedGolfers)} />
        <SummaryCard
          label="Pending Handicap Approvals"
          value={String(summary.pendingApprovals)}
        />
        <SummaryCard
          label="Average Clubhouse Handicap"
          value={
            summary.averageClubhouseHandicap == null
              ? "—"
              : formatHandicap(summary.averageClubhouseHandicap)
          }
        />
        <SummaryCard
          label="Active Handicap Locks"
          value={String(summary.activeHandicapLocks)}
          hint="Competition snapshots (not unique golfers)"
        />
      </div>

      <div className="flex flex-wrap gap-2 border-b border-border pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={
              tab === t.id
                ? "rounded-lg bg-fairway px-3 py-1.5 text-sm font-semibold text-white"
                : "rounded-lg px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-muted"
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "all" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <label className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search golfers…"
                className="h-10 w-full rounded-xl border border-border pl-9 pr-3 text-sm"
              />
            </label>
            <select
              className="h-10 rounded-xl border border-border px-3 text-sm"
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
            >
              <option value="name">Last name A–Z</option>
              <option value="low">Lowest handicap</option>
              <option value="high">Highest handicap</option>
              <option value="rounds">Most rounds</option>
              <option value="change">Recent change</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-muted text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Golfer</th>
                  <th className="px-3 py-2">Current</th>
                  <th className="px-3 py-2">Previous</th>
                  <th className="px-3 py-2">Change</th>
                  <th className="px-3 py-2">Rounds</th>
                  <th className="px-3 py-2">Last round</th>
                  <th className="px-3 py-2">Last update</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                      No registered golfers match this search.
                    </td>
                  </tr>
                ) : (
                  filtered.map((g) => (
                    <tr
                      key={g.golferId}
                      className="cursor-pointer border-t border-border hover:bg-muted"
                      onClick={() => {
                        setSelectedId(g.golferId);
                        setAdjustOpen(false);
                      }}
                    >
                      <td className="px-3 py-2 font-medium text-foreground">
                        {g.lastName}, {g.firstName}
                      </td>
                      <td className="px-3 py-2">
                        {g.currentHandicap == null
                          ? "—"
                          : formatHandicap(g.currentHandicap)}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {g.previousHandicap == null
                          ? "—"
                          : formatHandicap(g.previousHandicap)}
                      </td>
                      <td className="px-3 py-2">
                        <ChangeCell value={g.latestChange} />
                      </td>
                      <td className="px-3 py-2">{g.recordedRounds}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {g.lastRoundPlayed ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {g.lastHandicapUpdate
                          ? new Date(g.lastHandicapUpdate).toLocaleDateString()
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {g.status}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {selected ? (
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-foreground">
                    {selected.firstName} {selected.lastName}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Current FairCard Handicap:{" "}
                    <span className="font-semibold text-foreground">
                      {selected.currentHandicap == null
                        ? "—"
                        : formatHandicap(selected.currentHandicap)}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Recorded rounds: {selected.recordedRounds} · Status:{" "}
                    {selected.status}
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white"
                  onClick={() => {
                    setAdjustOpen(true);
                    setNewHcp(
                      selected.currentHandicap == null
                        ? ""
                        : formatHandicap(selected.currentHandicap)
                    );
                    setReason("");
                  }}
                >
                  Adjust Handicap
                </button>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Manual adjustments never change active competition locks. Graph
                and full round history load from handicap_history / golf_rounds
                on the detail follow-up views.
              </p>
              {adjustOpen ? (
                <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800/50 dark:bg-amber-950/40">
                  <p className="text-sm font-semibold text-amber-950">
                    Manual adjustment for {selected.firstName} {selected.lastName}
                  </p>
                  <label className="block text-sm">
                    New handicap
                    <input
                      className="mt-1 h-10 w-full rounded-lg border border-border px-3"
                      value={newHcp}
                      onChange={(e) => setNewHcp(e.target.value)}
                    />
                  </label>
                  <label className="block text-sm">
                    Reason (required)
                    <textarea
                      className="mt-1 min-h-20 w-full rounded-lg border border-border p-2"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      className="rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                      onClick={() => {
                        startTransition(async () => {
                          const result = await manualAdjustHandicapAction({
                            golferId: selected.golferId,
                            newHandicapRaw: newHcp,
                            reason,
                          });
                          if (!result.ok) {
                            setMessage(result.message);
                            return;
                          }
                          setMessage("Handicap adjusted. Active locks unchanged.");
                          setAdjustOpen(false);
                          router.refresh();
                        });
                      }}
                    >
                      Confirm adjustment
                    </button>
                    <button
                      type="button"
                      className="rounded-xl border border-border px-3 py-2 text-sm font-semibold"
                      onClick={() => setAdjustOpen(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "pending" ? (
        <HandicapReviewSection pendingReviews={pendingReviews} />
      ) : null}

      {tab === "history" ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Golfer</th>
                <th className="px-3 py-2">Previous</th>
                <th className="px-3 py-2">New</th>
                <th className="px-3 py-2">Change</th>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    No handicap history for this clubhouse yet.
                  </td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id} className="border-t border-border">
                    <td className="px-3 py-2 text-muted-foreground">
                      {new Date(h.changedAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-medium">{h.golferName}</td>
                    <td className="px-3 py-2">
                      {h.previous == null ? "—" : formatHandicap(h.previous)}
                    </td>
                    <td className="px-3 py-2">{formatHandicap(h.next)}</td>
                    <td className="px-3 py-2">
                      <ChangeCell
                        value={
                          h.previous == null ? null : h.next - h.previous
                        }
                      />
                    </td>
                    <td className="px-3 py-2 text-xs">{h.source}</td>
                    <td className="px-3 py-2 text-muted-foreground">{h.reason || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === "locks" ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Golfer</th>
                <th className="px-3 py-2">Competition</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Frozen index</th>
                <th className="px-3 py-2">Playing HCP</th>
                <th className="px-3 py-2">Current FairCard</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {locks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    No active competition handicap locks.
                  </td>
                </tr>
              ) : (
                locks.map((l, i) => (
                  <tr
                    key={`${l.golferId}-${l.competitionName}-${i}`}
                    className="border-t border-border"
                  >
                    <td className="px-3 py-2 font-medium">{l.golferName}</td>
                    <td className="px-3 py-2">
                      {l.competitionName}
                      <span className="block text-xs text-muted-foreground">
                        {l.detail}
                      </span>
                    </td>
                    <td className="px-3 py-2 capitalize">{l.competitionType}</td>
                    <td className="px-3 py-2">
                      {formatHandicap(l.frozenIndex)}
                    </td>
                    <td className="px-3 py-2">
                      {l.playingHandicap == null
                        ? "—"
                        : formatHandicap(l.playingHandicap)}
                    </td>
                    <td className="px-3 py-2">
                      {l.currentFaircard == null
                        ? "—"
                        : formatHandicap(l.currentFaircard)}
                    </td>
                    <td className="px-3 py-2 text-xs">{l.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            Locks cannot be casually unlocked here. Use the authorized competition
            correction workflow.
          </p>
        </div>
      ) : null}

      {tab === "guests" ? (
        <div className="space-y-4">
          <GuestGolfersPanel guests={guests} />
          <p className="text-xs text-muted-foreground">
            Guest handicaps are manual and never enter the registered FairCard
            Handicap engine.
          </p>
        </div>
      ) : null}

      {tab === "issues" ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Golfer</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Reason</th>
                <th className="px-3 py-2">Kind</th>
                <th className="px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {issues.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                    No processing issues.
                  </td>
                </tr>
              ) : (
                issues.map((issue) => (
                  <tr key={issue.scorecardId} className="border-t border-border">
                    <td className="px-3 py-2 font-medium">{issue.golferName}</td>
                    <td className="px-3 py-2 text-xs">{issue.status}</td>
                    <td className="px-3 py-2 text-muted-foreground">{issue.reason}</td>
                    <td className="px-3 py-2 text-xs">
                      {issue.isError
                        ? "Error"
                        : issue.isExpectedIneligible
                          ? "Expected / incomplete"
                          : "Review"}
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/dashboard/leagues/${issue.leagueId}`}
                        className="text-sm font-semibold text-fairway-dark hover:underline"
                      >
                        Open league
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold text-foreground">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function ChangeCell({ value }: { value: number | null }) {
  if (value == null || Number.isNaN(value)) {
    return <span className="text-muted-foreground">—</span>;
  }
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) {
    return <span className="text-muted-foreground">0.0</span>;
  }
  const better = rounded < 0;
  return (
    <span
      className={
        better
          ? "font-semibold text-emerald-700 dark:text-emerald-300"
          : "font-semibold text-rose-700 dark:text-rose-300"
      }
    >
      {rounded > 0 ? "+" : ""}
      {rounded.toFixed(1)}
    </span>
  );
}
