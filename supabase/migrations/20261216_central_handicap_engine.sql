-- Central FairCard Handicap engine extensions:
-- league week lifecycle + competition locks, league→golf_rounds processing,
-- void/supersede rounds, extended handicap_history sources.
-- Additive / non-destructive. service_role only. Preserves C0–C8 posture.
-- Does NOT rewrite historical league nets or apply production backfill.

begin;

-- ---------------------------------------------------------------------------
-- golf_rounds: league scorecard link + void/supersede chain
-- ---------------------------------------------------------------------------
alter table public.golf_rounds
  add column if not exists league_scorecard_id uuid
    references public.league_scorecards (id) on delete set null;

alter table public.golf_rounds
  add column if not exists voided_at timestamptz;

alter table public.golf_rounds
  add column if not exists void_reason text not null default '';

alter table public.golf_rounds
  add column if not exists replaces_round_id uuid
    references public.golf_rounds (id) on delete set null;

alter table public.golf_rounds
  add column if not exists frozen_handicap_index numeric(5,1);

alter table public.golf_rounds
  add column if not exists playing_handicap numeric(5,1);

alter table public.golf_rounds
  add column if not exists counts_for_handicap boolean not null default true;

alter table public.golf_rounds
  add column if not exists ineligibility_reason text not null default '';

alter table public.golf_rounds
  add column if not exists is_substitute_round boolean not null default false;

alter table public.golf_rounds
  add column if not exists partnership_id uuid
    references public.clubhouse_partnerships (id) on delete set null;

create unique index if not exists golf_rounds_league_scorecard_uidx
  on public.golf_rounds (league_scorecard_id)
  where league_scorecard_id is not null and voided_at is null;

-- ---------------------------------------------------------------------------
-- league_scorecards: eligibility + processing
-- ---------------------------------------------------------------------------
alter table public.league_scorecards
  add column if not exists counts_for_handicap boolean not null default true;

alter table public.league_scorecards
  add column if not exists handicap_process_status text not null default 'not_applicable'
    check (
      handicap_process_status in (
        'not_applicable',
        'pending',
        'processed',
        'skipped_incomplete',
        'skipped_ineligible',
        'skipped_team_score',
        'skipped_guest',
        'awaiting_ratings',
        'error'
      )
    );

alter table public.league_scorecards
  add column if not exists handicap_ineligibility_reason text not null default '';

alter table public.league_scorecards
  add column if not exists handicap_processed_at timestamptz;

alter table public.league_scorecards
  add column if not exists frozen_handicap_index numeric(5,1);

-- ---------------------------------------------------------------------------
-- League event competition lifecycle (parallel to existing status)
-- ---------------------------------------------------------------------------
alter table public.league_events
  add column if not exists competition_phase text not null default 'upcoming'
    check (
      competition_phase in (
        'upcoming',
        'in_progress',
        'ready_to_finalize',
        'finalized'
      )
    );

alter table public.league_events
  add column if not exists started_at timestamptz;

alter table public.league_events
  add column if not exists started_by_manager_id uuid
    references public.managers (id) on delete set null;

alter table public.league_events
  add column if not exists finalized_at timestamptz;

alter table public.league_events
  add column if not exists finalized_by_manager_id uuid
    references public.managers (id) on delete set null;

alter table public.league_events
  add column if not exists handicap_process_status text not null default 'not_started'
    check (
      handicap_process_status in (
        'not_started',
        'pending',
        'processing',
        'processed',
        'partial',
        'error'
      )
    );

-- ---------------------------------------------------------------------------
-- Per-golfer (and guest) locks for a league week
-- ---------------------------------------------------------------------------
create table if not exists public.league_event_handicap_snapshots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  league_event_id uuid not null references public.league_events (id) on delete cascade,
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  golfer_id uuid references public.golfers (id) on delete restrict,
  guest_golfer_id uuid references public.clubhouse_guest_golfers (id) on delete restrict,
  matchup_participant_id uuid
    references public.league_event_matchup_participants (id) on delete set null,
  partnership_id uuid references public.clubhouse_partnerships (id) on delete set null,
  is_substitute boolean not null default false,
  source_faircard_handicap numeric(5,1),
  source_handicap_status text,
  frozen_handicap_index numeric(5,1) not null,
  course_handicap numeric(5,1),
  playing_handicap numeric(5,1),
  allowance_pct integer,
  holes integer not null check (holes in (9, 18)),
  course_rating numeric(4,1),
  slope_rating integer,
  tee_par integer,
  tee_selection text,
  locked_at timestamptz not null default now(),
  locked_by_manager_id uuid references public.managers (id) on delete set null,
  constraint league_event_handicap_snapshots_player_xor
    check (
      (golfer_id is not null and guest_golfer_id is null)
      or (golfer_id is null and guest_golfer_id is not null)
    )
);

create unique index if not exists league_event_hcp_snap_golfer_uidx
  on public.league_event_handicap_snapshots (league_event_id, golfer_id)
  where golfer_id is not null;

create unique index if not exists league_event_hcp_snap_guest_uidx
  on public.league_event_handicap_snapshots (league_event_id, guest_golfer_id)
  where guest_golfer_id is not null;

create index if not exists league_event_hcp_snap_event_idx
  on public.league_event_handicap_snapshots (league_event_id);

create index if not exists league_event_hcp_snap_clubhouse_idx
  on public.league_event_handicap_snapshots (clubhouse_id, locked_at desc);

-- ---------------------------------------------------------------------------
-- Per-round tournament PH derived from frozen tournament index (multi-tee)
-- ---------------------------------------------------------------------------
create table if not exists public.tournament_round_handicap_snapshots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  tournament_round_id uuid not null references public.tournament_rounds (id) on delete cascade,
  golfer_id uuid not null references public.golfers (id) on delete restrict,
  frozen_handicap_index numeric(5,1) not null,
  course_handicap numeric(5,1),
  playing_handicap numeric(5,1),
  course_rating numeric(4,1),
  slope_rating integer,
  tee_par integer,
  tee_selection text,
  allowance_pct integer,
  unique (tournament_round_id, golfer_id)
);

create index if not exists tournament_round_hcp_snap_tournament_idx
  on public.tournament_round_handicap_snapshots (tournament_id);

-- ---------------------------------------------------------------------------
-- Extend handicap_history sources (drop/re-add check)
-- ---------------------------------------------------------------------------
alter table public.handicap_history drop constraint if exists handicap_history_source_check;

alter table public.handicap_history
  add constraint handicap_history_source_check
  check (
    source in (
      'manager_approval',
      'self_report',
      'faircard_calculation',
      'official_import',
      'system',
      'manual_adjustment',
      'league_finalization',
      'tournament_finalization',
      'retroactive_correction',
      'historical_recalculation'
    )
  );

alter table public.handicap_history
  add column if not exists related_league_event_id uuid
    references public.league_events (id) on delete set null;

alter table public.handicap_history
  add column if not exists related_tournament_id uuid
    references public.tournaments (id) on delete set null;

alter table public.handicap_history
  add column if not exists related_golf_round_id uuid
    references public.golf_rounds (id) on delete set null;

-- ---------------------------------------------------------------------------
-- RLS + grants
-- ---------------------------------------------------------------------------
alter table public.league_event_handicap_snapshots enable row level security;
alter table public.tournament_round_handicap_snapshots enable row level security;

grant select, insert, update, delete on table public.league_event_handicap_snapshots to service_role;
grant select, insert, update, delete on table public.tournament_round_handicap_snapshots to service_role;

comment on table public.league_event_handicap_snapshots is
  'Per-league-week frozen handicap indexes and playing handicaps. Independent of tournament locks.';
comment on column public.golf_rounds.league_scorecard_id is
  'Unique active link from an eligible league scorecard into golf_rounds for FairCard Handicap.';

commit;
