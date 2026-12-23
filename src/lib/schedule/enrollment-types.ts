/** Shared enrollment types safe for client and server modules. */

export type EnrollmentGolfer = {
  golferId: string;
  playerId: string;
  firstName: string;
  lastName: string;
};

export type LeagueEnrollmentIssue = {
  code: "LEAGUE_ENROLLMENT_REQUIRED";
  message: string;
  golfers: EnrollmentGolfer[];
};

export const PARTNERSHIP_ENROLLMENT_MESSAGE =
  "This partnership contains golfers who are not enrolled in this league.";

export const SCHEDULE_ENROLLMENT_MESSAGE =
  "This schedule includes golfers who are not enrolled in this league.";

export const GOLFER_ENROLLMENT_MESSAGE =
  "This golfer is not enrolled in this league.";
