"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Download,
  ExternalLink,
  Printer,
  RefreshCw,
  Search,
  Tv,
} from "lucide-react";
import type { StandingsBundle } from "@/lib/standings/types";
import type { LeagueStandingsMeta, LeagueWeekBoard } from "@/lib/standings/types";
import type { TournamentStandingsBoard } from "@/lib/standings/types";
import { createTvDisplayLinkAction } from "@/app/dashboard/standings/actions";

const LIVE_REFRESH_MS = 15_000;

function FreshnessBadge({ value }: { value: string }) {
  const styles: Record<string, string> = {
    live: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300",
    provisional:
      "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200",
    awaiting_review:
      "border-orange-200 bg-orange-50 text-orange-900 dark:border-orange-800/50 dark:bg-orange-950/40 dark:text-orange-200",
    finalized: "border-border bg-muted text-muted-foreground",
  };
  const labels: Record<string, string> = {
    live: "Live",
    provisional: "Provisional",
    awaiting_review: "Awaiting Review",
    finalized: "Finalized",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${styles[value] ?? styles.provisional}`}
    >
      {value === "live" ? (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
      ) : null}
      {labels[value] ?? value}
    </span>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-3xl font-bold text-foreground">{value}</p>
    </div>
  );
}

function exportCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null>>
) {
  const escape = (v: string | number | null) => {
    const s = v == null ? "" : String(v);
    return `"${s.replaceAll('"', '""')}"`;
  };
  const csv = [headers.map(escape).join(",")]
    .concat(rows.map((r) => r.map(escape).join(",")))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function StandingsPageClient({
  bundle,
  leagueMeta,
  weekBoard,
  tournamentBoard,
  leagueEvents,
  initial,
}: {
  bundle: StandingsBundle;
  leagueMeta: LeagueStandingsMeta | null;
  weekBoard: LeagueWeekBoard | null;
  tournamentBoard: TournamentStandingsBoard | null;
  leagueEvents: Array<{
    id: string;
    week_number: number;
    event_date: string;
    status: string;
  }>;
  initial: {
    tab: "leagues" | "tournaments";
    season: string;
    leagueId: string;
    eventId: string;
    tournamentId: string;
    basis: string;
    divisionId: string;
    query: string;
  };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState(initial.tab);
  const [season, setSeason] = useState(initial.season);
  const [leagueId, setLeagueId] = useState(initial.leagueId);
  const [eventId, setEventId] = useState(initial.eventId);
  const [tournamentId, setTournamentId] = useState(initial.tournamentId);
  const [basis, setBasis] = useState(initial.basis);
  const [divisionId, setDivisionId] = useState(initial.divisionId);
  const [query, setQuery] = useState(initial.query);
  const [lastSync, setLastSync] = useState(() => new Date());
  const [tvMessage, setTvMessage] = useState<string | null>(null);
  const [tvPath, setTvPath] = useState<string | null>(null);

  const filteredLeagues = useMemo(() => {
    return bundle.leagues.filter((l) => {
      if (season !== "all" && String(l.seasonYear) !== season) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        if (!l.name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [bundle.leagues, season, query]);

  const filteredTournaments = useMemo(() => {
    return bundle.tournaments.filter((t) => {
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        if (!t.name.toLowerCase().includes(q) && !t.format.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [bundle.tournaments, query]);

  function pushState(next: Partial<typeof initial> & { tab?: typeof tab }) {
    const params = new URLSearchParams();
    const state = {
      tab,
      season,
      leagueId,
      eventId,
      tournamentId,
      basis,
      divisionId,
      query,
      ...next,
    };
    params.set("tab", state.tab);
    if (state.season && state.season !== "all") params.set("season", state.season);
    if (state.leagueId) params.set("league", state.leagueId);
    if (state.eventId) params.set("event", state.eventId);
    if (state.tournamentId) params.set("tournament", state.tournamentId);
    if (state.basis && state.basis !== "gross") params.set("basis", state.basis);
    if (state.divisionId) params.set("division", state.divisionId);
    if (state.query) params.set("q", state.query);
    startTransition(() => {
      router.push(`/dashboard/standings?${params.toString()}`);
      setLastSync(new Date());
    });
  }

  useEffect(() => {
    const live =
      (tab === "leagues" && weekBoard?.freshness === "live") ||
      (tab === "tournaments" && tournamentBoard?.freshness === "live");
    if (!live) return;
    const id = window.setInterval(() => {
      startTransition(() => {
        router.refresh();
        setLastSync(new Date());
      });
    }, LIVE_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [tab, weekBoard?.freshness, tournamentBoard?.freshness, router]);

  async function openTvDisplay() {
    setTvMessage(null);
    setTvPath(null);
    const result =
      tab === "leagues"
        ? await createTvDisplayLinkAction({
            competitionType: "league_week",
            leagueId,
            leagueEventId: eventId,
            basis,
          })
        : await createTvDisplayLinkAction({
            competitionType: "tournament",
            tournamentId,
            basis,
            divisionId: divisionId || null,
          });
    if (!result.ok) {
      setTvMessage(result.message);
      return;
    }
    setTvMessage(result.message ?? "TV link ready.");
    setTvPath(result.path ?? null);
    if (result.path) {
      window.open(result.path, "_blank", "noopener,noreferrer");
    }
  }

  function printBoard() {
    window.print();
  }

  function downloadCsv() {
    if (tab === "leagues" && weekBoard) {
      exportCsv(
        `faircard-league-week-${weekBoard.weekNumber}.csv`,
        [
          "Position",
          "Name",
          "Gross",
          "Net",
          "Points",
          "Holes",
          "Status",
          "Clubhouse",
          "League",
          "Week",
          "Basis",
          "Freshness",
          "Generated",
        ],
        weekBoard.rows.map((r) => [
          r.rank,
          r.name,
          r.grossTotal,
          r.netTotal,
          r.pointsTotal,
          r.holesCompleted,
          r.status,
          bundle.clubhouse.name,
          leagueMeta?.name ?? "",
          weekBoard.weekNumber,
          weekBoard.basis,
          weekBoard.freshness,
          new Date().toISOString(),
        ])
      );
      return;
    }
    if (tab === "tournaments" && tournamentBoard) {
      exportCsv(
        `faircard-tournament-${tournamentBoard.meta.id}.csv`,
        [
          "Position",
          "Name",
          "Gross",
          "Net",
          "Points",
          "Holes",
          "Complete",
          "Clubhouse",
          "Tournament",
          "Format",
          "Basis",
          "Freshness",
          "Generated",
        ],
        tournamentBoard.rows.map((r) => [
          r.rank,
          r.name,
          r.grossTotal,
          r.netTotal,
          r.pointsTotal,
          r.holesCompleted,
          r.complete ? "yes" : "no",
          bundle.clubhouse.name,
          tournamentBoard.meta.name,
          tournamentBoard.meta.format,
          tournamentBoard.basis,
          tournamentBoard.freshness,
          new Date().toISOString(),
        ])
      );
    }
  }

  return (
    <div className="mx-auto max-w-6xl print:max-w-none">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Standings
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            League standings and tournament leaderboards for{" "}
            <span className="font-semibold text-foreground">
              {bundle.clubhouse.name}
            </span>
            . Rankings use the shared FairCard scoring engine — this page is
            read-only.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => {
              startTransition(() => {
                router.refresh();
                setLastSync(new Date());
              });
            }}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-muted-foreground hover:bg-muted disabled:opacity-50"
            disabled={pending}
          >
            <RefreshCw className={`h-4 w-4 ${pending ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={printBoard}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-muted-foreground hover:bg-muted"
          >
            <Printer className="h-4 w-4" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={downloadCsv}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-muted-foreground hover:bg-muted"
          >
            <Download className="h-4 w-4" />
            CSV
          </button>
          <button
            type="button"
            onClick={openTvDisplay}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
          >
            <Tv className="h-4 w-4" />
            Open TV Display
          </button>
        </div>
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        Last updated {lastSync.toLocaleString()} · Generated{" "}
        {new Date(bundle.summary.generatedAt).toLocaleString()}
      </p>
      {tvMessage ? (
        <p
          className={`mt-2 rounded-xl border px-3 py-2 text-sm print:hidden ${
            tvPath
              ? "border-border bg-muted text-muted-foreground"
              : "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200"
          }`}
        >
          {tvMessage}{" "}
          {tvPath ? (
            <a
              href={tvPath}
              className="font-semibold text-fairway underline"
              target="_blank"
              rel="noreferrer"
            >
              Open link
            </a>
          ) : null}
        </p>
      ) : null}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
        <SummaryCard label="Active Leagues" value={bundle.summary.activeLeagues} />
        <SummaryCard
          label="Active Tournaments"
          value={bundle.summary.activeTournaments}
        />
        <SummaryCard label="Ranked Golfers" value={bundle.summary.rankedGolfers} />
        <SummaryCard label="Ranked Teams" value={bundle.summary.rankedTeams} />
      </div>

      <div className="mt-6 flex flex-wrap gap-2 print:hidden">
        {(
          [
            ["leagues", "League Standings"],
            ["tournaments", "Tournament Leaderboards"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              pushState({ tab: id });
            }}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === id
                ? "bg-fairway text-white"
                : "border border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm print:hidden sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Search
          </span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onBlur={() => pushState({ query })}
              onKeyDown={(e) => {
                if (e.key === "Enter") pushState({ query });
              }}
              placeholder="League or tournament"
              className="h-10 w-full rounded-xl border border-border pl-9 pr-3 text-sm"
            />
          </span>
        </label>

        {tab === "leagues" ? (
          <>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Season
              </span>
              <select
                value={season}
                onChange={(e) => {
                  setSeason(e.target.value);
                  pushState({ season: e.target.value });
                }}
                className="h-10 w-full rounded-xl border border-border px-3 text-sm"
              >
                <option value="all">All seasons</option>
                {bundle.seasons.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                League
              </span>
              <select
                value={leagueId}
                onChange={(e) => {
                  setLeagueId(e.target.value);
                  setEventId("");
                  pushState({ leagueId: e.target.value, eventId: "" });
                }}
                className="h-10 w-full rounded-xl border border-border px-3 text-sm"
              >
                <option value="">Select league</option>
                {filteredLeagues.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.seasonYear})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                League week
              </span>
              <select
                value={eventId}
                onChange={(e) => {
                  setEventId(e.target.value);
                  pushState({ eventId: e.target.value });
                }}
                className="h-10 w-full rounded-xl border border-border px-3 text-sm"
                disabled={!leagueId}
              >
                <option value="">Select week</option>
                {leagueEvents.map((e) => (
                  <option key={e.id} value={e.id}>
                    Week {e.week_number} · {e.event_date} ({e.status})
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Tournament
              </span>
              <select
                value={tournamentId}
                onChange={(e) => {
                  setTournamentId(e.target.value);
                  setDivisionId("");
                  pushState({
                    tournamentId: e.target.value,
                    divisionId: "",
                  });
                }}
                className="h-10 w-full rounded-xl border border-border px-3 text-sm"
              >
                <option value="">Select tournament</option>
                {filteredTournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.status})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Flight / division
              </span>
              <select
                value={divisionId}
                onChange={(e) => {
                  setDivisionId(e.target.value);
                  pushState({ divisionId: e.target.value });
                }}
                className="h-10 w-full rounded-xl border border-border px-3 text-sm"
                disabled={!tournamentBoard?.divisions.length}
              >
                <option value="">Overall</option>
                {(tournamentBoard?.divisions ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        <label className="text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Gross / Net
          </span>
          <select
            value={basis}
            onChange={(e) => {
              setBasis(e.target.value);
              pushState({ basis: e.target.value });
            }}
            className="h-10 w-full rounded-xl border border-border px-3 text-sm"
          >
            <option value="gross">Gross</option>
            <option value="net">Net</option>
            <option value="points">Points</option>
            <option value="combined">Combined view</option>
          </select>
        </label>
      </div>

      {tab === "leagues" ? (
        <section className="mt-6 space-y-4">
          {!leagueId ? (
            <EmptyState
              title="Select a league"
              body="Choose a league to view weekly boards built from entered scorecards."
              href="/dashboard/leagues"
              linkLabel="Go to Leagues"
            />
          ) : leagueMeta ? (
            <>
              <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-foreground">
                      {leagueMeta.name}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {leagueMeta.seasonYear} · {leagueMeta.scoringFormat} ·{" "}
                      {leagueMeta.scoringBasis} · Week{" "}
                      {leagueMeta.currentWeek ?? "—"} of {leagueMeta.totalWeeks}{" "}
                      · {leagueMeta.participantCount} golfers
                    </p>
                  </div>
                  {weekBoard ? (
                    <FreshnessBadge value={weekBoard.freshness} />
                  ) : null}
                </div>
                <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
                  {leagueMeta.seasonPointsLimitation}
                </p>
                {leagueMeta.matchPlayLimitation ? (
                  <p className="mt-2 rounded-xl border border-border bg-muted px-4 py-3 text-sm text-muted-foreground">
                    {leagueMeta.matchPlayLimitation}
                  </p>
                ) : null}
              </div>

              {!eventId ? (
                <EmptyState
                  title="Select a league week"
                  body="Weekly standings use actual league scorecards. Season cumulative points are not available until league points rules are configured."
                />
              ) : weekBoard ? (
                <BoardTable
                  title={`Week ${weekBoard.weekNumber} standings`}
                  subtitle={`${weekBoard.eventDate} · ${weekBoard.eventStatus}`}
                  basis={weekBoard.basis}
                  limitation={weekBoard.limitation}
                  rows={weekBoard.rows.map((r) => ({
                    rank: r.rank,
                    tied: r.tied,
                    name: r.name,
                    grossTotal: r.grossTotal,
                    netTotal: r.netTotal,
                    pointsTotal: r.pointsTotal,
                    holesCompleted: r.holesCompleted,
                    complete: r.complete,
                    status: r.status,
                    href: r.reviewHref,
                  }))}
                />
              ) : null}
            </>
          ) : (
            <EmptyState
              title="League not found"
              body="This league is not available for your clubhouse."
              href="/dashboard/leagues"
              linkLabel="Go to Leagues"
            />
          )}
        </section>
      ) : (
        <section className="mt-6 space-y-4">
          {!tournamentId ? (
            <EmptyState
              title="Select a tournament"
              body="Tournament leaderboards reuse the existing centralized scoring engine."
              href="/dashboard/tournaments"
              linkLabel="Go to Tournaments"
            />
          ) : tournamentBoard ? (
            <>
              <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-foreground">
                      {tournamentBoard.meta.name}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {tournamentBoard.meta.format} ·{" "}
                      {tournamentBoard.meta.startDate} –{" "}
                      {tournamentBoard.meta.endDate} · Round{" "}
                      {tournamentBoard.meta.currentRound ?? "—"} of{" "}
                      {tournamentBoard.meta.totalRounds} ·{" "}
                      {tournamentBoard.meta.registeredGolfers} golfers ·{" "}
                      {tournamentBoard.meta.registeredTeams} teams ·{" "}
                      {tournamentBoard.meta.status}
                    </p>
                  </div>
                  <FreshnessBadge value={tournamentBoard.freshness} />
                </div>
                {tournamentBoard.meta.netLimitation ? (
                  <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
                    {tournamentBoard.meta.netLimitation}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-3 print:hidden">
                  <Link
                    href={`/dashboard/tournaments/${tournamentBoard.meta.id}?tab=leaderboard`}
                    className="inline-flex items-center gap-1 text-sm font-semibold text-fairway hover:underline"
                  >
                    Open tournament page <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href={`/dashboard/scoring?tournament=${tournamentBoard.meta.id}`}
                    className="inline-flex items-center gap-1 text-sm font-semibold text-fairway hover:underline"
                  >
                    Live Scoring / corrections
                  </Link>
                </div>
              </div>

              {tournamentBoard.matches.length > 0 ? (
                <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                  <h3 className="text-lg font-bold text-foreground">
                    Match play results
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Match play uses head-to-head outcomes, not stroke totals.
                  </p>
                  <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
                    {tournamentBoard.matches.map((m) => (
                      <li
                        key={m.id}
                        className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                      >
                        <span className="font-medium text-foreground">
                          {m.playerAName} vs {m.playerBName}
                        </span>
                        <span className="text-muted-foreground">
                          {m.resultLabel ?? m.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <BoardTable
                title="Leaderboard"
                subtitle={`${tournamentBoard.meta.format} · ${tournamentBoard.basis}`}
                basis={tournamentBoard.basis}
                limitation={
                  tournamentBoard.rows.length === 0
                    ? "No scores entered yet. Use Live Scoring or the tournament scorecard tab."
                    : null
                }
                rows={tournamentBoard.rows.map((r) => ({
                  rank: r.rank,
                  tied: r.tied,
                  name: r.name,
                  grossTotal: r.grossTotal,
                  netTotal: r.netTotal,
                  pointsTotal: r.pointsTotal,
                  holesCompleted: r.holesCompleted,
                  complete: r.complete,
                  status: r.complete ? "complete" : "in progress",
                  href: `/dashboard/scoring?tournament=${tournamentBoard.meta.id}`,
                }))}
              />
            </>
          ) : (
            <EmptyState
              title="Tournament not found"
              body="This tournament is not available for your clubhouse."
              href="/dashboard/tournaments"
              linkLabel="Go to Tournaments"
            />
          )}
        </section>
      )}
    </div>
  );
}

function EmptyState({
  title,
  body,
  href,
  linkLabel,
}: {
  title: string;
  body: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-center">
      <h3 className="text-lg font-bold text-foreground">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">{body}</p>
      {href && linkLabel ? (
        <Link
          href={href}
          className="mt-4 inline-flex h-10 items-center rounded-full bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
        >
          {linkLabel}
        </Link>
      ) : null}
    </div>
  );
}

function BoardTable({
  title,
  subtitle,
  basis,
  limitation,
  rows,
}: {
  title: string;
  subtitle: string;
  basis: string;
  limitation: string | null;
  rows: Array<{
    rank: number;
    tied: boolean;
    name: string;
    grossTotal: number | null;
    netTotal: number | null;
    pointsTotal: number | null;
    holesCompleted: number;
    complete: boolean;
    status: string;
    href: string;
  }>;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {limitation ? (
        <p className="mt-3 rounded-xl border border-border bg-muted px-4 py-3 text-sm text-muted-foreground">
          {limitation}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No ranked competitors yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Pos</th>
                <th className="px-2 py-2">Name</th>
                {(basis === "gross" || basis === "combined") && (
                  <th className="px-2 py-2">Gross</th>
                )}
                {(basis === "net" || basis === "combined") && (
                  <th className="px-2 py-2">Net</th>
                )}
                {(basis === "points" || basis === "combined") && (
                  <th className="px-2 py-2">Points</th>
                )}
                <th className="px-2 py-2">Thru</th>
                <th className="px-2 py-2">Status</th>
                <th className="px-2 py-2 print:hidden">Review</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.rank}-${r.name}`} className="border-b border-border">
                  <td className="px-2 py-2 font-semibold text-foreground">
                    {r.tied ? `T${r.rank}` : r.rank}
                  </td>
                  <td className="px-2 py-2 text-foreground">{r.name}</td>
                  {(basis === "gross" || basis === "combined") && (
                    <td className="px-2 py-2">{r.grossTotal ?? "—"}</td>
                  )}
                  {(basis === "net" || basis === "combined") && (
                    <td className="px-2 py-2">{r.netTotal ?? "—"}</td>
                  )}
                  {(basis === "points" || basis === "combined") && (
                    <td className="px-2 py-2">{r.pointsTotal ?? "—"}</td>
                  )}
                  <td className="px-2 py-2">{r.holesCompleted}</td>
                  <td className="px-2 py-2 capitalize text-muted-foreground">
                    {r.status.replaceAll("_", " ")}
                  </td>
                  <td className="px-2 py-2 print:hidden">
                    <Link
                      href={r.href}
                      className="font-semibold text-fairway hover:underline"
                    >
                      View scorecard
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
