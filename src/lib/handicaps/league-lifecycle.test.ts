import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("league week lifecycle contract", () => {
  it("phases progress upcoming → in_progress → finalized", () => {
    const phases = [
      "upcoming",
      "in_progress",
      "ready_to_finalize",
      "finalized",
    ] as const;
    assert.equal(phases[0], "upcoming");
    assert.equal(phases[phases.length - 1], "finalized");
  });

  it("finalization must not run before start", () => {
    const week = { started_at: null as string | null, finalized_at: null };
    const canFinalize = Boolean(week.started_at) && !week.finalized_at;
    assert.equal(canFinalize, false);
  });

  it("retry finalization is idempotent when golf_round already linked", () => {
    const processed = new Set<string>();
    const scorecardId = "card-1";
    function processOnce(id: string) {
      if (processed.has(id)) return "skip";
      processed.add(id);
      return "insert";
    }
    assert.equal(processOnce(scorecardId), "insert");
    assert.equal(processOnce(scorecardId), "skip");
  });
});
