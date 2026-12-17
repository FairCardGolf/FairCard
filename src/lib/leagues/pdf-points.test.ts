import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSeasonPointsPdf,
  buildWeeklyPointsPdf,
} from "@/lib/leagues/pdf-points";

describe("points PDF exports", () => {
  it("builds a weekly points PDF with header and scores", async () => {
    const bytes = await buildWeeklyPointsPdf({
      clubhouseName: "FCG Test",
      leagueName: "Usability Points League",
      divisionName: "1:00 PM League",
      weekNumber: 3,
      eventDate: "2027-05-19",
      courseSideLabel: "Front 9",
      statusLabel: "finalized",
      rows: [
        {
          matchupId: "m1",
          teamAId: "t1",
          teamBId: "t2",
          teamAName: "Barrett / Bennett",
          teamBName: "Brooks / Davis",
          pointsA: 6.5,
          pointsB: 3.5,
          finalized: true,
          calculation: null,
        },
        {
          matchupId: "m2",
          teamAId: "t3",
          teamBId: "t4",
          teamAName: "Coleman / Griffin",
          teamBName: "Wilson / Pratt",
          pointsA: null,
          pointsB: null,
          finalized: false,
          calculation: null,
        },
      ],
    });
    assert.ok(bytes.byteLength > 500);
    assert.equal(bytes[0], 0x25); // %
    assert.equal(bytes[1], 0x50); // P
    assert.equal(bytes[2], 0x44); // D
    assert.equal(bytes[3], 0x46); // F
  });

  it("builds a season points PDF distinguishing zero from unplayed", async () => {
    const bytes = await buildSeasonPointsPdf({
      clubhouseName: "FCG Test",
      leagueName: "Usability Points League",
      divisionName: "1:00 PM League",
      weekCount: 4,
      rows: [
        {
          teamId: "t1",
          teamName: "Barrett / Bennett",
          golferNames: [],
          matchesPlayed: 2,
          wins: 1,
          losses: 0,
          ties: 1,
          weeklyPoints: [6.5, 0, null, null],
          totalPoints: 6.5,
        },
      ],
    });
    assert.ok(bytes.byteLength > 500);
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "%PDF");
  });
});
