export type ClubhouseProfile = {
  id: string;
  name: string;
  logo_url: string | null;
  street_address: string;
  city: string;
  state: string;
  postal_code: string;
  phone: string;
  email: string;
  website: string;
  timezone: string;
  join_code: string | null;
  join_code_prefix: string | null;
  join_code_issued_at: string | null;
  member_count: number;
  created_at: string;
  updated_at: string;
};

export type ClubhouseProfileInput = {
  name: string;
  logo_url?: string | null;
  street_address: string;
  city: string;
  state: string;
  postal_code: string;
  phone: string;
  email: string;
  website: string;
  timezone: string;
};

export type CourseHoleRow = {
  hole_number: number;
  name: string;
  par: number;
  stroke_index: number;
  yardages: Record<string, number | null>;
};

export type CourseTeeInput = {
  id?: string;
  name: string;
  color: string;
  sort_order: number;
  gender_category: "all" | "men" | "women" | "junior";
  course_rating: number | null;
  slope_rating: number | null;
  front_course_rating: number | null;
  front_slope_rating: number | null;
  back_course_rating: number | null;
  back_slope_rating: number | null;
};

export type CourseLayoutBundle = {
  layout: {
    id: string;
    name: string;
    holes: 9 | 18;
    is_primary: boolean;
    notes: string;
  };
  tees: CourseTeeInput[];
  holes: CourseHoleRow[];
  totals: {
    frontPar: number;
    backPar: number;
    totalPar: number;
    teeYardages: Record<
      string,
      { front: number; back: number; total: number }
    >;
  };
};

export type CompetitionDefaults = {
  tee_interval_minutes: number;
  default_group_size: number;
  default_tee_id: string | null;
  default_start_time: string;
  default_holes: 9 | 18;
  start_style: "tee_times" | "shotgun";
  pairing_mode: "manual" | "automatic";
  scoring_basis: "gross" | "net" | "combined";
  handicap_allowance_pct: number;
};

export type StaffRole =
  | "owner"
  | "course_manager"
  | "league_manager"
  | "tournament_manager"
  | "scorekeeper"
  | "readonly";

export type StaffMember = {
  id: string;
  managerId: string;
  role: StaffRole | "manager";
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  createdAt: string;
};

export type StaffInvitation = {
  id: string;
  email: string;
  role: StaffRole;
  status: string;
  createdAt: string;
  expiresAt: string;
};

export type ManagerAccount = {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  profileImageUrl: string | null;
  pendingEmail: string | null;
};

export type NotificationPreferences = {
  dashboard_enabled: boolean;
  email_enabled: boolean;
  new_clubhouse_members: boolean;
  handicap_approvals: boolean;
  league_registrations: boolean;
  tournament_registrations: boolean;
  submitted_scorecards: boolean;
  upcoming_league_nights: boolean;
  upcoming_tournaments: boolean;
  scoring_discrepancies: boolean;
  staff_invitations: boolean;
};

export const US_TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
] as const;

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  owner: "Clubhouse Owner",
  course_manager: "Course Manager",
  league_manager: "League Manager",
  tournament_manager: "Tournament Manager",
  scorekeeper: "Scorekeeper",
  readonly: "Read-only Staff",
};
