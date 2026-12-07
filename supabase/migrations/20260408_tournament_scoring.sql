-- FairCard tournament scoring foundations
-- Non-destructive and safe to re-run.
-- Adds hole setup, scorecards, hole scores, match fixtures, and course tee ratings.
-- Does not delete existing tournament, golfer, or league data.
-- Does not disable RLS. Grants service_role only.
--
-- IMPORTANT: Run this entire script in one pass. Do not run a highlighted selection.
-- Avoid semicolons inside comments.

BEGIN;

-- Tee ratings required for net scoring (never invent zeros)
alter table public.tournaments
  add column if not exists course_rating numeric(4,1);

alter table public.tournaments
  add column if not exists slope_rating integer;

alter table public.tournaments
  add column if not exists tee_par integer;

alter table public.tournaments
  add column if not exists match_allow_ties boolean not null default true;

alter table public.tournaments
  add column if not exists stableford_points jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'tournaments_slope_rating_check'
  ) then
    alter table public.tournaments
      add constraint tournaments_slope_rating_check
      check (slope_rating is null or slope_rating between 55 and 155);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'tournaments_tee_par_check'
  ) then
    alter table public.tournaments
      add constraint tournaments_tee_par_check
      check (tee_par is null or tee_par between 27 and 80);
  end if;
end
$$;

-- Per-hole setup for a tournament (par + stroke index)
create table if not exists public.tournament_holes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  hole_number integer not null check (hole_number between 1 and 18),
  par integer not null check (par between 3 and 6),
  stroke_index integer not null check (stroke_index between 1 and 18)
);

create unique index if not exists tournament_holes_tournament_hole_uidx
  on public.tournament_holes (tournament_id, hole_number);

create unique index if not exists tournament_holes_tournament_si_uidx
  on public.tournament_holes (tournament_id, stroke_index);

-- Digital scorecards (individual or team, per round)
create table if not exists public.tournament_scorecards (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  tournament_round_id uuid not null references public.tournament_rounds (id) on delete cascade,
  pairing_id uuid references public.tournament_pairings (id) on delete set null,
  golfer_id uuid references public.golfers (id) on delete restrict,
  team_id uuid references public.tournament_teams (id) on delete restrict,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'submitted', 'reviewed', 'locked')),
  scoring_mode text not null default 'individual'
    check (scoring_mode in ('individual', 'team')),
  gross_total numeric(8,2),
  net_total numeric(8,2),
  points_total numeric(8,2),
  holes_completed integer not null default 0,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by_manager_id uuid references public.managers (id) on delete set null,
  revision integer not null default 1,
  counts_for_handicap boolean not null default false,
  handicap_process_status text not null default 'not_applicable'
    check (
      handicap_process_status in (
        'not_applicable',
        'pending',
        'processed',
        'skipped_team_score',
        'skipped_incomplete',
        'error'
      )
    ),
  constraint tournament_scorecards_subject_check
    check (
      (scoring_mode = 'individual' and golfer_id is not null)
      or (scoring_mode = 'team' and team_id is not null)
    )
);

create unique index if not exists tournament_scorecards_round_golfer_uidx
  on public.tournament_scorecards (tournament_round_id, golfer_id)
  where golfer_id is not null;

create unique index if not exists tournament_scorecards_round_team_uidx
  on public.tournament_scorecards (tournament_round_id, team_id)
  where team_id is not null;

create index if not exists tournament_scorecards_tournament_id_idx
  on public.tournament_scorecards (tournament_id);

-- Hole-by-hole scores
create table if not exists public.tournament_hole_scores (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  scorecard_id uuid not null references public.tournament_scorecards (id) on delete cascade,
  hole_number integer not null check (hole_number between 1 and 18),
  gross integer check (gross is null or gross between 1 and 20),
  net numeric(5,1),
  points numeric(5,1),
  strokes_received integer not null default 0,
  picked_up boolean not null default false,
  conceded boolean not null default false,
  used_for_team boolean not null default false,
  revision integer not null default 1
);

create unique index if not exists tournament_hole_scores_scorecard_hole_uidx
  on public.tournament_hole_scores (scorecard_id, hole_number);

-- Match play fixtures (head-to-head)
create table if not exists public.tournament_matches (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  tournament_round_id uuid not null references public.tournament_rounds (id) on delete cascade,
  player_a_golfer_id uuid references public.golfers (id) on delete restrict,
  player_b_golfer_id uuid references public.golfers (id) on delete restrict,
  team_a_id uuid references public.tournament_teams (id) on delete restrict,
  team_b_id uuid references public.tournament_teams (id) on delete restrict,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'in_progress', 'completed', 'conceded')),
  result_label text,
  winner_golfer_id uuid references public.golfers (id) on delete set null,
  winner_team_id uuid references public.tournament_teams (id) on delete set null,
  holes_up integer,
  holes_remaining integer,
  conceded_by text check (conceded_by is null or conceded_by in ('a', 'b')),
  scorecard_a_id uuid references public.tournament_scorecards (id) on delete set null,
  scorecard_b_id uuid references public.tournament_scorecards (id) on delete set null
);

create index if not exists tournament_matches_round_id_idx
  on public.tournament_matches (tournament_round_id);

-- Score audit trail for corrections after review/finalization
create table if not exists public.tournament_score_audits (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  scorecard_id uuid references public.tournament_scorecards (id) on delete set null,
  hole_number integer,
  manager_id uuid references public.managers (id) on delete set null,
  action text not null,
  before_json jsonb,
  after_json jsonb,
  reason text not null default ''
);

create index if not exists tournament_score_audits_tournament_id_idx
  on public.tournament_score_audits (tournament_id);

drop trigger if exists tournament_scorecards_set_updated_at on public.tournament_scorecards;
create trigger tournament_scorecards_set_updated_at
  before update on public.tournament_scorecards
  for each row
  execute function public.faircard_tournaments_set_updated_at();

drop trigger if exists tournament_hole_scores_set_updated_at on public.tournament_hole_scores;
create trigger tournament_hole_scores_set_updated_at
  before update on public.tournament_hole_scores
  for each row
  execute function public.faircard_tournaments_set_updated_at();

drop trigger if exists tournament_matches_set_updated_at on public.tournament_matches;
create trigger tournament_matches_set_updated_at
  before update on public.tournament_matches
  for each row
  execute function public.faircard_tournaments_set_updated_at();

alter table public.tournament_holes enable row level security;
alter table public.tournament_scorecards enable row level security;
alter table public.tournament_hole_scores enable row level security;
alter table public.tournament_matches enable row level security;
alter table public.tournament_score_audits enable row level security;

grant select, insert, update, delete on table public.tournament_holes to service_role;
grant select, insert, update, delete on table public.tournament_scorecards to service_role;
grant select, insert, update, delete on table public.tournament_hole_scores to service_role;
grant select, insert, update, delete on table public.tournament_matches to service_role;
grant select, insert, update, delete on table public.tournament_score_audits to service_role;

COMMIT;
