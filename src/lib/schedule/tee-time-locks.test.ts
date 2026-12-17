import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyTeeLocksToWeekMatchups,
  detectTeeLockConflicts,
  lockAppliesToWeek,
  resolveLockSlotIndex,
  type TeeTimeLock,
} from "@/lib/schedule/tee-time-locks";
import { generateSeasonMatchups } from "@/lib/schedule/round-robin";

function lock(
  partial: Partial<TeeTimeLock> & Pick<TeeTimeLock, "league_team_id" | "position_code">
): TeeTimeLock {
  return {
    id: partial.id ?? "lock",
    league_id: "league",
    division_id: null,
    partnership_id: partial.partnership_id ?? "p",
    position_index: partial.position_index ?? null,
    apply_scope: partial.apply_scope ?? "entire_season",
    week_number: partial.week_number ?? null,
    active: partial.active ?? true,
    skipped_weeks: partial.skipped_weeks ?? [],
    team_number: partial.team_number,
    ...partial,
  };
}

describe("tee time locks", () => {
  it("resolves first/last/index positions", () => {
    assert.equal(resolveLockSlotIndex({ position_code: "first", position_index: null }, 3), 0);
    assert.equal(resolveLockSlotIndex({ position_code: "last", position_index: null }, 3), 2);
    assert.equal(resolveLockSlotIndex({ position_code: "index", position_index: 2 }, 3), 1);
    assert.equal(resolveLockSlotIndex({ position_code: "third", position_index: null }, 2), null);
  });

  it("respects apply scope", () => {
    const entire = lock({
      league_team_id: "t1",
      position_code: "first",
      apply_scope: "entire_season",
    });
    const remaining = lock({
      league_team_id: "t1",
      position_code: "first",
      apply_scope: "remaining",
    });
    const selected = lock({
      league_team_id: "t1",
      position_code: "first",
      apply_scope: "selected_week",
      week_number: 4,
    });
    assert.equal(lockAppliesToWeek(entire, 1), true);
    assert.equal(lockAppliesToWeek(remaining, 3, { currentWeekNumber: 3 }), true);
    assert.equal(lockAppliesToWeek(remaining, 2, { currentWeekNumber: 3 }), false);
    assert.equal(lockAppliesToWeek(selected, 4), true);
    assert.equal(lockAppliesToWeek(selected, 5), false);
  });

  it("keeps a locked partnership in the first tee slot while opponents rotate", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const { matchups } = generateSeasonMatchups({
      partnershipIds: ids,
      weekCount: 5,
      groupCapacity: 4,
    });
    const partnershipToTeamId = new Map(
      ids.map((id) => [id, `team-${id}`] as const)
    );
    const locks = [
      lock({
        league_team_id: "team-a",
        partnership_id: "a",
        position_code: "first",
        team_number: 1,
      }),
    ];

    for (let week = 0; week < 5; week += 1) {
      const weekRows = matchups.filter((m) => m.weekIndex === week);
      const { matchups: locked, conflicts } = applyTeeLocksToWeekMatchups({
        matchups: weekRows,
        locks,
        partnershipToTeamId,
        weekNumber: week + 1,
      });
      assert.equal(conflicts.filter((c) => c.code === "same_position").length, 0);
      const first = locked[0];
      assert.ok(
        first.partnershipAId === "a" || first.partnershipBId === "a",
        `week ${week + 1} first slot should include locked partnership`
      );
    }
  });

  it("flags too many locks for available tee times", () => {
    const conflicts = detectTeeLockConflicts({
      locks: [
        lock({ league_team_id: "t1", position_code: "first" }),
        lock({ league_team_id: "t2", position_code: "second" }),
        lock({ league_team_id: "t3", position_code: "third" }),
      ],
      slotCount: 2,
      weekNumber: 1,
    });
    assert.ok(conflicts.some((c) => c.code === "too_many_locks"));
  });

  it("flags incompatible first/last locks when those teams play each other", () => {
    const matchups = [
      {
        weekIndex: 0,
        teeSlotIndex: 0,
        partnershipAId: "a",
        partnershipBId: "b",
        isBye: false,
      },
      {
        weekIndex: 0,
        teeSlotIndex: 1,
        partnershipAId: "c",
        partnershipBId: "d",
        isBye: false,
      },
      {
        weekIndex: 0,
        teeSlotIndex: 2,
        partnershipAId: "e",
        partnershipBId: "f",
        isBye: false,
      },
    ];
    const partnershipToTeamId = new Map([
      ["a", "team-a"],
      ["b", "team-b"],
      ["c", "team-c"],
      ["d", "team-d"],
      ["e", "team-e"],
      ["f", "team-f"],
    ]);
    const { conflicts } = applyTeeLocksToWeekMatchups({
      matchups,
      locks: [
        lock({
          id: "lock-a",
          league_team_id: "team-a",
          partnership_id: "a",
          partnership_name: "Alpha",
          position_code: "first",
          team_number: 1,
        }),
        lock({
          id: "lock-b",
          league_team_id: "team-b",
          partnership_id: "b",
          partnership_name: "Bravo",
          position_code: "last",
          team_number: 2,
        }),
      ],
      partnershipToTeamId,
      weekNumber: 1,
      weekDate: "2027-05-05",
      divisionName: "East",
    });
    const hit = conflicts.find((c) => c.code === "incompatible_locks");
    assert.ok(hit, "expected incompatible_locks conflict");
    assert.equal(hit?.weekNumber, 1);
    assert.equal(hit?.weekDate, "2027-05-05");
    assert.equal(hit?.divisionName, "East");
    assert.equal(hit?.parties?.length, 2);
  });

  it("honors skipped_weeks without removing the recurring lock", () => {
    assert.equal(
      lockAppliesToWeek(
        lock({
          league_team_id: "t1",
          position_code: "first",
          skipped_weeks: [3],
        }),
        3
      ),
      false
    );
    assert.equal(
      lockAppliesToWeek(
        lock({
          league_team_id: "t1",
          position_code: "first",
          skipped_weeks: [3],
        }),
        4
      ),
      true
    );
  });
});
