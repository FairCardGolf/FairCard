import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatGolferInitialLastName,
  formatMatchupLine,
  formatPartnershipLine,
  formatTeeSheetRow,
} from "@/lib/schedule/display-names";

describe("schedule display names", () => {
  it("formats first initial and last name", () => {
    assert.equal(
      formatGolferInitialLastName({ first_name: "Alex", last_name: "Smith" }),
      "A. Smith"
    );
  });

  it("appends (SUB) for substitutes", () => {
    assert.equal(
      formatGolferInitialLastName(
        { first_name: "David", last_name: "Anderson" },
        { isSubstitute: true }
      ),
      "D. Anderson (SUB)"
    );
  });

  it("joins partnership golfers with slash", () => {
    assert.equal(
      formatPartnershipLine([
        { first_name: "Alex", last_name: "Smith" },
        { first_name: "John", last_name: "Johnson" },
      ]),
      "A. Smith / J. Johnson"
    );
  });

  it("formats matchups with VS. and BYE", () => {
    assert.equal(
      formatTeeSheetRow({
        teeTime: "5:00 PM",
        sideA: [
          { first_name: "Alex", last_name: "Smith" },
          { first_name: "John", last_name: "Johnson" },
        ],
        sideB: [
          { first_name: "Mike", last_name: "Miller" },
          { first_name: "Bob", last_name: "Anderson" },
        ],
      }),
      "5:00 PM    A. Smith / J. Johnson    VS.    M. Miller / B. Anderson"
    );

    assert.equal(
      formatTeeSheetRow({
        teeTime: "5:21 PM",
        sideA: [],
        sideB: [
          { first_name: "Ben", last_name: "Moore" },
          { first_name: "Jim", last_name: "Jackson" },
        ],
        isBye: true,
      }),
      "5:21 PM    BYE    VS.    B. Moore / J. Jackson"
    );
  });

  it("formatMatchupLine uses VS.", () => {
    const line = formatMatchupLine({
      sideA: [{ first_name: "R", last_name: "Wilson" }],
      sideB: [{ first_name: "T", last_name: "Davis" }],
    });
    assert.match(line, /VS\./);
  });
});
