import type {
  HandicapStatus,
  MembershipReviewStatus,
} from "@/lib/handicaps/format";
import type { LeagueStatus } from "@/lib/leagues/types";

export type Clubhouse = {
  id: string;
  name: string;
  name_normalized: string;
  created_at: string;
  updated_at: string;
};

export type Golfer = {
  id: string;
  faircard_player_id: string;
  player_code: string | null;
  email: string | null;
  first_name: string;
  last_name: string;
  faircard_handicap: number | null;
  handicap_status: HandicapStatus;
  self_reported_handicap: number | null;
  rounds_played: number;
  created_at: string;
  updated_at: string;
};

export type ClubhouseMembership = {
  id: string;
  clubhouse_id: string;
  golfer_id: string;
  joined_at: string;
  status: "active" | "inactive";
  handicap_review_status: MembershipReviewStatus;
  self_reported_handicap: number | null;
  provisional_handicap: number | null;
  review_notes: string;
  reviewed_by_manager_id: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ClubhousePlayer = {
  membership: ClubhouseMembership;
  golfer: Golfer;
  leagueNames: string[];
};

export type PendingHandicapReview = {
  membershipId: string;
  golferId: string;
  fullName: string;
  faircardPlayerId: string;
  joinedAt: string;
  leagueJoined: string | null;
  selfReportedHandicap: number | null;
  existingFaircardHandicap: number | null;
  globalHandicapStatus: HandicapStatus;
  handicapStatusLabel: string;
};

export type DashboardSummary = {
  activeLeagues: number;
  clubhouseGolfers: number;
  activeTournaments: number;
  totalRoundsPlayed: number;
};

export type DashboardLeagueCard = {
  id: string;
  name: string;
  status: LeagueStatus;
  currentWeek: number;
  totalWeeks: number;
  nextEventDate: string | null;
  firstTeeTime: string | null;
  holes: number;
  registeredGolfers: number;
  joinCode: string;
};

export type DashboardTournamentCard = {
  id: string;
  name: string;
  status: string;
  startDate: string;
  endDate: string | null;
  formatLabel: string;
  roundsCount: number;
  registeredGolfers: number;
  joinCode: string;
};

export type UpcomingClubhouseEvent = {
  id: string;
  leagueId: string;
  name: string;
  date: string;
  startTeeTime: string;
  eventType: "League" | "Tournament";
  registeredGolfers: number;
  status: string;
  href: string;
};

export type NeedsAttentionItem = {
  id: string;
  title: string;
  detail: string;
  href: string;
  kind:
    | "handicap_review"
    | "pairings_required"
    | "tee_times_required";
};

export type ClubhouseActivityItem = {
  id: string;
  activityType: string;
  title: string;
  summary: string;
  href: string;
  createdAt: string;
};

export type ManagerNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  readAt: string | null;
};

export type StandingsPreviewRow = {
  rank: number;
  name: string;
  events: number;
  points: number;
  movement: "up" | "down" | "same";
};

export type DashboardBundle = {
  summary: DashboardSummary;
  leagues: DashboardLeagueCard[];
  tournaments: DashboardTournamentCard[];
  tournamentsAvailable: boolean;
  pendingReviews: PendingHandicapReview[];
  standings: {
    leagues: { id: string; name: string }[];
    rows: StandingsPreviewRow[];
    available: boolean;
  };
  upcomingEvents: UpcomingClubhouseEvent[];
  needsAttention: NeedsAttentionItem[];
  recentActivity: ClubhouseActivityItem[];
};
