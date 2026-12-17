"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  ExternalLink,
  Printer,
  Search,
  Share2,
} from "lucide-react";
import type {
  ResultDetail,
  ResultListItem,
  ResultsBundle,
  ResultsTab,
} from "@/lib/results/types";
import {
  buildCsv,
  downloadCsvClient,
  winnerFromRows,
} from "@/lib/results/export";
import { createResultsShareLinkAction } from "@/app/dashboard/results/actions";

const TABS: Array<{ id: ResultsTab; label: string }> = [
  { id: "all", label: "All Results" },
  { id: "leagues", label: "League Results" },
  { id: "tournaments", label: "Tournament Results" },
  { id: "seasons", label: "Season Summaries" },
];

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

function LimitationBanner({ text }: { text: string }) {
  return (
    <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
      {text}
    </p>
  );
}

export function ResultsPageClient({
  bundle,
  detail,
  initial,
}: {
  bundle: ResultsBundle;
  detail: ResultDetail | null;
  initial: {
    tab: ResultsTab;
    year: string;
    leagueId: string;
    tournamentId: string;
    eventId: string;
    format: string;
    competitionType: string;
    basis: string;
    query: string;
    dateFrom: string;
    dateTo: string;
    selected: string;
  };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tab, setTab] = useState(initial.tab);
  const [year, setYear] = useState(initial.year);
  const [leagueId, setLeagueId] = useState(initial.leagueId);
  const [tournamentId, setTournamentId] = useState(initial.tournamentId);
  const [format, setFormat] = useState(initial.format);
  const [competitionType, setCompetitionType] = useState(
    initial.competitionType
  );
  const [basis, setBasis] = useState(initial.basis);
  const [query, setQuery] = useState(initial.query);
  const [dateFrom, setDateFrom] = useState(initial.dateFrom);
  const [dateTo, setDateTo] = useState(initial.dateTo);
  const [message, setMessage] = useState<string | null>(null);
  const [sharePath, setSharePath] = useState<string | null>(null);

  function applyFilters(nextSelected?: string) {
    const params = new URLSearchParams();
    if (tab !== "all") params.set("tab", tab);
    if (year !== "all") params.set("year", year);
    if (leagueId) params.set("league", leagueId);
    if (tournamentId) params.set("tournament", tournamentId);
    if (format !== "all") params.set("format", format);
    if (competitionType !== "all") params.set("type", competitionType);
    if (basis !== "all") params.set("basis", basis);
    if (query.trim()) params.set("q", query.trim());
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    if (nextSelected) params.set("selected", nextSelected);
    else if (initial.selected) params.set("selected", initial.selected);
    startTransition(() => {
      router.push(`/dashboard/results?${params.toString()}`);
    });
  }

  function selectItem(item: ResultListItem) {
    const params = new URLSearchParams();
    params.set("tab", tab);
    if (year !== "all") params.set("year", year);
    if (query.trim()) params.set("q", query.trim());
    params.set("selected", item.id);
    params.set("basis", basis === "all" ? "gross" : basis);
    if (item.leagueId) params.set("league", item.leagueId);
    if (item.eventId) params.set("event", item.eventId);
    if (item.tournamentId) params.set("tournament", item.tournamentId);
    startTransition(() => {
      router.push(`/dashboard/results?${params.toString()}`);
    });
  }

  const selectedWinner = useMemo(() => {
    if (!detail) return { name: null as string | null, scoreLabel: null as string | null };
    if (detail.kind === "league_week") {
      return winnerFromRows(detail.rows, basis === "all" ? detail.scoringBasis : basis);
    }
    if (detail.kind === "tournament") {
      const useBasis =
        detail.formatLabel.toLowerCase().includes("stableford")
          ? "points"
          : basis === "all"
            ? detail.scoringBasis
            : basis;
      return winnerFromRows(detail.rows, useBasis);
    }
    return { name: null, scoreLabel: null };
  }, [detail, basis]);

  function exportDetailCsv() {
    if (!detail) return;
    if (detail.kind === "league_week") {
      downloadCsvClient(
        `faircard-results-week-${detail.weekNumber}.csv`,
        buildCsv(
          [
            "Position",
            "Golfer",
            "Gross",
            "Net",
            "Points",
            "Holes",
            "Status",
            "League",
            "Week",
            "Date",
            "Clubhouse",
            "Generated",
          ],
          detail.rows.map((r) => [
            r.tied ? `T${r.rank}` : r.rank,
            r.name,
            r.grossTotal,
            r.netTotal,
            r.pointsTotal,
            r.holesCompleted,
            r.status,
            detail.leagueName,
            detail.weekNumber,
            detail.eventDate,
            bundle.clubhouse.name,
            new Date().toISOString(),
          ])
        )
      );
      return;
    }
    if (detail.kind === "tournament") {
      downloadCsvClient(
        `faircard-results-tournament-${detail.tournamentId}.csv`,
        buildCsv(
          [
            "Position",
            "Name",
            "Gross",
            "Net",
            "Points",
            "Holes",
            "Complete",
            "Tournament",
            "Format",
            "Clubhouse",
            "Generated",
          ],
          detail.rows.map((r) => [
            r.tied ? `T${r.rank}` : r.rank,
            r.name,
            r.grossTotal,
            r.netTotal,
            r.pointsTotal,
            r.holesCompleted,
            r.complete ? "yes" : "no",
            detail.name,
            detail.formatLabel,
            bundle.clubhouse.name,
            new Date().toISOString(),
          ])
        )
      );
      return;
    }
    downloadCsvClient(
      `faircard-results-season-${detail.seasonYear}.csv`,
      buildCsv(
        [
          "Week",
          "Date",
          "Status",
          "Scorecards",
          "League",
          "Season",
          "Clubhouse",
          "Generated",
        ],
        detail.weeks.map((w) => [
          w.weekNumber,
          w.eventDate,
          w.status,
          w.scorecardCount,
          detail.leagueName,
          detail.seasonYear,
          bundle.clubhouse.name,
          new Date().toISOString(),
        ])
      )
    );
  }

  async function shareResults() {
    setMessage(null);
    setSharePath(null);
    if (!detail || detail.kind === "season") {
      setMessage("Share links are available for completed weeks and tournaments.");
      return;
    }
    const result = await createResultsShareLinkAction(
      detail.kind === "league_week"
        ? {
            kind: "league_week",
            leagueId: detail.leagueId,
            eventId: detail.eventId,
            basis: basis === "all" ? undefined : basis,
          }
        : {
            kind: "tournament",
            tournamentId: detail.tournamentId,
            basis: basis === "all" ? undefined : basis,
          }
    );
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setSharePath(result.path ?? null);
    setMessage(result.message ?? "Share link created.");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 print:max-w-none">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Results
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Permanent historical record for{" "}
            <span className="font-semibold text-foreground">
              {bundle.clubhouse.name}
            </span>
            . Boards use finalized scorecards and the shared FairCard scoring
            engine — this page does not poll live scoring.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-muted-foreground hover:bg-muted"
          >
            <Printer className="h-4 w-4" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={exportDetailCsv}
            disabled={!detail}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold text-muted-foreground hover:bg-muted disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={shareResults}
            disabled={!detail || detail.kind === "season" || pending}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50"
          >
            <Share2 className="h-4 w-4" />
            Share Results
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          label="Completed League Rounds"
          value={bundle.summary.completedLeagueRounds}
        />
        <SummaryCard
          label="Completed Tournaments"
          value={bundle.summary.completedTournaments}
        />
        <SummaryCard
          label="Recorded Scorecards"
          value={bundle.summary.recordedScorecards}
        />
        <SummaryCard
          label="Completed League Seasons"
          value={bundle.summary.completedLeagueSeasons}
        />
      </div>

      <div className="flex flex-wrap gap-2 print:hidden">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              startTransition(() => {
                const params = new URLSearchParams();
                if (t.id !== "all") params.set("tab", t.id);
                router.push(`/dashboard/results?${params.toString()}`);
              });
            }}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === t.id
                ? "bg-fairway text-white"
                : "border border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm print:hidden">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-muted-foreground">
            Year / season
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
            >
              <option value="all">All years</option>
              {bundle.filters.years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-muted-foreground">
            League
            <select
              value={leagueId}
              onChange={(e) => setLeagueId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
            >
              <option value="">All leagues</option>
              {bundle.filters.leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.seasonYear})
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-muted-foreground">
            Tournament
            <select
              value={tournamentId}
              onChange={(e) => setTournamentId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
            >
              <option value="">All tournaments</option>
              {bundle.filters.tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-muted-foreground">
            Format
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
            >
              <option value="all">All formats</option>
              {bundle.filters.formats.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-muted-foreground">
            Individual / team
            <select
              value={competitionType}
              onChange={(e) => setCompetitionType(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
            >
              <option value="all">All</option>
              <option value="individual">Individual</option>
              <option value="team">Team</option>
            </select>
          </label>
          <label className="text-sm font-medium text-muted-foreground">
            Gross / net
            <select
              value={basis}
              onChange={(e) => setBasis(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
            >
              <option value="all">All / competition default</option>
              <option value="gross">Gross</option>
              <option value="net">Net</option>
              <option value="points">Points</option>
            </select>
          </label>
          <label className="text-sm font-medium text-muted-foreground">
            From
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
            />
          </label>
          <label className="text-sm font-medium text-muted-foreground">
            To
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="min-w-0 flex-1 text-sm font-medium text-muted-foreground">
            Search
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Competition, league, or tournament name"
                className="w-full rounded-xl border border-border py-2 pl-9 pr-3 text-sm"
              />
            </div>
          </label>
          <button
            type="button"
            onClick={() => applyFilters()}
            disabled={pending}
            className="inline-flex h-10 items-center justify-center rounded-xl bg-foreground px-4 text-sm font-semibold text-background disabled:opacity-50"
          >
            Apply filters
          </button>
        </div>
      </section>

      {message ? (
        <p
          className="rounded-xl border border-border bg-muted px-4 py-3 text-sm text-foreground"
          role="status"
        >
          {message}
          {sharePath ? (
            <>
              {" "}
              <Link
                href={sharePath}
                target="_blank"
                className="font-semibold text-fairway-dark underline"
              >
                Open share link
              </Link>
            </>
          ) : null}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Completed competitions
            </h2>
          </div>
          {bundle.items.length === 0 ? (
            <div className="space-y-3 px-5 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                {query.trim()
                  ? "No competitions match your search."
                  : tab === "tournaments"
                    ? "No finalized tournaments for this clubhouse yet."
                    : tab === "seasons"
                      ? "No completed league seasons yet."
                      : tab === "leagues"
                        ? "No completed league rounds yet."
                        : "No completed competitions yet."}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Link
                  href="/dashboard/scoring"
                  className="text-sm font-semibold text-fairway-dark underline"
                >
                  Live Scoring
                </Link>
                <Link
                  href="/dashboard/standings"
                  className="text-sm font-semibold text-fairway-dark underline"
                >
                  Standings
                </Link>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {bundle.items.map((item) => {
                const active = initial.selected === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => selectItem(item)}
                      className={`flex w-full flex-col gap-1 px-4 py-3.5 text-left transition hover:bg-muted ${
                        active ? "bg-fairway-soft/40" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="font-semibold text-foreground">
                          {item.name}
                        </p>
                        <span className="shrink-0 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                          {item.designation}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {[
                          item.completedDate,
                          item.formatLabel,
                          item.weekOrRoundsLabel,
                          item.finalizationStatus,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {item.participantCount} {item.participantLabel}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
          {!detail ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Select a completed competition to view historical results,
              scorecards, and exports.
            </div>
          ) : detail.kind === "season" ? (
            <div className="space-y-4">
              <header>
                <h2 className="text-xl font-bold text-foreground">
                  {detail.leagueName}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Season {detail.seasonYear} · {detail.startDate}
                  {detail.endDate ? ` – ${detail.endDate}` : ""}
                </p>
              </header>
              <LimitationBanner text={detail.seasonPointsLimitation} />
              <LimitationBanner text={detail.championLimitation} />
              <div className="grid gap-3 sm:grid-cols-3">
                <SummaryCard
                  label="Completed weeks"
                  value={detail.completedWeeks}
                />
                <SummaryCard label="Scheduled weeks" value={detail.totalWeeks} />
                <SummaryCard
                  label="Participating golfers"
                  value={detail.participatingGolfers}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                Official season champions and place-point tables are unavailable
                until the centralized league points engine ships. Use completed
                weekly boards below for historical scorecard results.
              </p>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {detail.weeks.map((w) => (
                  <li
                    key={w.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-foreground">
                        Week {w.weekNumber}
                      </p>
                      <p className="text-xs text-muted-foreground">{w.eventDate}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">
                        {w.scorecardCount} scorecards
                      </span>
                      <button
                        type="button"
                        className="font-semibold text-fairway-dark underline"
                        onClick={() =>
                          selectItem({
                            id: `league-week:${w.id}`,
                            kind: "league_week",
                            name: `${detail.leagueName} · Week ${w.weekNumber}`,
                            designation: "League",
                            completedDate: w.eventDate,
                            formatLabel: "",
                            participantCount: w.scorecardCount,
                            participantLabel: "golfers",
                            weekOrRoundsLabel: `Week ${w.weekNumber}`,
                            winnerName: null,
                            winningScoreLabel: null,
                            finalizationStatus: "Completed week",
                            leagueId: detail.leagueId,
                            eventId: w.id,
                            seasonYear: detail.seasonYear,
                            competitionType: "individual",
                            scoringBasis: "gross",
                            formatKey: "",
                          })
                        }
                      >
                        View Results
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="space-y-4">
              <header className="space-y-1">
                <h2 className="text-xl font-bold text-foreground">
                  {detail.kind === "league_week"
                    ? `${detail.leagueName} · Week ${detail.weekNumber}`
                    : detail.name}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {detail.kind === "league_week"
                    ? `${detail.formatLabel} · ${detail.scoringBasis} · ${detail.eventDate}`
                    : `${detail.formatLabel} · ${detail.scoringBasis} · ${detail.startDate}${detail.endDate ? ` – ${detail.endDate}` : ""}`}
                </p>
                {selectedWinner.name ? (
                  <p className="text-sm font-semibold text-foreground">
                    Winner{selectedWinner.scoreLabel === "Tied" ? "s (tie)" : ""}
                    : {selectedWinner.name}
                    {selectedWinner.scoreLabel &&
                    selectedWinner.scoreLabel !== "Tied"
                      ? ` · ${selectedWinner.scoreLabel}`
                      : ""}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No winner recorded yet for this board (or no scores
                    entered).
                  </p>
                )}
              </header>

              {detail.kind === "league_week" && detail.limitation ? (
                <LimitationBanner text={detail.limitation} />
              ) : null}
              {detail.kind === "tournament" && detail.netLimitation ? (
                <LimitationBanner text={detail.netLimitation} />
              ) : null}
              <LimitationBanner text={detail.skinsLimitation} />
              <LimitationBanner text={detail.payoutsLimitation} />
              <LimitationBanner text={detail.correctionsLimitation} />

              <div className="flex flex-wrap gap-2 print:hidden">
                {detail.kind === "league_week" ? (
                  <Link
                    href={`/dashboard/scoring?league=${detail.leagueId}&event=${detail.eventId}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    View Scorecards
                  </Link>
                ) : (
                  <Link
                    href={`/dashboard/tournaments/${detail.tournamentId}?tab=results`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Tournament page
                  </Link>
                )}
                <button
                  type="button"
                  disabled
                  title="Payout calculations are not implemented"
                  className="inline-flex h-9 items-center rounded-full border border-border px-3 text-xs font-semibold text-muted-foreground"
                >
                  View Payouts (unavailable)
                </button>
              </div>

              {detail.kind === "tournament" && detail.matches.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Player A</th>
                        <th className="px-3 py-2">Player B</th>
                        <th className="px-3 py-2">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.matches.map((m) => (
                        <tr key={m.id} className="border-t border-border">
                          <td className="px-3 py-2 font-medium">{m.playerAName}</td>
                          <td className="px-3 py-2 font-medium">{m.playerBName}</td>
                          <td className="px-3 py-2">
                            {m.resultLabel ?? m.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {"rows" in detail && detail.rows.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-muted text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2">Pos</th>
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Gross</th>
                        <th className="px-3 py-2">Net</th>
                        <th className="px-3 py-2">Pts</th>
                        <th className="px-3 py-2">Thru</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.rows.map((r) => (
                        <tr key={r.id} className="border-t border-border">
                          <td className="px-3 py-2 font-semibold">
                            {r.tied ? `T${r.rank}` : r.rank}
                          </td>
                          <td className="px-3 py-2 font-medium text-foreground">
                            {r.name}
                          </td>
                          <td className="px-3 py-2">{r.grossTotal ?? "—"}</td>
                          <td className="px-3 py-2">{r.netTotal ?? "—"}</td>
                          <td className="px-3 py-2">{r.pointsTotal ?? "—"}</td>
                          <td className="px-3 py-2">
                            {r.complete ? "F" : r.holesCompleted || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : detail.kind !== "tournament" || detail.matches.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                  No historical scorecards for this competition yet.
                </p>
              ) : null}
            </div>
          )}
        </section>
      </div>

      <details className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground print:hidden">
        <summary className="cursor-pointer font-semibold text-foreground">
          Known limitations
        </summary>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          {bundle.limitations.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
