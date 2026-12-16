-- READ-ONLY production backfill assessment for league → golf_rounds.
-- DO NOT run INSERT/UPDATE/DELETE. DO NOT apply migrations from this file.
-- Intended for a read-only session against a production replica / approved RO role.
--
-- Replace :clubhouse_id filters if scoping to one clubhouse.

-- 1) League scorecard inventory
select
  count(*)::int as league_scorecard_count,
  count(*) filter (where status in ('approved','locked','reviewed','submitted'))::int
    as completed_scorecard_count,
  count(*) filter (
    where scoring_mode = 'individual'
      and status in ('approved','locked','reviewed')
      and golfer_id is not null
      and gross_total is not null
  )::int as potentially_eligible_count,
  count(*) filter (
    where scoring_mode <> 'individual'
      or golfer_id is null
      or gross_total is null
      or status not in ('approved','locked','reviewed')
  )::int as ineligible_or_incomplete_count
from public.league_scorecards;

-- 2) Missing course rating / slope on league event snapshots (post-migration)
select
  count(*)::int as snapshots_total,
  count(*) filter (where course_rating is null or slope_rating is null)::int
    as snapshots_missing_ratings
from public.league_event_handicap_snapshots;

-- 3) Potential duplicate active golf_rounds for a league scorecard
select league_scorecard_id, count(*)::int as active_rounds
from public.golf_rounds
where league_scorecard_id is not null
  and voided_at is null
group by 1
having count(*) > 1;

-- 4) Affected golfers (eligible completed individual cards without an active golf_round)
select count(distinct ls.golfer_id)::int as golfers_missing_round_link
from public.league_scorecards ls
left join public.golf_rounds gr
  on gr.league_scorecard_id = ls.id
 and gr.voided_at is null
where ls.scoring_mode = 'individual'
  and ls.status in ('approved','locked','reviewed')
  and ls.golfer_id is not null
  and ls.gross_total is not null
  and gr.id is null;

-- 5) Existing historical competition result versions (preservation check)
select
  count(*)::int as result_versions,
  count(*) filter (where competition_type = 'league')::int as league_versions,
  count(*) filter (where competition_type = 'tournament')::int as tournament_versions
from public.competition_result_versions;

-- Dry-run note: proposed inserts = potentially_eligible_count minus rows that
-- already have an active golf_rounds link. Proposed handicap changes require
-- chronological recompute per golfer after insert — report deltas in a staging
-- dry-run, never mutate production without explicit approval.
