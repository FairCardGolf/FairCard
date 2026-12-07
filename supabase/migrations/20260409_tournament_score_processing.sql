-- FairCard tournament score processing and golf round linkage
-- Non-destructive and safe to re-run.
-- Links eligible individual tournament scorecards to golf_rounds for
-- centralized FairCard Handicap recalculation after finalization.
-- Does not delete existing data. Keeps RLS. service_role only.
--
-- IMPORTANT: Run this entire script in one pass with nothing highlighted.

BEGIN;

alter table public.golf_rounds
  add column if not exists tournament_id uuid references public.tournaments (id) on delete set null;

alter table public.golf_rounds
  add column if not exists tournament_scorecard_id uuid references public.tournament_scorecards (id) on delete set null;

alter table public.golf_rounds
  add column if not exists gross_score numeric(8,2);

alter table public.golf_rounds
  add column if not exists net_score numeric(8,2);

alter table public.golf_rounds
  add column if not exists score_differential numeric(6,2);

alter table public.golf_rounds
  add column if not exists course_rating numeric(4,1);

alter table public.golf_rounds
  add column if not exists slope_rating integer;

create unique index if not exists golf_rounds_tournament_scorecard_uidx
  on public.golf_rounds (tournament_scorecard_id)
  where tournament_scorecard_id is not null;

create index if not exists golf_rounds_tournament_id_idx
  on public.golf_rounds (tournament_id);

-- Optional division tee override already on tournament_divisions.tee_selection
alter table public.tournament_divisions
  add column if not exists handicap_min numeric(5,1);

alter table public.tournament_divisions
  add column if not exists handicap_max numeric(5,1);

alter table public.tournament_divisions
  add column if not exists description text not null default '';

COMMIT;
