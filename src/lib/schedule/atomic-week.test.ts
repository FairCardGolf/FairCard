import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchupsToPayload } from "@/lib/schedule/atomic-week";
import type { ScheduleMatchup } from "@/lib/schedule/types";

describe("atomic week payload mapping", () => {
  it("maps schedule matchups for the RPC payload", () => {
    const matchups: ScheduleMatchup[] = [
      {
        id: "m1",
        league_id: "l1",
        league_event_id: "e1",
        pairing_id: "p1",
        session_index: 0,
        slot_index: 2,
        tee_time: "17:08",
        partnership_a_id: "a1",
        partnership_b_id: null,
        division_id: null,
        team_a_id: null,
        team_b_id: null,
        is_bye: false,
        label: "1-BYE",
        participants: [
          {
            id: "part1",
            matchup_id: "m1",
            league_event_id: "e1",
            side: "a",
            partnership_id: "a1",
            original_golfer_id: "g1",
            actual_golfer_id: "g2",
            guest_golfer_id: null,
            is_substitute: true,
            replaced_golfer_id: "g1",
            handicap_snapshot: 11.2,
            first_name: "Pat",
            last_name: "Sub",
          },
        ],
      },
    ];

    const payload = matchupsToPayload(matchups);
    assert.equal(payload.length, 1);
    assert.equal(payload[0].slot_index, 2);
    assert.equal(payload[0].participants[0].display_first_name, "Pat");
    assert.equal(payload[0].participants[0].display_last_name, "Sub");
    assert.equal(payload[0].participants[0].is_substitute, true);
    assert.equal(payload[0].participants[0].actual_golfer_id, "g2");
  });

  it("omits empty participant slots from the payload", () => {
    const matchups: ScheduleMatchup[] = [
      {
        id: "m2",
        league_id: "l1",
        league_event_id: "e1",
        pairing_id: null,
        session_index: 0,
        slot_index: 1,
        tee_time: "17:00",
        partnership_a_id: null,
        partnership_b_id: null,
        division_id: null,
        team_a_id: null,
        team_b_id: null,
        is_bye: false,
        label: null,
        participants: [
          {
            id: "empty",
            matchup_id: "m2",
            league_event_id: "e1",
            side: "a",
            partnership_id: null,
            original_golfer_id: null,
            actual_golfer_id: null,
            guest_golfer_id: null,
            is_substitute: false,
            replaced_golfer_id: null,
            handicap_snapshot: null,
            first_name: "",
            last_name: "",
          },
        ],
      },
    ];
    assert.deepEqual(matchupsToPayload(matchups)[0].participants, []);
  });
});
