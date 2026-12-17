import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeUnassignedGolferIds } from "@/lib/schedule/unassigned";
import type { WeekScheduleView } from "@/lib/schedule/types";

function week(over: Partial<WeekScheduleView> = {}): WeekScheduleView {
  return {
    event_id: "e1",
    week_number: 1,
    event_date: "2027-06-16",
    start_time: "17:00",
    holes: 18,
    course_side: "full_course",
    status: "scheduled",
    schedule_revision: 1,
    matchups: [
      {
        id: "m1",
        league_id: "l1",
        league_event_id: "e1",
        pairing_id: null,
        session_index: 0,
        slot_index: 1,
        tee_time: "17:00",
        partnership_a_id: "p1",
        partnership_b_id: "p2",
        division_id: null,
        team_a_id: null,
        team_b_id: null,
        is_bye: false,
        label: "1-2",
        participants: [
          {
            id: "pt1",
            matchup_id: "m1",
            league_event_id: "e1",
            side: "a",
            partnership_id: "p1",
            original_golfer_id: "g1",
            actual_golfer_id: "g1",
            guest_golfer_id: null,
            is_substitute: false,
            replaced_golfer_id: null,
            handicap_snapshot: null,
            first_name: "Jon",
            last_name: "Mitchell",
          },
          {
            id: "pt2",
            matchup_id: "m1",
            league_event_id: "e1",
            side: "b",
            partnership_id: "p2",
            original_golfer_id: "g2",
            actual_golfer_id: "g2",
            guest_golfer_id: null,
            is_substitute: false,
            replaced_golfer_id: null,
            handicap_snapshot: null,
            first_name: "Max",
            last_name: "Turner",
          },
        ],
      },
    ],
    ...over,
  };
}

describe("schedule week editor helpers", () => {
  it("lists enrolled golfers not on the weekly tee sheet as unassigned", () => {
    const ids = computeUnassignedGolferIds(week(), ["g1", "g2", "g3", "g4"]);
    assert.deepEqual(ids, ["g3", "g4"]);
  });

  it("treats empty weeks as fully unassigned", () => {
    const ids = computeUnassignedGolferIds(
      week({ matchups: [] }),
      ["g1", "g2"]
    );
    assert.deepEqual(ids, ["g1", "g2"]);
  });
});
