"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import type { League } from "@/lib/leagues/types";
import {
  calculateWeeklyPayoutsAction,
  calculateWeeklyTeamPayoutsAction,
  distributeRemainingPrizeFundAction,
  listPrizeFundDistributionsAction,
  loadPrizePotAction,
} from "@/app/dashboard/leagues/points-payout-actions";

type PotSummary = {
  total_pot_dollars: number;
  weekly_budget_dollars: number;
  team_allocation_dollars: number;
  individual_allocation_dollars: number;
  awarded_dollars: number;
  remaining_dollars: number;
  retained_dollars?: number;
  individual_flight_count?: number | null;
  individual_place_prizes?: number[];
  team_place_prizes?: number[];
  team_payout_scope?: "division" | "league";
  confirmed_at: string | null;
};

type DistributionRow = {
  id: string;
  amount_dollars: number;
  reason: string;
  recipient_golfer_id: string | null;
  recipient_league_team_id: string | null;
  created_at: string;
};

type ViewTab = "individual" | "team" | "history";

export function LeaguePayoutsPanel({ league }: { league: League }) {
  const events = useMemo(
    () =>
      [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number),
    [league.events]
  );
  const [pot, setPot] = useState<PotSummary | null>(null);
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [view, setView] = useState<ViewTab>("individual");
  const [liveResult, setLiveResult] = useState<{
    awardedDollars: number;
    unallocatedDollars: number;
    remainingPotDollars: number;
    lines: Array<{ golferId: string; amountDollars: number; flightIndex: number }>;
  } | null>(null);
  const [teamResult, setTeamResult] = useState<{
    awardedDollars: number;
    unallocatedDollars: number;
    remainingPotDollars: number;
    teams: Array<{
      leagueTeamId: string;
      label: string;
      combinedGross: number;
      combinedHandicap: number;
      combinedNet: number;
    }>;
    lines: Array<{
      leagueTeamId: string;
      amountDollars: number;
      position: number;
      partnershipLabel?: string;
      hadSubstitute?: boolean;
      attribution?: {
        memberShares: Array<{
          displayName: string;
          amountDollars: number;
        }>;
        substituteNotes: string[];
      };
    }>;
  } | null>(null);
  const [distributions, setDistributions] = useState<DistributionRow[]>([]);
  const [eosAmount, setEosAmount] = useState("");
  const [eosReason, setEosReason] = useState("");
  const [eosGolferId, setEosGolferId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function refreshPotAndHistory() {
    startTransition(async () => {
      const potResult = await loadPrizePotAction(league.id);
      if (potResult.ok) setPot((potResult.data as PotSummary | null) ?? null);
      const hist = await listPrizeFundDistributionsAction(league.id);
      if (hist.ok && Array.isArray(hist.data)) {
        setDistributions(hist.data as DistributionRow[]);
      }
    });
  }

  useEffect(() => {
    refreshPotAndHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league.id]);

  function placePrizes() {
    return pot?.individual_place_prizes?.length
      ? pot.individual_place_prizes
      : [40, 30, 20, 10];
  }

  function teamPlacePrizes() {
    return pot?.team_place_prizes?.length
      ? pot.team_place_prizes
      : placePrizes();
  }

  function calculate(finalize: boolean) {
    if (!eventId) {
      setMessage("Select a week.");
      return;
    }
    startTransition(async () => {
      const result = await calculateWeeklyPayoutsAction(league.id, eventId, {
        flightCount: Math.max(1, pot?.individual_flight_count ?? 4),
        placePrizes: placePrizes(),
        finalize,
      });
      if (!result.ok) {
        setMessage(result.message);
        setLiveResult(null);
        return;
      }
      const data = result.data as NonNullable<typeof liveResult>;
      setLiveResult(data);
      setMessage(
        finalize
          ? `Finalized individual allocations: $${data.awardedDollars} calculated, $${data.unallocatedDollars} unallocated.`
          : `Provisional individual allocations: $${data.awardedDollars}.`
      );
      const potResult = await loadPrizePotAction(league.id);
      if (potResult.ok) setPot((potResult.data as PotSummary | null) ?? null);
    });
  }

  function calculateTeam(finalize: boolean) {
    if (!eventId) {
      setMessage("Select a week.");
      return;
    }
    startTransition(async () => {
      const result = await calculateWeeklyTeamPayoutsAction(league.id, eventId, {
        placePrizes: teamPlacePrizes(),
        scope: pot?.team_payout_scope ?? "division",
        finalize,
      });
      if (!result.ok) {
        setMessage(result.message);
        setTeamResult(null);
        return;
      }
      const data = result.data as NonNullable<typeof teamResult>;
      setTeamResult(data);
      setMessage(
        finalize
          ? `Finalized team allocations: $${data.awardedDollars} to original partnerships (substitutes do not share team prizes).`
          : `Provisional team allocations: $${data.awardedDollars} across ${data.teams.length} teams.`
      );
      const potResult = await loadPrizePotAction(league.id);
      if (potResult.ok) setPot((potResult.data as PotSummary | null) ?? null);
    });
  }

  function distributeEos() {
    const amount = Math.floor(Number(eosAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage("Enter a positive whole-dollar amount.");
      return;
    }
    if (!eosReason.trim() || !eosGolferId.trim()) {
      setMessage("Recipient and reason are required.");
      return;
    }
    if (
      !window.confirm(
        `Record a $${amount} end-of-season allocation calculation for golfer ${eosGolferId}? FairCard does not transfer money — the clubhouse distributes funds.`
      )
    ) {
      return;
    }
    startTransition(async () => {
      const result = await distributeRemainingPrizeFundAction(league.id, {
        amountDollars: amount,
        reason: eosReason,
        recipientGolferId: eosGolferId.trim(),
      });
      setMessage(result.message ?? (result.ok ? "Recorded." : "Failed."));
      if (result.ok) {
        setEosAmount("");
        setEosReason("");
        refreshPotAndHistory();
      }
    });
  }

  const retained = pot?.retained_dollars ?? 0;
  const selectedWeek = events.find((e) => e.id === eventId);
  const resultsPdfHref = eventId
    ? `/api/leagues/${league.id}/payouts/weekly-results-pdf?eventId=${encodeURIComponent(eventId)}`
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-foreground">Payouts</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Competition results and calculated prize allocations. FairCard does
            not collect fees or pay golfers — the clubhouse holds and distributes
            prize money. Configure the prize fund in{" "}
            <Link
              href={`/dashboard/leagues/${league.id}/edit`}
              className="font-medium text-fairway-dark underline"
            >
              League Settings
            </Link>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {resultsPdfHref ? (
            <>
              <a
                href={resultsPdfHref}
                className="rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white"
              >
                Download weekly results PDF
              </a>
              <button
                type="button"
                className="rounded-xl border border-border px-3 py-2 text-sm font-semibold hover:bg-muted"
                onClick={() => window.open(resultsPdfHref, "_blank")}
              >
                Print
              </button>
            </>
          ) : null}
          <a
            href={`/api/leagues/${league.id}/payouts/prize-fund-pdf`}
            className="rounded-xl border border-border px-3 py-2 text-sm font-semibold hover:bg-muted"
          >
            Season fund PDF
          </a>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard
          label="Starting prize fund"
          value={pot ? `$${pot.total_pot_dollars}` : "—"}
        />
        <SummaryCard
          label="Fixed weekly budget"
          value={pot ? `$${pot.weekly_budget_dollars}` : "—"}
        />
        <SummaryCard
          label="Total awarded"
          value={pot ? `$${pot.awarded_dollars}` : "—"}
        />
        <SummaryCard
          label="Remaining (calculated)"
          value={pot ? `$${pot.remaining_dollars}` : "—"}
        />
        <SummaryCard
          label="Unallocated / retained"
          value={pot ? `$${retained}` : "—"}
        />
      </div>

      {!pot?.confirmed_at ? (
        <p className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Confirm the season prize fund in League Settings before finalizing
          weekly allocation calculations.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["individual", "Individual Flights"],
            ["team", "Team Results"],
            ["history", "History"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            className={`rounded-xl px-3 py-2 text-sm font-semibold ${
              view === id
                ? "bg-fairway text-white"
                : "border border-border text-foreground hover:bg-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          Week
          <select
            className="mt-1 block rounded-xl border border-border bg-background px-3 py-2"
            value={eventId}
            onChange={(e) => {
              setEventId(e.target.value);
              setLiveResult(null);
              setTeamResult(null);
            }}
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                Week {e.week_number} · {e.event_date}
              </option>
            ))}
          </select>
        </label>
        {view === "individual" ? (
          <>
            <button
              type="button"
              disabled={pending || !eventId}
              onClick={() => calculate(false)}
              className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
            >
              Calculate provisional
            </button>
            <button
              type="button"
              disabled={pending || !eventId || !pot?.confirmed_at}
              onClick={() => calculate(true)}
              className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              Finalize allocations
            </button>
          </>
        ) : null}
        {view === "team" ? (
          <>
            <button
              type="button"
              disabled={pending || !eventId}
              onClick={() => calculateTeam(false)}
              className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
            >
              Calculate team provisional
            </button>
            <button
              type="button"
              disabled={pending || !eventId || !pot?.confirmed_at}
              onClick={() => calculateTeam(true)}
              className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              Finalize team allocations
            </button>
          </>
        ) : null}
      </div>

      {message ? (
        <p className="whitespace-pre-line rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">
          {message}
        </p>
      ) : null}

      {view === "individual" ? (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Flight</th>
                <th className="px-3 py-2">Golfer ID</th>
                <th className="px-3 py-2">Prize</th>
              </tr>
            </thead>
            <tbody>
              {!liveResult || liveResult.lines.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-8 text-center text-muted-foreground"
                  >
                    No individual flight results yet
                    {selectedWeek
                      ? ` for Week ${selectedWeek.week_number}`
                      : ""}
                    . Calculate after scorecards are in and the week is
                    finalized. Download the weekly results PDF for the printable
                    report.
                  </td>
                </tr>
              ) : (
                liveResult.lines.map((line) => (
                  <tr
                    key={`${line.flightIndex}-${line.golferId}`}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-3 py-2">Flight {line.flightIndex + 1}</td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {line.golferId}
                    </td>
                    <td className="px-3 py-2 font-semibold">
                      ${line.amountDollars}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {view === "team" ? (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Pos</th>
                <th className="px-3 py-2">Partnership</th>
                <th className="px-3 py-2">Gross</th>
                <th className="px-3 py-2">HCP</th>
                <th className="px-3 py-2">Net</th>
                <th className="px-3 py-2">Team prize</th>
                <th className="px-3 py-2">Attribution</th>
              </tr>
            </thead>
            <tbody>
              {!teamResult || teamResult.teams.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-8 text-center text-muted-foreground"
                  >
                    Team results rank by combined net using actual scores and
                    decimal payout handicaps. Prizes always belong to the
                    original partnership (Team ID) — substitutes do not share.
                  </td>
                </tr>
              ) : (
                teamResult.teams
                  .slice()
                  .sort((a, b) => a.combinedNet - b.combinedNet)
                  .map((team) => {
                    const line = teamResult.lines.find(
                      (l) => l.leagueTeamId === team.leagueTeamId
                    );
                    const shares = line?.attribution?.memberShares ?? [];
                    const subs = line?.attribution?.substituteNotes ?? [];
                    return (
                      <tr
                        key={team.leagueTeamId}
                        className="border-b border-border last:border-0"
                      >
                        <td className="px-3 py-2">{line?.position ?? "—"}</td>
                        <td className="px-3 py-2 font-medium">
                          {line?.partnershipLabel ?? team.label}
                          {line?.hadSubstitute ? (
                            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                              {subs[0] ?? "Substitute played"}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">{team.combinedGross}</td>
                        <td className="px-3 py-2">
                          {team.combinedHandicap.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 font-semibold">
                          {team.combinedNet.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 font-semibold">
                          ${line?.amountDollars ?? 0}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {shares.length
                            ? shares
                                .map((s) => `${s.displayName} $${s.amountDollars}`)
                                .join(" · ")
                            : "—"}
                        </td>
                      </tr>
                    );
                  })
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {view === "history" ? (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">When</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Recipient</th>
                  <th className="px-3 py-2">Reason</th>
                </tr>
              </thead>
              <tbody>
                {distributions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-3 py-8 text-center text-muted-foreground"
                    >
                      No end-of-season allocation records yet. These are
                      calculation records only — the clubhouse pays recipients.
                    </td>
                  </tr>
                ) : (
                  distributions.map((d) => (
                    <tr
                      key={d.id}
                      className="border-b border-border last:border-0"
                    >
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {new Date(d.created_at).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 font-semibold">
                        ${d.amount_dollars}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">
                        {d.recipient_golfer_id ??
                          d.recipient_league_team_id ??
                          "—"}
                      </td>
                      <td className="px-3 py-2">{d.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border border-border p-4">
            <h3 className="text-sm font-bold text-foreground">
              End-of-season allocation record
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Optional calculated allocation of remaining unallocated funds.
              Does not transfer money. Available: $
              {pot?.remaining_dollars ?? 0}.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="text-sm">
                Amount ($)
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2"
                  value={eosAmount}
                  onChange={(e) => setEosAmount(e.target.value)}
                />
              </label>
              <label className="text-sm sm:col-span-2">
                Recipient golfer ID
                <input
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs"
                  value={eosGolferId}
                  onChange={(e) => setEosGolferId(e.target.value)}
                />
              </label>
              <label className="text-sm sm:col-span-3">
                Reason
                <input
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2"
                  value={eosReason}
                  onChange={(e) => setEosReason(e.target.value)}
                />
              </label>
            </div>
            <button
              type="button"
              disabled={pending || !pot?.confirmed_at}
              onClick={distributeEos}
              className="mt-3 h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
            >
              Record allocation
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-3 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold text-foreground">{value}</p>
    </div>
  );
}
