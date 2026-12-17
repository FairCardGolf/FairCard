-- Phase C/D foundation: points rules, match results, prize pots, payouts.
-- Additive. Staging only until explicit production approval.

begin;

create table if not exists public.league_points_settings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  division_id uuid references public.league_divisions (id) on delete cascade,
  format text not null default 'combined_team_match_play',
  extra_hole_points_rule text not null default 'extra_hole_points',
  overall_match_point_enabled boolean not null default true,
  notes text not null default '',
  constraint league_points_settings_format_check
    check (format in ('combined_team_match_play', 'custom')),
  constraint league_points_settings_extra_rule_check
    check (extra_hole_points_rule in ('strokes_only', 'extra_hole_points'))
);

create unique index if not exists league_points_settings_scope_uidx
  on public.league_points_settings (
    league_id,
    coalesce(division_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

create table if not exists public.league_match_point_results (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  division_id uuid references public.league_divisions (id) on delete set null,
  league_event_id uuid not null references public.league_events (id) on delete cascade,
  matchup_id uuid not null references public.league_event_matchups (id) on delete cascade,
  team_a_id uuid references public.league_teams (id) on delete set null,
  team_b_id uuid references public.league_teams (id) on delete set null,
  partnership_a_id uuid,
  partnership_b_id uuid,
  points_a numeric(6,2) not null,
  points_b numeric(6,2) not null,
  calculation jsonb not null default '{}'::jsonb,
  finalized_at timestamptz,
  result_key text not null,
  constraint league_match_point_results_key_uidx unique (result_key)
);

create index if not exists league_match_point_results_event_idx
  on public.league_match_point_results (league_event_id);

create table if not exists public.league_prize_pots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  season_year integer not null,
  total_pot_cents bigint not null check (total_pot_cents >= 0),
  team_allocation_cents bigint not null default 0 check (team_allocation_cents >= 0),
  individual_allocation_cents bigint not null default 0 check (individual_allocation_cents >= 0),
  weekly_budget_cents bigint not null default 0 check (weekly_budget_cents >= 0),
  awarded_cents bigint not null default 0 check (awarded_cents >= 0),
  notes text not null default '',
  constraint league_prize_pots_league_year_uidx unique (league_id, season_year),
  constraint league_prize_pots_alloc_check
    check (team_allocation_cents + individual_allocation_cents <= total_pot_cents)
);

create table if not exists public.league_payout_records (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  division_id uuid references public.league_divisions (id) on delete set null,
  league_event_id uuid references public.league_events (id) on delete set null,
  prize_pot_id uuid not null references public.league_prize_pots (id) on delete cascade,
  golfer_id uuid references public.golfers (id) on delete set null,
  league_team_id uuid references public.league_teams (id) on delete set null,
  flight_index integer,
  amount_cents bigint not null check (amount_cents >= 0),
  status text not null default 'calculated',
  payout_key text not null,
  notes text not null default '',
  constraint league_payout_records_status_check
    check (status in ('calculated', 'approved', 'paid')),
  constraint league_payout_records_key_uidx unique (payout_key)
);

create index if not exists league_payout_records_league_idx
  on public.league_payout_records (league_id, league_event_id);

create table if not exists public.league_week_flights (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  league_event_id uuid not null references public.league_events (id) on delete cascade,
  flight_count integer not null check (flight_count > 0),
  frozen boolean not null default false,
  assignments jsonb not null default '[]'::jsonb,
  constraint league_week_flights_event_uidx unique (league_event_id)
);

alter table public.league_points_settings enable row level security;
alter table public.league_match_point_results enable row level security;
alter table public.league_prize_pots enable row level security;
alter table public.league_payout_records enable row level security;
alter table public.league_week_flights enable row level security;

commit;
