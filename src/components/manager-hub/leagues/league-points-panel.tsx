"use client";

import { useMemo, useState } from "react";
import type { LeagueDivision } from "@/lib/leagues/divisions";
import type { League } from "@/lib/leagues/types";
import {
  scoreCombinedTeamMatchPlay,
  type ExtraHolePointsRule,
  type HoleStrokeIndex,
} from "@/lib/leagues/points-engine";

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
  const [divisionId, setDivisionId] = useState(activeDivisions[0]?.id ?? "");
  const [extraRule, setExtraRule] =
    useState<ExtraHolePointsRule>("extra_hole_points");
  const [hcpA1, setHcpA1] = useState(8);
  const [hcpA2, setHcpA2] = useState(7);
  const [hcpB1, setHcpB1] = useState(5);
  const [hcpB2, setHcpB2] = useState(3);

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

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-bold text-foreground">Points</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure {league.name} match points. Formats are optional — courses
          are not forced into one competition style.
        </p>
        {league.divisions_enabled && activeDivisions.length > 0 ? (
          <label className="mt-4 block text-sm">
            <span className="mb-1 block font-medium text-muted-foreground">
              Division
            </span>
            <select
              className="h-10 rounded-xl border border-border bg-background px-3"
              value={divisionId}
              onChange={(e) => setDivisionId(e.target.value)}
            >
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
          combined net across nine holes. When handicap difference exceeds nine,
          choose whether extra strokes alone apply, or also double the point pool
          on the hardest applicable holes.
        </p>
        <label className="mt-4 block text-sm">
          <span className="mb-1 block font-medium text-muted-foreground">
            Extra allocation rule (difference &gt; 9)
          </span>
          <select
            className="h-10 w-full max-w-xl rounded-xl border border-border bg-background px-3"
            value={extraRule}
            onChange={(e) =>
              setExtraRule(e.target.value as ExtraHolePointsRule)
            }
          >
            <option value="extra_hole_points">
              Extra strokes + extra hole points on hardest holes
            </option>
            <option value="strokes_only">
              Extra strokes only (still one point per hole)
            </option>
          </select>
        </label>
        <p className="mt-2 text-xs text-muted-foreground">
          Receiving two handicap strokes does not automatically mean two match
          points unless the extra hole-points rule is selected.
        </p>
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
