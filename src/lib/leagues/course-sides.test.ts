import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  alternateSideForWeek,
  leagueFieldsFromChoice,
  previewAlternatingSeason,
  resolveEventCourseSide,
} from "@/lib/leagues/course-sides";

describe("league course sides", () => {
  it("alternates front/back starting on front", () => {
    assert.equal(alternateSideForWeek(1, "front_nine"), "front_nine");
    assert.equal(alternateSideForWeek(2, "front_nine"), "back_nine");
    assert.equal(alternateSideForWeek(3, "front_nine"), "front_nine");
    assert.equal(alternateSideForWeek(4, "front_nine"), "back_nine");
  });

  it("alternates starting on back", () => {
    assert.equal(alternateSideForWeek(1, "back_nine"), "back_nine");
    assert.equal(alternateSideForWeek(2, "back_nine"), "front_nine");
  });

  it("previews a season pattern", () => {
    const weeks = previewAlternatingSeason({
      weekCount: 4,
      startSide: "front_nine",
    });
    assert.deepEqual(
      weeks.map((w) => w.course_side),
      ["front_nine", "back_nine", "front_nine", "back_nine"]
    );
  });

  it("lets a week override without changing the pattern helper", () => {
    const pattern = resolveEventCourseSide({
      weekNumber: 2,
      mode: "alternate",
      leagueSide: "front_nine",
      alternateStartSide: "front_nine",
    });
    assert.equal(pattern, "back_nine");
    const override = resolveEventCourseSide({
      weekNumber: 2,
      mode: "alternate",
      leagueSide: "front_nine",
      alternateStartSide: "front_nine",
      eventSide: "front_nine",
    });
    assert.equal(override, "front_nine");
  });

  it("maps UI choices to league fields", () => {
    const alt = leagueFieldsFromChoice("alternating", "back_nine");
    assert.equal(alt.course_side_mode, "alternate");
    assert.equal(alt.holes, 9);
    assert.equal(alt.alternate_start_side, "back_nine");
    const full = leagueFieldsFromChoice("full_course");
    assert.equal(full.course_side_mode, "static");
    assert.equal(full.holes, 18);
    assert.equal(full.alternate_start_side, null);
  });
});
