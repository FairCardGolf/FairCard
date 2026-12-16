export type GuestGolferStatus = "active" | "archived";

export type GuestGolfer = {
  id: string;
  clubhouse_id: string;
  first_name: string;
  last_name: string;
  handicap: number | null;
  status: GuestGolferStatus;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

export type GuestRound = {
  id: string;
  guest_golfer_id: string;
  played_on: string;
  holes: 9 | 18;
  gross_score: number | null;
  net_score: number | null;
  handicap_used: number | null;
  notes: string;
  league_id: string | null;
  league_event_id: string | null;
  created_at: string;
};
