-- Preserve decimal playing handicaps for payouts (separate from rounded match-play PH).
-- Add audited end-of-season prize fund distributions.
-- Additive / backward-compatible. Staging only until explicit production approval.

alter table public.league_event_handicap_snapshots
  add column if not exists payout_playing_handicap numeric,
  add column if not exists match_play_playing_handicap integer;

comment on column public.league_event_handicap_snapshots.payout_playing_handicap is
  'Unrounded applicable nine-hole playing handicap for individual/team payout net scores.';
comment on column public.league_event_handicap_snapshots.match_play_playing_handicap is
  'Whole-number playing handicap used for match-play stroke allocation (frozen at Start Week).';

-- Backfill match_play from existing rounded playing_handicap when present.
update public.league_event_handicap_snapshots
set match_play_playing_handicap = round(playing_handicap)::integer
where match_play_playing_handicap is null
  and playing_handicap is not null;

-- End-of-season remaining fund distributions (manual, audited, no payment rails).
create table if not exists public.league_prize_fund_distributions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  season_year integer not null,
  amount_cents integer not null check (amount_cents > 0),
  recipient_golfer_id uuid references public.golfers(id) on delete restrict,
  recipient_guest_golfer_id uuid,
  recipient_league_team_id uuid references public.league_teams(id) on delete set null,
  reason text not null,
  created_by_manager_id uuid references public.managers(id) on delete set null,
  constraint league_prize_fund_distributions_recipient_check check (
    (recipient_golfer_id is not null and recipient_guest_golfer_id is null)
    or (recipient_golfer_id is null and recipient_guest_golfer_id is not null)
    or (recipient_league_team_id is not null)
  )
);

create index if not exists league_prize_fund_distributions_league_idx
  on public.league_prize_fund_distributions (league_id, season_year);

revoke all on table public.league_prize_fund_distributions from public;
grant select, insert on table public.league_prize_fund_distributions to service_role;

-- Configurable match-play handicap rounding (default: standard Math.round).
alter table public.league_points_settings
  add column if not exists match_play_handicap_rounding text not null default 'standard';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'league_points_settings_rounding_check'
  ) then
    alter table public.league_points_settings
      add constraint league_points_settings_rounding_check
      check (match_play_handicap_rounding in ('standard', 'floor', 'ceil'));
  end if;
end $$;

comment on column public.league_points_settings.match_play_handicap_rounding is
  'How decimal playing handicaps become whole-number match-play handicaps: standard (0.5 up), floor, or ceil.';

-- Track retained rounding / unallocated weekly leftovers separately from remaining fund.
alter table public.league_prize_pots
  add column if not exists retained_cents bigint not null default 0
    check (retained_cents >= 0);

comment on column public.league_prize_pots.retained_cents is
  'Cumulative whole-dollar leftovers from weekly rounding and unallocated prize positions. Remains in the season fund; never auto-redistributed into future weekly budgets.';

-- Optional payout configuration stored with the prize pot (Edit League settings).
alter table public.league_prize_pots
  add column if not exists payout_week_count integer,
  add column if not exists individual_flight_count integer,
  add column if not exists individual_place_prizes_json jsonb,
  add column if not exists team_place_prizes_json jsonb,
  add column if not exists team_payout_scope text not null default 'division';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'league_prize_pots_team_scope_check'
  ) then
    alter table public.league_prize_pots
      add constraint league_prize_pots_team_scope_check
      check (team_payout_scope in ('division', 'league'));
  end if;
end $$;
