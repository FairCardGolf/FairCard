import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cascadeTeeTimesAfterChange,
  findTeeTimeConflicts,
  shiftWeekDatesPreservingSpacing,
} from "@/lib/schedule/tee-time-adjust";

describe("tee time cascade", () => {
  it("adjusts following times in the same session", () => {
    const { slots, cascadedIds } = cascadeTeeTimesAfterChange({
      slots: [
        { id: "1", teeTime: "17:00", sessionIndex: 0 },
        { id: "2", teeTime: "17:07", sessionIndex: 0 },
        { id: "3", teeTime: "17:14", sessionIndex: 0 },
        { id: "4", teeTime: "17:21", sessionIndex: 0 },
        { id: "5", teeTime: "18:00", sessionIndex: 1 },
      ],
      changedSlotId: "1",
      newTeeTime: "17:30",
      intervalMinutes: 7,
    });
    assert.deepEqual(
      slots.map((s) => s.teeTime),
      ["17:30", "17:37", "17:44", "17:51", "18:00"]
    );
    assert.deepEqual(cascadedIds, ["2", "3", "4"]);
  });

  it("preserves intentional session breaks", () => {
    const { slots } = cascadeTeeTimesAfterChange({
      slots: [
        { id: "1", teeTime: "15:00", sessionIndex: 0 },
        { id: "2", teeTime: "15:07", sessionIndex: 0 },
        { id: "3", teeTime: "17:00", sessionIndex: 1 },
      ],
      changedSlotId: "1",
      newTeeTime: "15:30",
      intervalMinutes: 7,
    });
    assert.equal(slots[2].teeTime, "17:00");
  });

  it("detects duplicate tee times in a session", () => {
    const conflicts = findTeeTimeConflicts([
      { id: "1", teeTime: "17:00", sessionIndex: 0 },
      { id: "2", teeTime: "17:00", sessionIndex: 0 },
    ]);
    assert.equal(conflicts.length, 1);
  });
});

describe("bulk week date spacing", () => {
  it("preserves weekly spacing when shifting following weeks", () => {
    const dates = ["2026-05-06", "2026-05-13", "2026-05-20", "2026-05-27"];
    const next = shiftWeekDatesPreservingSpacing({
      dates,
      startIndex: 1,
      newDate: "2026-05-14",
      scope: "following",
    });
    assert.deepEqual(next, [
      "2026-05-06",
      "2026-05-14",
      "2026-05-21",
      "2026-05-28",
    ]);
  });

  it("applies this-week-only without touching others", () => {
    const dates = ["2026-05-06", "2026-05-13", "2026-05-20"];
    const next = shiftWeekDatesPreservingSpacing({
      dates,
      startIndex: 1,
      newDate: "2026-05-15",
      scope: "this",
    });
    assert.deepEqual(next, ["2026-05-06", "2026-05-15", "2026-05-20"]);
  });
});
