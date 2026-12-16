-- Allow voided tournament golf_rounds to coexist with a replacement active round
-- for the same tournament_scorecard_id (retroactive corrections / reprocess).
-- Mirrors golf_rounds_league_scorecard_uidx (active-only uniqueness).

begin;

drop index if exists public.golf_rounds_tournament_scorecard_uidx;

create unique index if not exists golf_rounds_tournament_scorecard_uidx
  on public.golf_rounds (tournament_scorecard_id)
  where tournament_scorecard_id is not null and voided_at is null;

comment on index public.golf_rounds_tournament_scorecard_uidx is
  'One active (non-voided) golf_rounds row per tournament scorecard.';

commit;
