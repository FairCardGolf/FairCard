-- FairCard Manager Hub - tournaments
-- Non-destructive, safe to re-run. Does not delete managers, leagues, golfers, or join codes.
-- Keeps RLS enabled. Grants minimum privileges to service_role only.
-- Does not grant anon or authenticated.
-- Tournament join codes use the same AAA#### shape as leagues and must be unique per table;
-- application allocation also checks both tables for global uniqueness.
--
-- Unique requirements are enforced with CREATE UNIQUE INDEX IF NOT EXISTS (not inline
-- UNIQUE table constraints) so the script remains idempotent if tables already exist.

BEGIN;

create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  manager_id uuid not null references public.managers (id) on delete restrict,
  clubhouse_id uuid references public.clubhouses (id) on delete restrict,
  course_name text not null,
  name text not null,
  description text not null default '',
  status text not null
    check (status in ('draft', 'upcoming', 'active', 'completed', 'archived')),
  start_date date not null,
  end_date date,
  rounds_count integer not null check (rounds_count between 1 and 8),
  max_golfers integer not null default 144
    check (max_golfers between 1 and 500),
  holes integer not null check (holes in (9, 18)),
  course_side text not null
    check (course_side in ('front_nine', 'back_nine', 'full_course')),
  tee_selection text not null default 'white',
  competition_type text not null
    check (competition_type in ('individual', 'team')),
  team_size integer not null default 2
    check (team_size between 1 and 4),
  tournament_format text not null
    check (
      tournament_format in (
        'stroke_play',
        'match_play',
        'best_ball_2',
        'scramble_2',
        'scramble_3',
        'scramble_4',
        'stableford',
        'alternate_shot'
      )
    ),
  scoring_basis text not null
    check (scoring_basis in ('gross', 'net', 'combined')),
  handicap_allowance_pct integer not null default 100
    check (handicap_allowance_pct between 0 and 100),
  start_style text not null
    check (start_style in ('tee_times', 'shotgun')),
  first_tee_time text not null default '08:00',
  tee_interval_minutes integer not null default 7
    check (tee_interval_minutes between 1 and 60),
  default_group_size integer not null default 4
    check (default_group_size between 1 and 6),
  starting_hole integer not null default 1
    check (starting_hole between 1 and 18),
  pairing_mode text not null
    check (pairing_mode in ('manual', 'automatic')),
  skins_enabled boolean not null default false,
  closest_to_pin_enabled boolean not null default false,
  longest_drive_enabled boolean not null default false,
  flights_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  join_code text,
  handicaps_locked_at timestamptz,
  started_at timestamptz,
  finalized_at timestamptz,
  archived_at timestamptz,
  constraint tournaments_join_code_format
    check (join_code is null or join_code ~ '^[A-Za-z]{3}[0-9]{4}$'),
  constraint tournaments_date_range
    check (end_date is null or end_date >= start_date)
);

create unique index if not exists tournaments_join_code_lower_uidx
  on public.tournaments (lower(join_code))
  where join_code is not null;

create index if not exists tournaments_clubhouse_id_idx
  on public.tournaments (clubhouse_id);

create index if not exists tournaments_manager_id_idx
  on public.tournaments (manager_id);

create index if not exists tournaments_course_name_idx
  on public.tournaments (course_name);

create index if not exists tournaments_status_idx
  on public.tournaments (status);

create index if not exists tournaments_start_date_idx
  on public.tournaments (start_date);

-- ---------------------------------------------------------------------------
-- Rounds (standalone - not weekly league nights)
-- ---------------------------------------------------------------------------
create table if not exists public.tournament_rounds (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  round_number integer not null check (round_number >= 1),
  round_date date not null,
  start_time text not null,
  first_tee_time text,
  tee_selection text,
  start_style text
    check (start_style is null or start_style in ('tee_times', 'shotgun')),
  tee_interval_minutes integer
    check (tee_interval_minutes is null or tee_interval_minutes between 1 and 60),
  starting_hole integer
    check (starting_hole is null or starting_hole between 1 and 18),
  holes integer check (holes is null or holes in (9, 18)),
  status text not null default 'scheduled'
    check (
      status in ('scheduled', 'in_progress', 'completed', 'cancelled')
    ),
  groups_count_override integer
    check (groups_count_override is null or groups_count_override between 1 and 200),
  notes text not null default ''
);

create unique index if not exists tournament_rounds_tournament_round_uidx
  on public.tournament_rounds (tournament_id, round_number);

create index if not exists tournament_rounds_tournament_id_idx
  on public.tournament_rounds (tournament_id);

-- ---------------------------------------------------------------------------
-- Teams / divisions (structure ready; UI may still be placeholder)
-- ---------------------------------------------------------------------------
create table if not exists public.tournament_teams (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  name text not null,
  team_number integer
);

create unique index if not exists tournament_teams_tournament_name_uidx
  on public.tournament_teams (tournament_id, lower(name));

create table if not exists public.tournament_divisions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  name text not null,
  tee_selection text,
  sort_order integer not null default 0
);

create unique index if not exists tournament_divisions_tournament_name_uidx
  on public.tournament_divisions (tournament_id, lower(name));

-- ---------------------------------------------------------------------------
-- Registrations (permanent golfer ID - no duplicate accounts)
-- ---------------------------------------------------------------------------
create table if not exists public.tournament_registrations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  golfer_id uuid not null references public.golfers (id) on delete restrict,
  registered_at timestamptz not null default now(),
  status text not null default 'registered'
    check (status in ('registered', 'withdrawn', 'waitlist')),
  team_id uuid references public.tournament_teams (id) on delete set null,
  division_id uuid references public.tournament_divisions (id) on delete set null,
  -- Locked tournament handicap snapshot (FairCard Handicap estimate, not USGA)
  tournament_handicap numeric(5,1),
  course_handicap numeric(5,1),
  playing_handicap numeric(5,1),
  handicap_locked boolean not null default false,
  handicap_locked_at timestamptz
);

create unique index if not exists tournament_registrations_tournament_golfer_uidx
  on public.tournament_registrations (tournament_id, golfer_id);

create index if not exists tournament_registrations_tournament_id_idx
  on public.tournament_registrations (tournament_id);

create index if not exists tournament_registrations_golfer_id_idx
  on public.tournament_registrations (golfer_id);

-- Permanent handicap snapshots for audit / lock integrity
create table if not exists public.tournament_handicap_snapshots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  golfer_id uuid not null references public.golfers (id) on delete restrict,
  registration_id uuid references public.tournament_registrations (id) on delete set null,
  source_faircard_handicap numeric(5,1),
  source_handicap_status text,
  tournament_handicap numeric(5,1) not null,
  course_handicap numeric(5,1),
  playing_handicap numeric(5,1),
  allowance_pct integer,
  tee_selection text,
  locked_at timestamptz not null default now(),
  locked_by_manager_id uuid references public.managers (id) on delete set null
);

create unique index if not exists tournament_handicap_snapshots_tournament_golfer_uidx
  on public.tournament_handicap_snapshots (tournament_id, golfer_id);

-- ---------------------------------------------------------------------------
-- Pairings per round
-- ---------------------------------------------------------------------------
create table if not exists public.tournament_pairings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  tournament_round_id uuid not null references public.tournament_rounds (id) on delete cascade,
  group_number integer not null check (group_number >= 1),
  starting_hole integer,
  tee_time text,
  label text,
  status text not null default 'draft'
    check (status in ('draft', 'published')),
  published_at timestamptz
);

create unique index if not exists tournament_pairings_round_group_uidx
  on public.tournament_pairings (tournament_round_id, group_number);

create index if not exists tournament_pairings_round_id_idx
  on public.tournament_pairings (tournament_round_id);

create table if not exists public.tournament_pairing_players (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  pairing_id uuid not null references public.tournament_pairings (id) on delete cascade,
  tournament_round_id uuid not null references public.tournament_rounds (id) on delete cascade,
  golfer_id uuid references public.golfers (id) on delete set null,
  team_slot integer check (team_slot is null or team_slot between 1 and 4),
  display_name text
);

create unique index if not exists tournament_pairing_players_round_golfer_uidx
  on public.tournament_pairing_players (tournament_round_id, golfer_id)
  where golfer_id is not null;

-- ---------------------------------------------------------------------------
-- Results / finalization stubs (no fake scoring engine)
-- ---------------------------------------------------------------------------
create table if not exists public.tournament_results (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  golfer_id uuid references public.golfers (id) on delete set null,
  team_id uuid references public.tournament_teams (id) on delete set null,
  division_id uuid references public.tournament_divisions (id) on delete set null,
  rank integer,
  total_score numeric(8,2),
  points numeric(8,2),
  status text not null default 'provisional'
    check (status in ('provisional', 'final'))
);

-- One result row per golfer when golfer_id is present (NULLs allowed for team-only stubs)
create unique index if not exists tournament_results_tournament_golfer_uidx
  on public.tournament_results (tournament_id, golfer_id)
  where golfer_id is not null;

create table if not exists public.tournament_finalizations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  finalized_by_manager_id uuid references public.managers (id) on delete set null,
  finalized_at timestamptz not null default now(),
  status text not null default 'completed'
    check (status in ('completed', 'reversed')),
  notes text not null default ''
);

create unique index if not exists tournament_finalizations_tournament_uidx
  on public.tournament_finalizations (tournament_id);

-- Dedicated timestamp helper (does not replace shared functions)
do $$
begin
  if to_regprocedure('public.faircard_tournaments_set_updated_at()') is null then
    execute $fn$
      create function public.faircard_tournaments_set_updated_at()
      returns trigger
      language plpgsql
      as $body$
      begin
        new.updated_at = now();
        return new;
      end;
      $body$
    $fn$;
  end if;
end
$$;

do $$
begin
  if to_regclass('public.tournaments') is not null
     and not exists (
       select 1 from pg_trigger
       where tgname = 'tournaments_set_updated_at'
         and tgrelid = 'public.tournaments'::regclass
     ) then
    create trigger tournaments_set_updated_at
      before update on public.tournaments
      for each row
      execute function public.faircard_tournaments_set_updated_at();
  end if;

  if to_regclass('public.tournament_rounds') is not null
     and not exists (
       select 1 from pg_trigger
       where tgname = 'tournament_rounds_set_updated_at'
         and tgrelid = 'public.tournament_rounds'::regclass
     ) then
    create trigger tournament_rounds_set_updated_at
      before update on public.tournament_rounds
      for each row
      execute function public.faircard_tournaments_set_updated_at();
  end if;

  if to_regclass('public.tournament_registrations') is not null
     and not exists (
       select 1 from pg_trigger
       where tgname = 'tournament_registrations_set_updated_at'
         and tgrelid = 'public.tournament_registrations'::regclass
     ) then
    create trigger tournament_registrations_set_updated_at
      before update on public.tournament_registrations
      for each row
      execute function public.faircard_tournaments_set_updated_at();
  end if;

  if to_regclass('public.tournament_pairings') is not null
     and not exists (
       select 1 from pg_trigger
       where tgname = 'tournament_pairings_set_updated_at'
         and tgrelid = 'public.tournament_pairings'::regclass
     ) then
    create trigger tournament_pairings_set_updated_at
      before update on public.tournament_pairings
      for each row
      execute function public.faircard_tournaments_set_updated_at();
  end if;

  if to_regclass('public.tournament_results') is not null
     and not exists (
       select 1 from pg_trigger
       where tgname = 'tournament_results_set_updated_at'
         and tgrelid = 'public.tournament_results'::regclass
     ) then
    create trigger tournament_results_set_updated_at
      before update on public.tournament_results
      for each row
      execute function public.faircard_tournaments_set_updated_at();
  end if;
end
$$;

-- RLS
alter table public.tournaments enable row level security;
alter table public.tournament_rounds enable row level security;
alter table public.tournament_teams enable row level security;
alter table public.tournament_divisions enable row level security;
alter table public.tournament_registrations enable row level security;
alter table public.tournament_handicap_snapshots enable row level security;
alter table public.tournament_pairings enable row level security;
alter table public.tournament_pairing_players enable row level security;
alter table public.tournament_results enable row level security;
alter table public.tournament_finalizations enable row level security;

-- service_role only
grant select, insert, update, delete on table public.tournaments to service_role;
grant select, insert, update, delete on table public.tournament_rounds to service_role;
grant select, insert, update, delete on table public.tournament_teams to service_role;
grant select, insert, update, delete on table public.tournament_divisions to service_role;
grant select, insert, update, delete on table public.tournament_registrations to service_role;
grant select, insert, update, delete on table public.tournament_handicap_snapshots to service_role;
grant select, insert, update, delete on table public.tournament_pairings to service_role;
grant select, insert, update, delete on table public.tournament_pairing_players to service_role;
grant select, insert, update, delete on table public.tournament_results to service_role;
grant select, insert, update, delete on table public.tournament_finalizations to service_role;

COMMIT;
