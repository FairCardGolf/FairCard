export type LiveEventKind = "league" | "tournament";

export type LiveScoringSummary = {
  activeEvents: number;
  golfersPlaying: number;
  activeGroups: number;
  submittedScorecards: number;
  awaitingReview: number;
  scoringIssues: number;
};

export type LiveEventCard = {
  id: string;
  kind: LiveEventKind;
  name: string;
  formatLabel: string;
  periodLabel: string;
  eventDate: string | null;
  startTime: string | null;
  holes: number;
  participatingGolfers: number;
  playingGroups: number;
  completedGroups: number;
  submittedScorecards: number;
  status: string;
  progressPct: number;
  manageHref: string;
  roundOrEventId: string | null;
  finalized: boolean;
};

export type GroupScoreStatus =
  | "not_started"
  | "playing"
  | "incomplete"
  | "submitted"
  | "needs_review"
  | "approved"
  | "finalized";

export type LivePlayingGroup = {
  id: string;
  groupNumber: number;
  teeTime: string | null;
  startingHole: number | null;
  golferNames: string[];
  golferIds: string[];
  teamNames: string[];
  holesCompleted: number;
  holesExpected: number;
  status: GroupScoreStatus;
  lastScoreUpdate: string | null;
  scorecardIds: string[];
};

export type LiveScorecardDetail = {
  id: string;
  kind: LiveEventKind;
  competitionId: string;
  roundOrEventId: string;
  pairingId: string | null;
  golferId: string | null;
  teamId: string | null;
  displayName: string;
  playerCode: string | null;
  playingHandicap: number | null;
  status: string;
  revision: number;
  format: string;
  scoringBasis: string;
  grossTotal: number | null;
  netTotal: number | null;
  pointsTotal: number | null;
  holesCompleted: number;
  holes: Array<{
    hole_number: number;
    par: number;
    stroke_index: number;
    gross: number | null;
    net: number | null;
    points: number | null;
    strokes_received: number;
    picked_up: boolean;
    conceded: boolean;
  }>;
  finalized: boolean;
};

export type ScoreCorrectionInput = {
  competitionType: LiveEventKind;
  competitionId: string;
  roundOrEventId: string;
  scorecardId: string;
  holeNumber: number;
  correctedGross: number | null;
  reason: string;
  expectedRevision: number;
  confirmFinalized?: boolean;
};

export type ScoringIssue = {
  id: string;
  kind: LiveEventKind;
  competitionId: string;
  competitionName: string;
  scorecardId: string;
  displayName: string;
  status: string;
  detail: string;
  eventDate: string | null;
  href: string;
};

export const GROUP_STATUS_LABELS: Record<GroupScoreStatus, string> = {
  not_started: "Not Started",
  playing: "Playing",
  incomplete: "Incomplete",
  submitted: "Submitted",
  needs_review: "Needs Review",
  approved: "Approved",
  finalized: "Finalized",
};
