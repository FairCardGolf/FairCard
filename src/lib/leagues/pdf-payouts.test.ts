import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildPrizeFundSummaryPdf,
  buildWeeklyCombinedResultsPdf,
  buildWeeklyIndividualPayoutsPdf,
  buildWeeklyTeamPayoutsPdf,
} from "@/lib/leagues/pdf-payouts";

describe("payout PDF exports", () => {
  it("builds a weekly individual payouts PDF", async () => {
    const bytes = await buildWeeklyIndividualPayoutsPdf({
      clubhouseName: "FCG Test",
      leagueName: "Wednesday Men",
      weekNumber: 1,
      eventDate: "2026-04-01",
      startingFund: 4000,
      weeklyBudget: 400,
      awarded: 392,
      retained: 8,
      remainingFund: 3608,
      rows: [
        {
          position: 1,
          flightLabel: "Flight 1",
          golferName: "Nick Kellen",
          handicap: 7.84,
          gross: 41,
          net: 33.16,
          prizeDollars: 40,
        },
      ],
    });
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "%PDF");
    assert.ok(bytes.length > 400);
  });

  it("builds a weekly team payouts PDF", async () => {
    const bytes = await buildWeeklyTeamPayoutsPdf({
      clubhouseName: "FCG Test",
      leagueName: "Wednesday Men",
      weekNumber: 1,
      eventDate: "2026-04-01",
      scopeLabel: "1:00 PM Division",
      rows: [
        {
          position: 1,
          divisionName: "1:00 PM",
          teamLabel: "Nick / Tony",
          combinedGross: 80,
          combinedHandicap: 13.09,
          combinedNet: 66.91,
          prizeDollars: 50,
        },
      ],
    });
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "%PDF");
  });

  it("builds a combined weekly results PDF with flights, teams, and fund summary", async () => {
    const bytes = await buildWeeklyCombinedResultsPdf({
      clubhouseName: "FCG Test",
      leagueName: "Wednesday Men",
      seasonYear: 2026,
      weekNumber: 1,
      eventDate: "2026-04-01",
      startingFund: 4000,
      weeklyBudget: 400,
      individualAwarded: 200,
      teamAwarded: 192,
      weeklyUnallocated: 8,
      remainingSeasonFund: 3608,
      individualRows: [
        {
          flightNumber: 1,
          handicapRange: "0.0–7.8",
          position: 1,
          golferName: "Nick Kellen",
          gross: 41,
          handicap: 7.84,
          net: 33.16,
          prizeDollars: 40,
        },
      ],
      teamRows: [
        {
          divisionName: "1:00 PM",
          position: 1,
          partnershipLabel: "Nick / Tony",
          substituteNote: "Frank substituted for Tony",
          combinedGross: 80,
          combinedHandicap: 13.09,
          combinedNet: 66.91,
          teamPrizeDollars: 40,
          memberShareLabels: ["Nick $20", "Tony $20"],
        },
      ],
    });
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "%PDF");
    assert.ok(bytes.length > 800);
  });

  it("builds a prize fund summary PDF", async () => {
    const bytes = await buildPrizeFundSummaryPdf({
      clubhouseName: "FCG Test",
      leagueName: "Wednesday Men",
      seasonYear: 2026,
      startingFund: 4000,
      weeklyBudget: 400,
      awarded: 786,
      remaining: 3214,
      retained: 14,
      weeks: [
        {
          weekNumber: 1,
          eventDate: "2026-04-01",
          budget: 400,
          awarded: 392,
          retained: 8,
        },
        {
          weekNumber: 2,
          eventDate: "2026-04-08",
          budget: 400,
          awarded: 394,
          retained: 6,
        },
      ],
    });
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "%PDF");
  });
});
