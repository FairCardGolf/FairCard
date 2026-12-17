"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import type { League } from "@/lib/leagues/types";
import {
  assignHandicapFlights,
  calculateFlightPayouts,
  wholeDollarsFloor,
} from "@/lib/leagues/payouts-engine";
import {
  calculateWeeklyPayoutsAction,
  confirmPrizePotAction,
  loadPointsSettingsAction,
  loadPrizePotAction,
  savePointsSettingsAction,
} from "@/app/dashboard/leagues/points-payout-actions";

export function LeaguePayoutsPanel({ league }: { league: League }) {
  const events = useMemo(
    () => [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number),
    [league.events]
  );
  const [seasonPot, setSeasonPot] = useState(0);
  const [weeklyBudget, setWeeklyBudget] = useState(0);
  const [teamAlloc, setTeamAlloc] = useState(0);
  const [individualAlloc, setIndividualAlloc] = useState(0);
  const [awardedToDate, setAwardedToDate] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [confirmedAt, setConfirmedAt] = useState<string | null>(null);
  const [flightCount, setFlightCount] = useState(2);
  const [place1, setPlace1] = useState(100);
  const [place2, setPlace2] = useState(50);
  const [includeUnenrolledSubs, setIncludeUnenrolledSubs] = useState(false);
  const [includeGuestSubs, setIncludeGuestSubs] = useState(false);
  const [pointsRule, setPointsRule] = useState<"strokes_only" | "extra_hole_points">(
    "strokes_only"
  );
  const [overallMatchPoint, setOverallMatchPoint] = useState(true);
  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [liveResult, setLiveResult] = useState<{
    awardedDollars: number;
    unallocatedDollars: number;
    remainingPotDollars: number;
    lines: Array<{ golferId: string; amountDollars: number; flightIndex: number }>;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [potResult, pointsResult] = await Promise.all([
        loadPrizePotAction(league.id),
        loadPointsSettingsAction(league.id, null),
      ]);
      if (cancelled) return;
      if (pointsResult.ok && pointsResult.data) {
        const settings = pointsResult.data as {
          include_unenrolled_registered_subs?: boolean;
          include_guest_subs?: boolean;
          extra_hole_points_rule?: "strokes_only" | "extra_hole_points";
          overall_match_point_enabled?: boolean;
        };
        setIncludeUnenrolledSubs(
          settings.include_unenrolled_registered_subs === true
        );
        setIncludeGuestSubs(settings.include_guest_subs === true);
        setPointsRule(settings.extra_hole_points_rule ?? "strokes_only");
        setOverallMatchPoint(settings.overall_match_point_enabled !== false);
      }
      if (!potResult.ok) return;
      const result = potResult;
      const pot = result.data as {
        total_pot_dollars: number;
        weekly_budget_dollars: number;
        team_allocation_dollars: number;
        individual_allocation_dollars: number;
        awarded_dollars: number;
        remaining_dollars: number;
        confirmed_at: string | null;
      } | null;
      if (!pot) return;
      setSeasonPot(pot.total_pot_dollars);
      setWeeklyBudget(pot.weekly_budget_dollars);
      setTeamAlloc(pot.team_allocation_dollars);
      setIndividualAlloc(pot.individual_allocation_dollars);
      setAwardedToDate(pot.awarded_dollars);
      setRemaining(pot.remaining_dollars);
      setConfirmedAt(pot.confirmed_at);
    })();
    return () => {
      cancelled = true;
    };
  }, [league.id]);

  const samplePreview = useMemo(() => {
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
      placePrizes: [place1, place2],
      flightResults,
    });
  }, [seasonPot, weeklyBudget, flightCount, awardedToDate, place1, place2]);

  const allocOk =
    wholeDollarsFloor(teamAlloc) + wholeDollarsFloor(individualAlloc) <=
    wholeDollarsFloor(seasonPot);

  function onConfirmPot() {
    setMessage(null);
    startTransition(async () => {
      const result = await confirmPrizePotAction(league.id, {
        total_pot_dollars: seasonPot,
        team_allocation_dollars: teamAlloc,
        individual_allocation_dollars: individualAlloc,
        weekly_budget_dollars: weeklyBudget,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      const pot = result.data as {
        awarded_dollars: number;
        remaining_dollars: number;
        confirmed_at: string | null;
      };
      setAwardedToDate(pot.awarded_dollars);
      setRemaining(pot.remaining_dollars);
      setConfirmedAt(pot.confirmed_at);
      setMessage("Season prize pot confirmed.");
    });
  }

  function onWeekly(finalize: boolean) {
    setMessage(null);
    if (!eventId) {
      setMessage("Select a competition week.");
      return;
    }
    startTransition(async () => {
      const result = await calculateWeeklyPayoutsAction(league.id, eventId, {
        flightCount,
        placePrizes: [place1, place2],
        finalize,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      const data = result.data as {
        awardedDollars: number;
        unallocatedDollars: number;
        remainingPotDollars: number;
        lines: Array<{
          golferId: string;
          amountDollars: number;
          flightIndex: number;
        }>;
      };
      setLiveResult(data);
      setRemaining(data.remainingPotDollars);
      if (finalize) {
        setAwardedToDate((prev) => prev + data.awardedDollars);
      }
      setMessage(result.message ?? "Done.");
    });
  }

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
            Awarded ${awardedToDate} · Remaining ${remaining}
            {confirmedAt ? ` · Confirmed ${confirmedAt.slice(0, 10)}` : ""}
          </p>
        )}
        <button
          type="button"
          disabled={pending || !allocOk}
          className="mt-3 h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
          onClick={onConfirmPot}
        >
          {pending ? "Saving…" : "Confirm season prize pot"}
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h3 className="text-base font-bold text-foreground">
          Individual flight eligibility
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Control which substitutes can earn individual flight payouts. Team
          match points always stay with the original scheduled team.
        </p>
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-border text-fairway"
              checked={includeUnenrolledSubs}
              onChange={(e) => setIncludeUnenrolledSubs(e.target.checked)}
            />
            Include registered substitutes who are not enrolled in this league
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-border text-fairway"
              checked={includeGuestSubs}
              onChange={(e) => setIncludeGuestSubs(e.target.checked)}
            />
            Include guest substitutes
          </label>
        </div>
        <button
          type="button"
          disabled={pending}
          className="mt-3 h-10 rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-50"
          onClick={() => {
            setMessage(null);
            startTransition(async () => {
              const result = await savePointsSettingsAction(league.id, {
                extra_hole_points_rule: pointsRule,
                overall_match_point_enabled: overallMatchPoint,
                include_unenrolled_registered_subs: includeUnenrolledSubs,
                include_guest_subs: includeGuestSubs,
              });
              setMessage(
                result.ok
                  ? (result.message ?? "Flight eligibility saved.")
                  : result.message
              );
            });
          }}
        >
          {pending ? "Saving…" : "Save eligibility settings"}
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h3 className="text-base font-bold text-foreground">
          Weekly handicap flights
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Combined parent-league individual payouts require every participating
          division’s week to be finalized first. Unallocated money stays in the
          prize pot.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">Week</span>
            <select
              className="h-10 w-full rounded-xl border border-border bg-background px-3"
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
            >
              {events.length === 0 ? (
                <option value="">No weeks</option>
              ) : (
                events.map((e) => (
                  <option key={e.id} value={e.id}>
                    Week {e.week_number}
                  </option>
                ))
              )}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">Flight count</span>
            <input
              type="number"
              min={1}
              max={8}
              className="h-10 w-full rounded-xl border border-border px-3"
              value={flightCount}
              onChange={(e) => setFlightCount(Number(e.target.value) || 1)}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">1st place ($)</span>
            <input
              type="number"
              min={0}
              className="h-10 w-full rounded-xl border border-border px-3"
              value={place1}
              onChange={(e) => setPlace1(Number(e.target.value) || 0)}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-muted-foreground">2nd place ($)</span>
            <input
              type="number"
              min={0}
              className="h-10 w-full rounded-xl border border-border px-3"
              value={place2}
              onChange={(e) => setPlace2(Number(e.target.value) || 0)}
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending}
            className="h-10 rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-50"
            onClick={() => onWeekly(false)}
          >
            Preview from scores
          </button>
          <button
            type="button"
            disabled={pending}
            className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => onWeekly(true)}
          >
            Finalize weekly payouts
          </button>
        </div>
        {message ? (
          <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        ) : null}

        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-4">
          <div className="rounded-xl border border-border px-3 py-2">
            <p className="text-xs text-muted-foreground">Weekly budget</p>
            <p className="font-semibold">
              $
              {liveResult
                ? weeklyBudget
                : samplePreview.weeklyBudgetDollars}
            </p>
          </div>
          <div className="rounded-xl border border-border px-3 py-2">
            <p className="text-xs text-muted-foreground">This week awarded</p>
            <p className="font-semibold">
              ${liveResult?.awardedDollars ?? samplePreview.awardedDollars}
            </p>
          </div>
          <div className="rounded-xl border border-border px-3 py-2">
            <p className="text-xs text-muted-foreground">Unallocated</p>
            <p className="font-semibold">
              $
              {liveResult?.unallocatedDollars ??
                samplePreview.unallocatedDollars}
            </p>
          </div>
          <div className="rounded-xl border border-border px-3 py-2">
            <p className="text-xs text-muted-foreground">Remaining pot</p>
            <p className="font-semibold">
              $
              {liveResult?.remainingPotDollars ??
                samplePreview.remainingPotDollars}
            </p>
          </div>
        </div>
        <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
          {(liveResult?.lines ?? samplePreview.lines).map((line) => (
            <li key={`${line.flightIndex}-${line.golferId}`}>
              Flight {line.flightIndex + 1}: {line.golferId} → ${line.amountDollars}
            </li>
          ))}
        </ul>
        {!liveResult ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Sample preview above uses placeholder golfers until you run Preview
            from scores for a finalized week.
          </p>
        ) : null}
      </div>
    </div>
  );
}
