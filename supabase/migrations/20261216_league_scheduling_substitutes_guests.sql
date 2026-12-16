-- League scheduling, substitutes, guest golfers, stable team numbers.
-- Additive / non-destructive. service_role only. Preserves C0–C8 posture.
-- Does NOT modify existing golfers, scores, or partnership memberships.

begin;

-- ---------------------------------------------------------------------------
-- League schedule notes (full-season PDF footer)
-- ---------------------------------------------------------------------------
alter table public.leagues
  add column if not exists schedule_notes text not null default '';

-- ---------------------------------------------------------------------------
-- Clubhouse guest golfers (no FairCard account)
-- ---------------------------------------------------------------------------
create table if not exists public.clubhouse_guest_golfers (
  id uuid primary key default gen_random_uuid(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  first_name text not null,
  last_name text not null,
  handicap numeric(4,1),
  status text not null default 'active'
    check (status in ('active', 'archived')),
  created_by_manager_id uuid references public.managers (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint clubhouse_guest_golfers_handicap_range
    check (handicap is null or (handicap >= -10 and handicap <= 54))
);

create index if not exists clubhouse_guest_golfers_clubhouse_status_idx
  on public.clubhouse_guest_golfers (clubhouse_id, status);

create index if not exists clubhouse_guest_golfers_name_idx
  on public.clubhouse_guest_golfers (clubhouse_id, lower(last_name), lower(first_name));

-- ---------------------------------------------------------------------------
-- Stable league-specific partnership team numbers
-- ---------------------------------------------------------------------------
create table if not exists public.league_partnership_team_numbers (
  league_id uuid not null references public.leagues (id) on delete cascade,
  partnership_id uuid not null
    references public.clubhouse_partnerships (id) on delete restrict,
  team_number integer not null check (team_number >= 1),
  created_at timestamptz not null default now(),
  primary key (league_id, partnership_id),
  unique (league_id, team_number)
);

create index if not exists league_partnership_team_numbers_partnership_idx
  on public.league_partnership_team_numbers (partnership_id);

-- ---------------------------------------------------------------------------
-- Weekly matchups (structured schedule beyond generic group labels)
-- ---------------------------------------------------------------------------
create table if not exists public.league_event_matchups (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  league_event_id uuid not null references public.league_events (id) on delete cascade,
  pairing_id uuid references public.league_pairings (id) on delete set null,
  session_index integer not null default 0 check (session_index >= 0),
  slot_index integer not null check (slot_index >= 1),
  tee_time text,
  partnership_a_id uuid references public.clubhouse_partnerships (id) on delete set null,
  partnership_b_id uuid references public.clubhouse_partnerships (id) on delete set null,
  is_bye boolean not null default false,
  label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (league_event_id, slot_index),
  constraint league_event_matchups_no_self
    check (
      partnership_a_id is null
      or partnership_b_id is null
      or partnership_a_id <> partnership_b_id
    )
);

create index if not exists league_event_matchups_event_idx
  on public.league_event_matchups (league_event_id, session_index, slot_index);

create index if not exists league_event_matchups_league_idx
  on public.league_event_matchups (league_id);

-- Actual participants for a matchup (supports substitutes + guests)
create table if not exists public.league_event_matchup_participants (
  id uuid primary key default gen_random_uuid(),
  matchup_id uuid not null
    references public.league_event_matchups (id) on delete cascade,
  league_event_id uuid not null references public.league_events (id) on delete cascade,
  side text not null check (side in ('a', 'b')),
  partnership_id uuid references public.clubhouse_partnerships (id) on delete set null,
  -- Permanent / originally scheduled golfer (null for pure guest slots)
  original_golfer_id uuid references public.golfers (id) on delete restrict,
  -- Who actually plays this week
  actual_golfer_id uuid references public.golfers (id) on delete restrict,
  guest_golfer_id uuid references public.clubhouse_guest_golfers (id) on delete restrict,
  is_substitute boolean not null default false,
  replaced_golfer_id uuid references public.golfers (id) on delete set null,
  -- Handicap applicable to THIS round (snapshot); guest/manual or registered
  handicap_snapshot numeric(4,1),
  display_first_name text,
  display_last_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint league_event_matchup_participants_player_xor
    check (
      (actual_golfer_id is not null and guest_golfer_id is null)
      or (actual_golfer_id is null and guest_golfer_id is not null)
    ),
  constraint league_event_matchup_participants_no_self_sub
    check (
      replaced_golfer_id is null
      or actual_golfer_id is null
      or replaced_golfer_id <> actual_golfer_id
    )
);

-- One registered golfer assignment per league week
create unique index if not exists league_event_matchup_participants_golfer_uidx
  on public.league_event_matchup_participants (league_event_id, actual_golfer_id)
  where actual_golfer_id is not null;

-- One guest assignment per league week
create unique index if not exists league_event_matchup_participants_guest_uidx
  on public.league_event_matchup_participants (league_event_id, guest_golfer_id)
  where guest_golfer_id is not null;

create index if not exists league_event_matchup_participants_matchup_idx
  on public.league_event_matchup_participants (matchup_id);

-- At most one substitute per partnership per week
create unique index if not exists league_event_matchup_participants_one_sub_uidx
  on public.league_event_matchup_participants (league_event_id, partnership_id)
  where is_substitute = true and partnership_id is not null;

-- ---------------------------------------------------------------------------
-- Extend pairing players for substitute / guest linkage (optional sync)
-- ---------------------------------------------------------------------------
alter table public.league_pairing_players
  add column if not exists original_golfer_id uuid
    references public.golfers (id) on delete set null;

alter table public.league_pairing_players
  add column if not exists guest_golfer_id uuid
    references public.clubhouse_guest_golfers (id) on delete set null;

alter table public.league_pairing_players
  add column if not exists is_substitute boolean not null default false;

alter table public.league_pairing_players
  add column if not exists replaced_golfer_id uuid
    references public.golfers (id) on delete set null;

alter table public.league_pairing_players
  add column if not exists handicap_snapshot numeric(4,1);

alter table public.league_pairing_players
  add column if not exists matchup_participant_id uuid
    references public.league_event_matchup_participants (id) on delete set null;

create unique index if not exists league_pairing_players_event_guest_uidx
  on public.league_pairing_players (league_event_id, guest_golfer_id)
  where guest_golfer_id is not null;

-- ---------------------------------------------------------------------------
-- Guest scoring history (manual manager entry; separate from registered rounds)
-- ---------------------------------------------------------------------------
create table if not exists public.guest_golf_rounds (
  id uuid primary key default gen_random_uuid(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  guest_golfer_id uuid not null
    references public.clubhouse_guest_golfers (id) on delete restrict,
  league_id uuid references public.leagues (id) on delete set null,
  league_event_id uuid references public.league_events (id) on delete set null,
  matchup_participant_id uuid
    references public.league_event_matchup_participants (id) on delete set null,
  played_on date not null,
  holes integer not null check (holes in (9, 18)),
  gross_score integer,
  net_score integer,
  handicap_used numeric(4,1),
  notes text not null default '',
  created_by_manager_id uuid references public.managers (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists guest_golf_rounds_guest_idx
  on public.guest_golf_rounds (guest_golfer_id, played_on desc);

create index if not exists guest_golf_rounds_clubhouse_idx
  on public.guest_golf_rounds (clubhouse_id);

-- ---------------------------------------------------------------------------
-- Score / substitute correction audit
-- ---------------------------------------------------------------------------
create table if not exists public.league_schedule_corrections (
  id uuid primary key default gen_random_uuid(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  league_event_id uuid not null references public.league_events (id) on delete cascade,
  matchup_participant_id uuid
    references public.league_event_matchup_participants (id) on delete set null,
  correction_type text not null
    check (correction_type in (
      'assign_substitute',
      'remove_substitute',
      'retroactive_substitute',
      'transfer_score_ownership',
      'guest_score_entry'
    )),
  original_golfer_id uuid references public.golfers (id) on delete set null,
  replacement_golfer_id uuid references public.golfers (id) on delete set null,
  guest_golfer_id uuid references public.clubhouse_guest_golfers (id) on delete set null,
  related_golf_round_id uuid references public.golf_rounds (id) on delete set null,
  related_guest_round_id uuid references public.guest_golf_rounds (id) on delete set null,
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  manager_id uuid not null references public.managers (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists league_schedule_corrections_event_idx
  on public.league_schedule_corrections (league_event_id, created_at desc);

create index if not exists league_schedule_corrections_clubhouse_idx
  on public.league_schedule_corrections (clubhouse_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS + grants (service_role only; no Owner Portal / faircard_admin)
-- ---------------------------------------------------------------------------
alter table public.clubhouse_guest_golfers enable row level security;
alter table public.league_partnership_team_numbers enable row level security;
alter table public.league_event_matchups enable row level security;
alter table public.league_event_matchup_participants enable row level security;
alter table public.guest_golf_rounds enable row level security;
alter table public.league_schedule_corrections enable row level security;

grant select, insert, update, delete on table public.clubhouse_guest_golfers to service_role;
grant select, insert, update, delete on table public.league_partnership_team_numbers to service_role;
grant select, insert, update, delete on table public.league_event_matchups to service_role;
grant select, insert, update, delete on table public.league_event_matchup_participants to service_role;
grant select, insert, update, delete on table public.guest_golf_rounds to service_role;
grant select, insert on table public.league_schedule_corrections to service_role;

comment on table public.clubhouse_guest_golfers is
  'Clubhouse-scoped guest substitutes without FairCard accounts. Not Owner Portal writable.';
comment on table public.league_event_matchups is
  'Weekly partnership matchups / tee sheet rows for league scheduling.';
comment on table public.league_schedule_corrections is
  'Append-oriented audit of substitute and score-ownership corrections.';

commit;
