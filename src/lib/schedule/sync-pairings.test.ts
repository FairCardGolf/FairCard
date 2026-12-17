import { describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * Pure helpers for Schedule↔Pairings key comparison (mirrors sync-pairings logic).
 */
function keysFromSchedule(
  parts: Array<{ actual_golfer_id?: string | null; guest_golfer_id?: string | null }>
): Set<string> {
  const keys = new Set<string>();
  for (const p of parts) {
    if (p.actual_golfer_id) keys.add(`g:${p.actual_golfer_id}`);
    if (p.guest_golfer_id) keys.add(`guest:${p.guest_golfer_id}`);
  }
  return keys;
}

function keysFromPairings(
  players: Array<{ player_id?: string | null; guest_golfer_id?: string | null }>
): Set<string> {
  const keys = new Set<string>();
  for (const p of players) {
    if (p.player_id) keys.add(`g:${p.player_id}`);
    if (p.guest_golfer_id) keys.add(`guest:${p.guest_golfer_id}`);
  }
  return keys;
}

function diff(a: Set<string>, b: Set<string>) {
  return [...a].filter((k) => !b.has(k));
}

describe("schedule pairings consistency keys", () => {
  it("matches when schedule and published pairings have the same golfers", () => {
    const sched = keysFromSchedule([
      { actual_golfer_id: "g1" },
      { actual_golfer_id: "g2" },
      { guest_golfer_id: "guest1" },
    ]);
    const pair = keysFromPairings([
      { player_id: "g1" },
      { player_id: "g2" },
      { guest_golfer_id: "guest1" },
    ]);
    assert.deepEqual(diff(sched, pair), []);
    assert.deepEqual(diff(pair, sched), []);
  });

  it("detects golfers only on the schedule", () => {
    const sched = keysFromSchedule([
      { actual_golfer_id: "g1" },
      { actual_golfer_id: "g2" },
    ]);
    const pair = keysFromPairings([{ player_id: "g1" }]);
    assert.deepEqual(diff(sched, pair), ["g:g2"]);
  });

  it("treats empty schedule as legacy pairings-only (no schedule keys)", () => {
    const sched = keysFromSchedule([]);
    assert.equal(sched.size, 0);
  });
});
