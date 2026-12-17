import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeWeekProtection } from "@/lib/schedule/week-protection";

describe("describeWeekProtection", () => {
  it("allows draft scheduled weeks", () => {
    const p = describeWeekProtection({
      event: {
        status: "scheduled",
        competition_phase: "draft",
        started_at: null,
        finalized_at: null,
      },
    });
    assert.equal(p.editable, true);
    assert.equal(p.reason, null);
  });

  it("blocks started weeks", () => {
    const p = describeWeekProtection({
      event: {
        status: "scheduled",
        competition_phase: "in_progress",
        started_at: "2027-01-01T12:00:00Z",
        finalized_at: null,
      },
    });
    assert.equal(p.editable, false);
    assert.match(p.reason ?? "", /started/i);
  });

  it("blocks finalized weeks", () => {
    const p = describeWeekProtection({
      event: {
        status: "completed",
        competition_phase: "finalized",
        started_at: "2027-01-01T12:00:00Z",
        finalized_at: "2027-01-02T12:00:00Z",
      },
    });
    assert.equal(p.editable, false);
    assert.match(p.reason ?? "", /finalized/i);
  });

  it("blocks weeks with scorecards", () => {
    const p = describeWeekProtection({
      event: {
        status: "scheduled",
        competition_phase: null,
        started_at: null,
        finalized_at: null,
      },
      scorecardCount: 2,
    });
    assert.equal(p.editable, false);
    assert.match(p.reason ?? "", /scorecard/i);
  });
});
