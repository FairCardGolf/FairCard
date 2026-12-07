-- FairCard Manager Hub — Live Scoring review statuses, corrections, league scorecards
-- Non-destructive and safe to re-run.
-- Does not delete pairings, scorecards, or historical results.
-- Keeps RLS. service_role only. Run entire script with nothing highlighted.
--
-- IMPORTANT: Validate on a test database before production.

BEGIN;

-- ---------------------------------------------------------------------------
-- Expand tournament scorecard review workflow statuses
-- ---------------------------------------------------------------------------
alter table public.tournament_scorecards drop constraint if exists tournament_scorecards_status_check;

alter table public.tournament_scorecards
  add constraint tournament_scorecards_status_check
  check (
    status in (
      'in_progress',
      'submitted',
      'needs_review',
      'returned',
      'reviewed',
      'approved',
      'locked'
    )
  );

alter table public.tournament_scorecards
  add column if not exists review_notes text not null default '';

alter table public.tournament_scorecards
  add column if not exists returned_at timestamptz;

alter table public.tournament_scorecards
  add column if not exists approved_at timestamptz;

alter table public.tournament_scorecards
  add column if not exists approved_by_manager_id uuid references public.managers (id) on delete set null;

create index if not exists tournament_scorecards_status_idx
  on public.tournament_scorecards (tournament_id, status);

create index if not exists tournament_scorecards_round_status_idx
  on public.tournament_scorecards (tournament_round_id, status);

create index if not exists tournament_scorecards_pairing_id_idx
  on public.tournament_scorecards (pairing_id)
  where pairing_id is not null;

-- ---------------------------------------------------------------------------
-- Centralized score correction audit (league + tournament)
-- Append-only. Never delete rows.
-- ---------------------------------------------------------------------------
create table if not exists public.score_corrections (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  competition_type text not null
    check (competition_type in ('league', 'tournament')),
  league_id uuid references public.leagues (id) on delete cascade,
  league_event_id uuid references public.league_events (id) on delete cascade,
  tournament_id uuid references public.tournaments (id) on delete cascade,
  tournament_round_id uuid references public.tournament_rounds (id) on delete cascade,
  pairing_id uuid,
  scorecard_id uuid,
  golfer_id uuid references public.golfers (id) on delete set null,
  team_id uuid,
  hole_number integer check (hole_number is null or hole_number between 1 and 18),
  original_gross integer,
  corrected_gross integer,
  original_json jsonb,
  corrected_json jsonb,
  reason text not null,
  scorecard_status_at_correction text not null default '',
  manager_id uuid not null references public.managers (id) on delete restrict,
  is_finalized_correction boolean not null default false,
  payout_review_required boolean not null default false,
  expected_revision integer,
  constraint score_corrections_competition_fk_check
    check (
      (competition_type = 'league' and league_id is not null)
      or (competition_type = 'tournament' and tournament_id is not null)
    ),
  constraint score_corrections_reason_required
    check (length(trim(reason)) > 0)
);

create index if not exists score_corrections_clubhouse_created_idx
  on public.score_corrections (clubhouse_id, created_at desc);

create index if not exists score_corrections_tournament_idx
  on public.score_corrections (tournament_id, created_at desc)
  where tournament_id is not null;

create index if not exists score_corrections_league_idx
  on public.score_corrections (league_id, created_at desc)
  where league_id is not null;

create index if not exists score_corrections_scorecard_idx
  on public.score_corrections (scorecard_id, created_at desc)
  where scorecard_id is not null;

alter table public.score_corrections enable row level security;
grant select, insert on table public.score_corrections to service_role;
revoke update, delete on table public.score_corrections from service_role;

-- ---------------------------------------------------------------------------
-- League scorecards (centralized architecture parallel to tournaments)
-- Pairings remain the source of group assignment.
-- ---------------------------------------------------------------------------
create table if not exists public.league_scorecards (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  league_event_id uuid not null references public.league_events (id) on delete cascade,
  pairing_id uuid references public.league_pairings (id) on delete set null,
  golfer_id uuid references public.golfers (id) on delete restrict,
  status text not null default 'in_progress'
    check (
      status in (
        'in_progress',
        'submitted',
        'needs_review',
        'returned',
        'reviewed',
        'approved',
        'locked'
      )
    ),
  scoring_mode text not null default 'individual'
    check (scoring_mode in ('individual', 'team')),
  gross_total numeric(8,2),
  net_total numeric(8,2),
  points_total numeric(8,2),
  holes_completed integer not null default 0,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by_manager_id uuid references public.managers (id) on delete set null,
  returned_at timestamptz,
  approved_at timestamptz,
  approved_by_manager_id uuid references public.managers (id) on delete set null,
  review_notes text not null default '',
  revision integer not null default 1,
  playing_handicap numeric(5,1),
  constraint league_scorecards_subject_check
    check (golfer_id is not null)
);

create unique index if not exists league_scorecards_event_golfer_uidx
  on public.league_scorecards (league_event_id, golfer_id)
  where golfer_id is not null;

create index if not exists league_scorecards_league_status_idx
  on public.league_scorecards (league_id, status);

create index if not exists league_scorecards_event_status_idx
  on public.league_scorecards (league_event_id, status);

create table if not exists public.league_hole_scores (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  scorecard_id uuid not null references public.league_scorecards (id) on delete cascade,
  hole_number integer not null check (hole_number between 1 and 18),
  gross integer check (gross is null or gross between 1 and 20),
  net numeric(5,1),
  points numeric(5,1),
  strokes_received integer not null default 0,
  picked_up boolean not null default false,
  revision integer not null default 1
);

create unique index if not exists league_hole_scores_scorecard_hole_uidx
  on public.league_hole_scores (scorecard_id, hole_number);

-- ---------------------------------------------------------------------------
-- Historical finalized result versions (prepare Results page)
-- ---------------------------------------------------------------------------
create table if not exists public.competition_result_versions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  competition_type text not null
    check (competition_type in ('league', 'tournament')),
  league_id uuid references public.leagues (id) on delete cascade,
  league_event_id uuid references public.league_events (id) on delete cascade,
  tournament_id uuid references public.tournaments (id) on delete cascade,
  version_number integer not null default 1,
  is_current boolean not null default true,
  caused_by_correction_id uuid references public.score_corrections (id) on delete set null,
  snapshot_json jsonb not null,
  created_by_manager_id uuid references public.managers (id) on delete set null,
  notes text not null default ''
);

create index if not exists competition_result_versions_tournament_idx
  on public.competition_result_versions (tournament_id, version_number desc)
  where tournament_id is not null;

create index if not exists competition_result_versions_league_event_idx
  on public.competition_result_versions (league_event_id, version_number desc)
  where league_event_id is not null;

-- Manager permission flag for finalized corrections (default off)
alter table public.clubhouse_managers
  add column if not exists can_correct_finalized_results boolean not null default false;

alter table public.league_scorecards enable row level security;
alter table public.league_hole_scores enable row level security;
alter table public.competition_result_versions enable row level security;

grant select, insert, update, delete on table public.league_scorecards to service_role;
grant select, insert, update, delete on table public.league_hole_scores to service_role;
grant select, insert on table public.competition_result_versions to service_role;
revoke update, delete on table public.competition_result_versions from service_role;

COMMIT;
