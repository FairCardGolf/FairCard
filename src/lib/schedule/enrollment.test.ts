import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  golferIsActivelyEnrolled,
  unenrolledScheduleMembers,
} from "@/lib/schedule/enrollment";

const enrolledTeam = {
  team_number: 1,
  partnership_name: "Barrett / Bennett",
  members: [
    { id: "g1", first_name: "Kenneth", last_name: "Barrett" },
    { id: "g2", first_name: "Joseph", last_name: "Bennett" },
  ],
};

const mixedTeam = {
  team_number: 3,
  partnership_name: "Foster / Griffin",
  members: [
    { id: "g3", first_name: "Richard", last_name: "Foster" },
    { id: "g4", first_name: "Thomas", last_name: "Griffin" },
  ],
};

describe("league schedule enrollment", () => {
  it("allows partnerships whose members are all actively enrolled", () => {
    assert.deepEqual(
      unenrolledScheduleMembers([enrolledTeam], ["g1", "g2"]),
      []
    );
  });

  it("blocks a partnership that includes golfers who are not enrolled", () => {
    const messages = unenrolledScheduleMembers(
      [enrolledTeam, mixedTeam],
      ["g1", "g2"]
    );
    assert.equal(messages.length, 1);
    assert.match(messages[0], /Richard Foster/);
    assert.match(messages[0], /Thomas Griffin/);
    assert.match(
      messages[0],
      /This partnership contains golfers who are not enrolled in this league/
    );
    assert.match(messages[0], /#3/);
  });

  it("does not treat clubhouse presence as league enrollment", () => {
    assert.equal(golferIsActivelyEnrolled("g3", ["g1", "g2"]), false);
    assert.equal(golferIsActivelyEnrolled("g1", ["g1", "g2"]), true);
  });
});
