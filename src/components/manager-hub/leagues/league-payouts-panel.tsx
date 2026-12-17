"use client";

import { useMemo, useState } from "react";
import type { League } from "@/lib/leagues/types";
import {
  assignHandicapFlights,
  calculateFlightPayouts,
  wholeDollarsFloor,
} from "@/lib/leagues/payouts-engine";

export function LeaguePayoutsPanel({ league }: { league: League }) {
  const [seasonPot, setSeasonPot] = useState(4000);
  const [weeklyBudget, setWeeklyBudget] = useState(400);
  const [teamAlloc, setTeamAlloc] = useState(2000);
  const [individualAlloc, setIndividualAlloc] = useState(2000);
  const [flightCount, setFlightCount] = useState(2);
  const [awardedToDate, setAwardedToDate] = useState(0);

  const preview = useMemo(() => {
    const sample = [
      { id: "g1", frozenHandicap: 3 },
      { id: "g2", frozenHandicap: 5 },
      { id: "g3", frozenHandicap: 8 },
      { id: "g4", frozenHandicap: 10 },
      { id: "g5", frozenHandicap: 12 },
      { id: "g6", frozenHandicap: 14 },
    ];
    const flights = assignHandicapFlights(sample, flightCount);
    const flightResults = flights.map((f) => ({
      flightIndex: f.flightIndex,
      orderedGroups: f.golferIds.length
        ? [[f.golferIds[0]], f.golferIds.slice(1, 2)]
        : [],
    }));
    return calculateFlightPayouts({
      seasonPotDollars: seasonPot,
      alreadyAwardedDollars: awardedToDate,
      weeklyBudgetDollars: weeklyBudget,
      flights,
      placePrizes: [100, 50],
      flightResults,
    });
  }, [seasonPot, weeklyBudget, flightCount, awardedToDate]);

  const allocOk =
    wholeDollarsFloor(teamAlloc) + wholeDollarsFloor(individualAlloc) <=
    wholeDollarsFloor(seasonPot);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-bold text-foreground">Payouts</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Track season prize pots and weekly individual flight payouts for{" "}
          {league.name}. Whole-dollar amounts only (always round down). No
          payment processing — calculation and record-keeping only.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h3 className="text-base font-bold text-foreground">Season prize pot</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">Total pot ($)</span>
            <input
              type="number"
              min={0}
              className="h-10 w-full rounded-xl border border-border px-3"
              value={seasonPot}
              onChange={(e) => setSeasonPot(Number(e.target.value) || 0)}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">
              Weekly budget ($)
            </span>
            <input
              type="number"
              min={0}
              className="h-10 w-full rounded-xl border border-border px-3"
              value={weeklyBudget}
              onChange={(e) => setWeeklyBudget(Number(e.target.value) || 0)}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">
              Team prizes ($)
            </span>
            <input
              type="number"
              min={0}
              className="h-10 w-full rounded-xl border border-border px-3"
              value={teamAlloc}
              onChange={(e) => setTeamAlloc(Number(e.target.value) || 0)}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">
              Individual prizes ($)
            </span>
            <input
              type="number"
              min={0}
              className="h-10 w-full rounded-xl border border-border px-3"
              value={individualAlloc}
              onChange={(e) => setIndividualAlloc(Number(e.target.value) || 0)}
            />
          </label>
        </div>
        {!allocOk ? (
          <p className="mt-2 text-sm text-rose-700">
            Team + individual allocations cannot exceed the season pot.
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            Weekly budgets stay fixed for the season — earlier unawarded money
            is not automatically redistributed into later weeks.
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h3 className="text-base font-bold text-foreground">
          Weekly handicap flights
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Individual weekly competitions can include eligible golfers across all
          divisions. Flights are rebuilt each week from frozen handicaps and
          preserved after finalize.
        </p>
        <label className="mt-3 block text-sm">
          <span className="mb-1 block text-muted-foreground">Flight count</span>
          <input
            type="number"
            min={1}
            max={8}
            className="h-10 w-24 rounded-xl border border-border px-3"
            value={flightCount}
            onChange={(e) => setFlightCount(Number(e.target.value) || 1)}
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="mb-1 block text-muted-foreground">
            Awarded to date ($)
          </span>
          <input
            type="number"
            min={0}
            className="h-10 w-32 rounded-xl border border-border px-3"
            value={awardedToDate}
            onChange={(e) => setAwardedToDate(Number(e.target.value) || 0)}
          />
        </label>

        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-4">
          <div className="rounded-xl border border-border px-3 py-2">
            <p className="text-xs text-muted-foreground">Weekly budget</p>
            <p className="font-semibold">${preview.weeklyBudgetDollars}</p>
          </div>
          <div className="rounded-xl border border-border px-3 py-2">
            <p className="text-xs text-muted-foreground">Total awarded</p>
            <p className="font-semibold">${preview.awardedDollars}</p>
          </div>
          <div className="rounded-xl border border-border px-3 py-2">
            <p className="text-xs text-muted-foreground">Unallocated</p>
            <p className="font-semibold">${preview.unallocatedDollars}</p>
          </div>
          <div className="rounded-xl border border-border px-3 py-2">
            <p className="text-xs text-muted-foreground">Remaining pot</p>
            <p className="font-semibold">${preview.remainingPotDollars}</p>
          </div>
        </div>
        <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
          {preview.lines.map((line) => (
            <li key={`${line.flightIndex}-${line.golferId}`}>
              Flight {line.flightIndex + 1}: {line.golferId} → ${line.amountDollars}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
