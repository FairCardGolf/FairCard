import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countScheduledOccurrences,
  generateWeeklyScheduleFromDateRange,
  firstOccurrenceOnOrAfter,
} from "@/lib/leagues/schedule";

describe("automatic scheduled weeks", () => {
  it("May 5 – Aug 18, 2027 on Wednesday yields 16 weeks", () => {
    const count = countScheduledOccurrences({
      startDate: "2027-05-05",
      endDate: "2027-08-18",
      recurringDay: "wednesday",
    });
    assert.equal(count, 16);

    const events = generateWeeklyScheduleFromDateRange({
      startDate: "2027-05-05",
      endDate: "2027-08-18",
      recurringDay: "wednesday",
      startTime: "13:00",
      holes: 9,
    });
    assert.equal(events.length, 16);
    assert.equal(events[0]?.event_date, "2027-05-05");
    assert.equal(events[15]?.event_date, "2027-08-18");
  });

  it("first occurrence snaps forward to the recurring weekday", () => {
    // 2027-05-03 is Monday → first Wednesday is 2027-05-05
    assert.equal(
      firstOccurrenceOnOrAfter("2027-05-03", "wednesday"),
      "2027-05-05"
    );
    const count = countScheduledOccurrences({
      startDate: "2027-05-03",
      endDate: "2027-08-18",
      recurringDay: "wednesday",
    });
    assert.equal(count, 16);
  });

  it("returns 0 when end is before the first occurrence", () => {
    assert.equal(
      countScheduledOccurrences({
        startDate: "2027-05-06",
        endDate: "2027-05-10",
        recurringDay: "wednesday",
      }),
      0
    );
  });

  it("rejects end before start", () => {
    assert.equal(
      countScheduledOccurrences({
        startDate: "2027-08-18",
        endDate: "2027-05-05",
        recurringDay: "wednesday",
      }),
      0
    );
  });

  it("recalculates when recurring day changes", () => {
    const wed = countScheduledOccurrences({
      startDate: "2027-05-05",
      endDate: "2027-08-18",
      recurringDay: "wednesday",
    });
    const thu = countScheduledOccurrences({
      startDate: "2027-05-05",
      endDate: "2027-08-18",
      recurringDay: "thursday",
    });
    assert.equal(wed, 16);
    assert.equal(thu, 15);
    assert.notEqual(wed, thu);
    assert.notEqual(
      generateWeeklyScheduleFromDateRange({
        startDate: "2027-05-05",
        endDate: "2027-08-18",
        recurringDay: "wednesday",
        startTime: "12:00",
        holes: 9,
      })[0]?.event_date,
      generateWeeklyScheduleFromDateRange({
        startDate: "2027-05-05",
        endDate: "2027-08-18",
        recurringDay: "thursday",
        startTime: "12:00",
        holes: 9,
      })[0]?.event_date
    );
  });

  it("caps at 52 weeks", () => {
    const count = countScheduledOccurrences({
      startDate: "2027-01-06",
      endDate: "2028-12-31",
      recurringDay: "wednesday",
    });
    assert.equal(count, 52);
  });
});
