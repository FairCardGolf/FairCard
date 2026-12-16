import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCsv, winnerFromRows } from "@/lib/results/export";
import {
  CORRECTIONS_LIMITATION,
  PAYOUTS_LIMITATION,
  SEASON_POINTS_LIMITATION,
} from "@/lib/results/limitations";

describe("Results CSV export safety", () => {
  it("neutralizes spreadsheet formula injection", () => {
    const csv = buildCsv(
      ["Name", "Note"],
      [
        ["Jordan", "=cmd|'/c calc'!A0"],
        ["Alex", "+123"],
        ["Sam", "-2"],
        ["Pat", "@sum"],
      ]
    );
    assert.match(csv, /"'=cmd/);
    assert.match(csv, /"'\+123"/);
    assert.match(csv, /"'-2"/);
    assert.match(csv, /"'@sum"/);
  });
});

describe("Results winner helpers", () => {
  it("reports ties instead of inventing a single winner", () => {
    const result = winnerFromRows(
      [
        {
          name: "A",
          rank: 1,
          tied: true,
          grossTotal: 70,
          netTotal: null,
          pointsTotal: null,
        },
        {
          name: "B",
          rank: 1,
          tied: true,
          grossTotal: 70,
          netTotal: null,
          pointsTotal: null,
        },
      ],
      "gross"
    );
    assert.equal(result.scoreLabel, "Tied");
    assert.match(result.name ?? "", /A/);
    assert.match(result.name ?? "", /B/);
  });

  it("uses points for Stableford-style boards", () => {
    const result = winnerFromRows(
      [
        {
          name: "C",
          rank: 1,
          tied: false,
          grossTotal: 80,
          netTotal: null,
          pointsTotal: 36,
        },
      ],
      "points"
    );
    assert.equal(result.name, "C");
    assert.equal(result.scoreLabel, "36");
  });
});

describe("Results honesty guards", () => {
  it("documents unsupported season points and payouts", () => {
    assert.match(SEASON_POINTS_LIMITATION, /place-point/i);
    assert.match(PAYOUTS_LIMITATION, /never invents/i);
    assert.match(CORRECTIONS_LIMITATION, /snapshots are never rewritten/i);
  });
});
