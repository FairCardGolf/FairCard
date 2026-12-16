-- READ-ONLY production backfill assessment for league → golf_rounds.
-- SAFETY: This file contains SELECT statements only.
-- DO NOT run INSERT/UPDATE/DELETE/DDL from this file.
-- DO NOT apply migrations. DO NOT execute a backfill.
-- Prefer: BEGIN; SET TRANSACTION READ ONLY; … ; ROLLBACK;

-- 1) League scorecard inventory
select
  count(*)::int as league_scorecard_count,
  count(*) filter (where status in ('approved','locked','reviewed','submitted'))::int
    as completed_scorecard_count,
  -- Production league cards currently use status 'submitted' (not approved/locked).
  count(*) filter (
    where scoring_mode = 'individual'
      and status in ('submitted','approved','locked','reviewed')
      and golfer_id is not null
      and gross_total is not null
  )::int as potentially_eligible_count,
  count(*) filter (
    where not (
      scoring_mode = 'individual'
      and status in ('submitted','approved','locked','reviewed')
      and golfer_id is not null
      and gross_total is not null
    )
  )::int as ineligible_or_incomplete_count
from public.league_scorecards;

-- 2) Eligible cards not yet mirrored by (golfer_id, league_event_id) into golf_rounds
-- (league_scorecard_id column may not exist until central handicap migration).
select count(*)::int as submitted_not_mirrored_by_event_golfer
from public.league_scorecards ls
where ls.scoring_mode = 'individual'
  and ls.status in ('submitted','approved','locked','reviewed')
  and ls.golfer_id is not null
  and ls.gross_total is not null
  and not exists (
    select 1 from public.golf_rounds gr
    where gr.golfer_id = ls.golfer_id
      and gr.league_event_id = ls.league_event_id
      and gr.status = 'completed'
  );

-- 3) Affected golfers for proposed inserts
select count(distinct ls.golfer_id)::int as golfers_missing_round_link
from public.league_scorecards ls
where ls.scoring_mode = 'individual'
  and ls.status in ('submitted','approved','locked','reviewed')
  and ls.golfer_id is not null
  and ls.gross_total is not null
  and not exists (
    select 1 from public.golf_rounds gr
    where gr.golfer_id = ls.golfer_id
      and gr.league_event_id = ls.league_event_id
      and gr.status = 'completed'
  );

-- 4) Missing course rating / slope on league event snapshots (if table exists)
select
  count(*)::int as snapshots_total,
  count(*) filter (where course_rating is null or slope_rating is null)::int
    as snapshots_missing_ratings
from public.league_event_handicap_snapshots;

-- 5) Potential duplicate active golf_rounds for a league scorecard
select league_scorecard_id, count(*)::int as active_rounds
from public.golf_rounds
where league_scorecard_id is not null
  and voided_at is null
group by 1
having count(*) > 1;

-- 6) Existing golf_rounds linked to league scorecards
select count(*)::int as existing_league_linked_rounds
from public.golf_rounds
where league_scorecard_id is not null
  and voided_at is null;

-- 7) Historical competition result versions (preservation)
select
  count(*)::int as result_versions,
  count(*) filter (where competition_type = 'league')::int as league_versions,
  count(*) filter (where competition_type = 'tournament')::int as tournament_versions
from public.competition_result_versions;

-- 8) Column presence probe (read-only metadata)
select column_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'golf_rounds'
  and column_name in ('league_scorecard_id','voided_at','score_differential')
order by 1;
