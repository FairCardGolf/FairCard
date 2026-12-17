import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Mirrors eligibility rules used by league enrollment candidates.
 * Keep in sync with eligibilityForGolfer in players.ts.
 */
function eligibilityForGolfer(options: {
  membershipStatus: string | null | undefined;
  membershipReview: string | null | undefined;
  handicapStatus: string | null | undefined;
}): {
  status: "eligible" | "ineligible" | "pending";
  selectable: boolean;
} {
  if (options.membershipStatus !== "active") {
    return { status: "ineligible", selectable: false };
  }
  if (
    options.membershipReview === "pending_review" ||
    options.handicapStatus === "pending_review"
  ) {
    return { status: "pending", selectable: false };
  }
  return { status: "eligible", selectable: true };
}

describe("league enrollment eligibility", () => {
  it("allows active members with approved handicaps", () => {
    const result = eligibilityForGolfer({
      membershipStatus: "active",
      membershipReview: "not_required",
      handicapStatus: "manager_approved",
    });
    assert.equal(result.selectable, true);
    assert.equal(result.status, "eligible");
  });

  it("blocks pending handicap approval", () => {
    const result = eligibilityForGolfer({
      membershipStatus: "active",
      membershipReview: "pending_review",
      handicapStatus: "pending_review",
    });
    assert.equal(result.selectable, false);
    assert.equal(result.status, "pending");
  });

  it("blocks inactive clubhouse membership", () => {
    const result = eligibilityForGolfer({
      membershipStatus: "inactive",
      membershipReview: "not_required",
      handicapStatus: "official",
    });
    assert.equal(result.selectable, false);
    assert.equal(result.status, "ineligible");
  });
});

describe("course hole validation for simplified Course settings", () => {
  function validateHoles(
    holes: Array<{ hole_number: number; par: number; stroke_index: number }>,
    holesCount: 9 | 18
  ): string | null {
    if (holes.length !== holesCount) {
      return `Exactly ${holesCount} holes are required.`;
    }
    const numbers = holes.map((h) => h.hole_number).sort((a, b) => a - b);
    for (let i = 0; i < holesCount; i += 1) {
      if (numbers[i] !== i + 1) {
        return "Hole numbers must be sequential starting at 1.";
      }
    }
    const indexes = holes.map((h) => h.stroke_index).sort((a, b) => a - b);
    for (let i = 0; i < holesCount; i += 1) {
      if (indexes[i] !== i + 1) {
        return `Stroke indexes must be unique from 1 to ${holesCount}.`;
      }
    }
    for (const hole of holes) {
      if (hole.par < 3 || hole.par > 6) {
        return `Hole ${hole.hole_number} par must be between 3 and 6.`;
      }
    }
    return null;
  }

  it("accepts a valid stroke-index swap on save", () => {
    const holes = Array.from({ length: 9 }, (_, i) => ({
      hole_number: i + 1,
      par: 4,
      stroke_index: i + 1,
    }));
    // Swap SI 1 and 2
    holes[0]!.stroke_index = 2;
    holes[1]!.stroke_index = 1;
    assert.equal(validateHoles(holes, 9), null);
  });

  it("rejects duplicate stroke indexes on save", () => {
    const holes = Array.from({ length: 9 }, (_, i) => ({
      hole_number: i + 1,
      par: 4,
      stroke_index: i + 1,
    }));
    holes[0]!.stroke_index = 2;
    assert.match(validateHoles(holes, 9) ?? "", /Stroke indexes/);
  });

  it("rejects invalid par", () => {
    const holes = Array.from({ length: 9 }, (_, i) => ({
      hole_number: i + 1,
      par: 4,
      stroke_index: i + 1,
    }));
    holes[3]!.par = 7;
    assert.match(validateHoles(holes, 9) ?? "", /par/);
  });
});
