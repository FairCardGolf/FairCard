-- Per-round tee ratings for multi-day / multi-tee tournaments.
-- Additive. Frozen FairCard index remains on tournament_handicap_snapshots.

begin;

alter table public.tournament_rounds
  add column if not exists course_rating numeric(4,1);

alter table public.tournament_rounds
  add column if not exists slope_rating integer
    check (slope_rating is null or (slope_rating >= 55 and slope_rating <= 155));

alter table public.tournament_rounds
  add column if not exists tee_par integer
    check (tee_par is null or (tee_par between 27 and 80));

comment on column public.tournament_rounds.course_rating is
  'Optional per-round course rating. When null, tournament-level ratings are used.';
comment on column public.tournament_rounds.slope_rating is
  'Optional per-round slope. When null, tournament-level slope is used.';

commit;
