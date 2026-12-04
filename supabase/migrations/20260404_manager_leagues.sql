-- FairCard Manager Hub — leagues schema
-- Run in Supabase SQL Editor after setup.sql (same FairCard project).
-- Safe to re-run: additive only. Does not modify managers or existing lead/analytics data.
-- Avoids DROP TRIGGER and does not replace any shared database functions.

-- ---------------------------------------------------------------------------
-- Leagues (belong to a clubhouse via course_name; owned by creating manager)
-- ---------------------------------------------------------------------------
create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  manager_id uuid not null references public.managers (id) on delete restrict,
  course_name text not null,
  name text not null,
  description text not null default '',
  season_year integer not null,
  status text not null
    check (status in ('draft', 'upcoming', 'active', 'completed', 'archived')),
  start_date date not null,
  end_date date,
  scheduled_weeks integer not null check (scheduled_weeks between 1 and 52),
  recurring_day text not null
    check (
      recurring_day in (
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
        'sunday'
      )
    ),
  default_start_time text not null,
  holes integer not null check (holes in (9, 18)),
  course_side text not null
    check (course_side in ('front_nine', 'back_nine', 'full_course')),
  tee_selection text not null default 'white',
  competition_type text not null
    check (competition_type in ('individual', 'team')),
  scoring_format text not null
    check (
      scoring_format in ('stroke_play', 'match_play', 'points')
    ),
  scoring_basis text not null check (scoring_basis in ('gross', 'net')),
  handicap_allowance_pct integer not null default 100
    check (handicap_allowance_pct between 0 and 100),
  skins_enabled boolean not null default false,
  start_style text not null
    check (start_style in ('tee_times', 'shotgun')),
  pairing_mode text not null
    check (pairing_mode in ('manual', 'automatic')),
  default_group_size integer not null default 4
    check (default_group_size between 1 and 6),
  archived_at timestamptz
);

create index if not exists leagues_course_name_idx
  on public.leagues (course_name);

create index if not exists leagues_manager_id_idx
  on public.leagues (manager_id);

create index if not exists leagues_status_idx
  on public.leagues (status);

create index if not exists leagues_season_year_idx
  on public.leagues (season_year);

-- ---------------------------------------------------------------------------
-- Scheduled league nights (weekly events)
-- ---------------------------------------------------------------------------
create table if not exists public.league_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  week_number integer not null check (week_number >= 1),
  event_date date not null,
  start_time text not null,
  holes integer not null check (holes in (9, 18)),
  status text not null
    check (
      status in ('scheduled', 'postponed', 'cancelled', 'completed')
    ),
  participating_golfers integer not null default 0
    check (participating_golfers >= 0),
  notes text not null default '',
  unique (league_id, week_number)
);

create index if not exists league_events_league_id_idx
  on public.league_events (league_id);

create index if not exists league_events_event_date_idx
  on public.league_events (event_date);

-- ---------------------------------------------------------------------------
-- League memberships (separate from clubhouse membership)
-- player_id will reference a future golfers table (uuid only for now)
-- ---------------------------------------------------------------------------
create table if not exists public.league_memberships (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  player_id uuid not null,
  enrolled_at timestamptz not null default now(),
  eligibility_status text not null default 'eligible'
    check (
      eligibility_status in ('eligible', 'ineligible', 'pending')
    ),
  unique (league_id, player_id)
);

create index if not exists league_memberships_league_id_idx
  on public.league_memberships (league_id);

create index if not exists league_memberships_player_id_idx
  on public.league_memberships (player_id);

-- ---------------------------------------------------------------------------
-- Future relationships (empty stubs — pairings / scorecards / standings)
-- ---------------------------------------------------------------------------
create table if not exists public.league_pairings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  league_event_id uuid not null references public.league_events (id) on delete cascade,
  group_number integer not null check (group_number >= 1),
  starting_hole integer,
  tee_time text,
  published_at timestamptz,
  unique (league_event_id, group_number)
);

create table if not exists public.league_pairing_players (
  id uuid primary key default gen_random_uuid(),
  pairing_id uuid not null references public.league_pairings (id) on delete cascade,
  player_id uuid not null,
  unique (pairing_id, player_id)
);

-- ---------------------------------------------------------------------------
-- RLS: service role (Next.js server) bypasses RLS; no public policies.
-- Managers never talk to Supabase from the browser for these tables.
-- ---------------------------------------------------------------------------
alter table public.leagues enable row level security;
alter table public.league_events enable row level security;
alter table public.league_memberships enable row level security;
alter table public.league_pairings enable row level security;
alter table public.league_pairing_players enable row level security;

-- ---------------------------------------------------------------------------
-- Dedicated league timestamp helper (does not touch shared set_updated_at)
-- Created only if missing — safe to re-run, no CREATE OR REPLACE.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.faircard_leagues_set_updated_at()') is null then
    execute $fn$
      create function public.faircard_leagues_set_updated_at()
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

-- Attach triggers only when they do not already exist (no DROP TRIGGER).
do $$
begin
  if not exists (
    select 1
    from pg_trigger
    where tgname = 'leagues_set_updated_at'
      and tgrelid = 'public.leagues'::regclass
  ) then
    create trigger leagues_set_updated_at
      before update on public.leagues
      for each row
      execute function public.faircard_leagues_set_updated_at();
  end if;

  if not exists (
    select 1
    from pg_trigger
    where tgname = 'league_events_set_updated_at'
      and tgrelid = 'public.league_events'::regclass
  ) then
    create trigger league_events_set_updated_at
      before update on public.league_events
      for each row
      execute function public.faircard_leagues_set_updated_at();
  end if;
end
$$;
