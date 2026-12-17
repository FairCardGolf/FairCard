"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import type { LeagueDivision } from "@/lib/leagues/divisions";
import type { League } from "@/lib/leagues/types";
import {
  POINTS_MODE_LABELS,
  scoreCombinedTeamMatchPlay,
  type ExtraHolePointsRule,
  type HoleStrokeIndex,
} from "@/lib/leagues/points-engine";
import {
  loadPointsSettingsAction,
  savePointsSettingsAction,
} from "@/app/dashboard/leagues/points-payout-actions";

const DEMO_HOLES: HoleStrokeIndex[] = Array.from({ length: 9 }, (_, i) => ({
  holeNumber: i + 1,
  strokeIndex: i + 1,
  par: 4,
}));

export function LeaguePointsPanel({
  league,
  divisions = [],
}: {
  league: League;
  divisions?: LeagueDivision[];
}) {
  const activeDivisions = useMemo(
    () => divisions.filter((d) => !d.archived_at),
    [divisions]
  );
  const [divisionId, setDivisionId] = useState<string>("");
  const [extraRule, setExtraRule] =
    useState<ExtraHolePointsRule>("strokes_only");
  const [includeUnenrolled, setIncludeUnenrolled] = useState(false);
  const [includeGuests, setIncludeGuests] = useState(false);
  const [overallPoint, setOverallPoint] = useState(true);
  const [hcpA1, setHcpA1] = useState(8);
  const [hcpA2, setHcpA2] = useState(7);
  const [hcpB1, setHcpB1] = useState(5);
  const [hcpB2, setHcpB2] = useState(3);
  const [message, setMessage] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await loadPointsSettingsAction(
        league.id,
        divisionId || null
      );
      if (cancelled || !result.ok || !result.data) return;
      const s = result.data as {
        extra_hole_points_rule: ExtraHolePointsRule;
        overall_match_point_enabled: boolean;
        include_unenrolled_registered_subs: boolean;
        include_guest_subs: boolean;
      };
      setExtraRule(s.extra_hole_points_rule ?? "strokes_only");
      setOverallPoint(s.overall_match_point_enabled !== false);
      setIncludeUnenrolled(Boolean(s.include_unenrolled_registered_subs));
      setIncludeGuests(Boolean(s.include_guest_subs));
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [league.id, divisionId]);

  const preview = useMemo(() => {
    const teamAGross: Record<number, { golfer1: number; golfer2: number }> = {};
    const teamBGross: Record<number, { golfer1: number; golfer2: number }> = {};
    for (let h = 1; h <= 9; h += 1) {
      teamAGross[h] = { golfer1: 5, golfer2: 5 };
      teamBGross[h] = { golfer1: 4, golfer2: 4 };
    }
    return scoreCombinedTeamMatchPlay({
      teamAPlayingHandicaps: [hcpA1, hcpA2],
      teamBPlayingHandicaps: [hcpB1, hcpB2],
      holes: DEMO_HOLES,
      teamAGross,
      teamBGross,
      extraHolePointsRule: extraRule,
    });
  }, [extraRule, hcpA1, hcpA2, hcpB1, hcpB2]);

  function onSave() {
    setMessage(null);
    startTransition(async () => {
      const result = await savePointsSettingsAction(league.id, {
        division_id: divisionId || null,
        extra_hole_points_rule: extraRule,
        overall_match_point_enabled: overallPoint,
        include_unenrolled_registered_subs: includeUnenrolled,
        include_guest_subs: includeGuests,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setMessage(
        "Points rules saved. Configuration freezes when you Start Week — historical points are not recalculated."
      );
    });
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-bold text-foreground">Points</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure {league.name} match points. Mode A is the default for new
          leagues. Mode B is opt-in and is not auto-enabled for existing leagues.
          Rules freeze at Start Week.
        </p>
        {league.divisions_enabled && activeDivisions.length > 0 ? (
          <label className="mt-4 block text-sm">
            <span className="mb-1 block font-medium text-muted-foreground">
              Division scope (optional override)
            </span>
            <select
              className="h-10 rounded-xl border border-border bg-background px-3"
              value={divisionId}
              onChange={(e) => setDivisionId(e.target.value)}
            >
              <option value="">Parent league default</option>
              {activeDivisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h3 className="text-base font-bold text-foreground">
          Combined team handicap match play
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          One point per hole (ties split 0.5). One overall match point for lowest
          combined net across nine holes when enabled. Nine-hole matchups are
          worth ten total points under Mode A.
        </p>
        <label className="mt-4 block text-sm">
          <span className="mb-1 block font-medium text-muted-foreground">
            Scoring mode (handicap difference &gt; 9)
          </span>
          <select
            className="h-10 w-full max-w-xl rounded-xl border border-border bg-background px-3"
            value={extraRule}
            onChange={(e) =>
              setExtraRule(e.target.value as ExtraHolePointsRule)
            }
          >
            <option value="strokes_only">
              {POINTS_MODE_LABELS.strokes_only}
            </option>
            <option value="extra_hole_points">
              {POINTS_MODE_LABELS.extra_hole_points}
            </option>
          </select>
        </label>
        {extraRule === "extra_hole_points" ? (
          <p className="mt-2 text-xs text-amber-900">
            Mode B: N = (handicap difference − 9) hardest holes use a 2-point
            pool (winner 2; tie 1 each). Extra strokes still stack by stroke
            index. Review the calculation preview before saving.
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            Mode A: all strokes apply by stroke index (including stacked strokes
            when difference &gt; 9). Each hole remains worth one match point.
          </p>
        )}
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={overallPoint}
            onChange={(e) => setOverallPoint(e.target.checked)}
          />
          Award overall match point for lowest combined net
        </label>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h3 className="text-base font-bold text-foreground">
          Individual flight eligibility
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Defaults exclude unenrolled registered substitutes and temporary
          guests from individual payouts. All authorized substitutes still
          contribute to team matchups. Flight placement uses the actual
          golfer’s frozen handicap.
        </p>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={includeUnenrolled}
            onChange={(e) => setIncludeUnenrolled(e.target.checked)}
          />
          Include registered substitutes not enrolled in the parent league
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={includeGuests}
            onChange={(e) => setIncludeGuests(e.target.checked)}
          />
          Include temporary guest substitutes
        </label>
        <button
          type="button"
          disabled={pending || !loaded}
          className="mt-4 h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
          onClick={onSave}
        >
          {pending ? "Saving…" : "Save scoring rules"}
        </button>
        {message ? (
          <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        ) : null}
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h3 className="text-base font-bold text-foreground">
          Calculation preview
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          {[
            ["Team A golfer 1 PH", hcpA1, setHcpA1],
            ["Team A golfer 2 PH", hcpA2, setHcpA2],
            ["Team B golfer 1 PH", hcpB1, setHcpB1],
            ["Team B golfer 2 PH", hcpB2, setHcpB2],
          ].map(([label, value, setter]) => (
            <label key={String(label)} className="text-sm">
              <span className="mb-1 block text-muted-foreground">
                {String(label)}
              </span>
              <input
                type="number"
                className="h-10 w-full rounded-xl border border-border px-3"
                value={Number(value)}
                onChange={(e) =>
                  (setter as (n: number) => void)(Number(e.target.value) || 0)
                }
              />
            </label>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Combined A {preview.combinedHandicapA} vs B {preview.combinedHandicapB}{" "}
          (diff {preview.handicapDifference}). Sample gross 5/5 vs 4/4 each hole.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full text-left text-xs">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="px-2 py-1">Hole</th>
                <th className="px-2 py-1">SI</th>
                <th className="px-2 py-1">Str A/B</th>
                <th className="px-2 py-1">Adj A/B</th>
                <th className="px-2 py-1">Pool</th>
                <th className="px-2 py-1">Pts A/B</th>
              </tr>
            </thead>
            <tbody>
              {preview.holes.map((h) => (
                <tr key={h.holeNumber} className="border-b border-border">
                  <td className="px-2 py-1">{h.holeNumber}</td>
                  <td className="px-2 py-1">{h.strokeIndex}</td>
                  <td className="px-2 py-1">
                    {h.strokesToA}/{h.strokesToB}
                  </td>
                  <td className="px-2 py-1">
                    {h.teamAAdjusted}/{h.teamBAdjusted}
                  </td>
                  <td className="px-2 py-1">{h.pointPool}</td>
                  <td className="px-2 py-1">
                    {h.pointsA}/{h.pointsB}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm font-semibold text-foreground">
          Hole points {preview.holePointsA}–{preview.holePointsB} · Overall{" "}
          {preview.overallPointsA}–{preview.overallPointsB} · Final{" "}
          {preview.totalPointsA}–{preview.totalPointsB}
        </p>
      </div>
    </div>
  );
}
