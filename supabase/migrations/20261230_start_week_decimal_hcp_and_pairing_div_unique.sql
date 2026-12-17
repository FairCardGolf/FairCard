-- 1) Persist decimal payout / match-play handicaps in faircard_start_league_week_tx.
-- 2) Pairing group_number uniqueness is per division (mirrors matchup slot uniqueness).
-- Additive / backward-compatible. Staging only until explicit production approval.

-- ---------------------------------------------------------------------------
-- Pairings: unique group number per division (or undivided event)
-- ---------------------------------------------------------------------------
alter table public.league_pairings
  drop constraint if exists league_pairings_league_event_id_group_number_key;

create unique index if not exists league_pairings_event_division_group_uidx
  on public.league_pairings (
    league_event_id,
    coalesce(division_id, '00000000-0000-0000-0000-000000000000'::uuid),
    group_number
  );

comment on index public.league_pairings_event_division_group_uidx is
  'Pairing group numbers are unique within a division (or undivided event).';

-- ---------------------------------------------------------------------------
-- Start Week: write payout_playing_handicap + match_play_playing_handicap
-- ---------------------------------------------------------------------------
create or replace function public.faircard_start_league_week_tx(
  p_manager_id uuid,
  p_league_id uuid,
  p_event_id uuid,
  p_expected_revision integer,
  p_snapshots jsonb,
  p_started_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_rev int;
  v_phase text;
  v_started timestamptz;
  v_finalized timestamptz;
  v_snap jsonb;
  v_locked int := 0;
  v_now timestamptz := coalesce(p_started_at, now());
  v_sched_keys text[];
  v_pair_keys text[];
begin
  perform public.faircard_assert_manager_league(p_manager_id, p_league_id);
  perform public.faircard_lock_league_event(p_event_id);

  select e.schedule_revision, e.competition_phase, e.started_at, e.finalized_at
    into v_rev, v_phase, v_started, v_finalized
  from public.league_events e
  where e.id = p_event_id and e.league_id = p_league_id
  for update;

  if not found then
    raise exception 'faircard_start: league week not found' using errcode = 'P0001';
  end if;

  if v_rev is distinct from p_expected_revision then
    raise exception 'faircard_start: schedule_revision_conflict'
      using errcode = 'P0001',
            hint = format('expected=%s actual=%s', p_expected_revision, v_rev);
  end if;

  if v_finalized is not null or v_phase = 'finalized' then
    raise exception 'faircard_start: already_finalized' using errcode = 'P0001';
  end if;

  if v_started is not null or v_phase in ('in_progress', 'ready_to_finalize') then
    return jsonb_build_object(
      'ok', true,
      'already_started', true,
      'locked_count', 0,
      'schedule_revision', v_rev,
      'started_at', v_started
    );
  end if;

  -- Require published pairings consistent with schedule (same checks as before).
  if not exists (
    select 1 from public.league_pairings lp
    where lp.league_event_id = p_event_id and lp.status = 'published'
  ) then
    raise exception 'faircard_start: pairings_not_published' using errcode = 'P0001';
  end if;

  select array_agg(key order by key) into v_sched_keys
  from (
    select coalesce(p.actual_golfer_id::text, 'g:' || p.guest_golfer_id::text) as key
    from public.league_event_matchup_participants p
    where p.league_event_id = p_event_id
      and (p.actual_golfer_id is not null or p.guest_golfer_id is not null)
  ) s;

  select array_agg(key order by key) into v_pair_keys
  from (
    select coalesce(lpp.player_id::text, 'g:' || lpp.guest_golfer_id::text) as key
    from public.league_pairing_players lpp
    join public.league_pairings lp on lp.id = lpp.pairing_id
    where lp.league_event_id = p_event_id
      and lp.status = 'published'
      and (lpp.player_id is not null or lpp.guest_golfer_id is not null)
  ) p;

  if coalesce(v_sched_keys, array[]::text[]) is distinct from coalesce(v_pair_keys, array[]::text[]) then
    raise exception 'faircard_start: schedule_pairings_inconsistent' using errcode = 'P0001';
  end if;

  if p_snapshots is not null and jsonb_typeof(p_snapshots) = 'array' then
    for v_snap in select * from jsonb_array_elements(p_snapshots)
    loop
      insert into public.league_event_handicap_snapshots (
        id, league_id, league_event_id, clubhouse_id,
        golfer_id, guest_golfer_id, partnership_id,
        matchup_participant_id, is_substitute,
        frozen_handicap_index, course_handicap, playing_handicap,
        match_play_playing_handicap, payout_playing_handicap,
        course_rating, slope_rating, tee_par, holes, allowance_pct,
        tee_selection, locked_at, locked_by_manager_id,
        source_faircard_handicap, source_handicap_status
      ) values (
        coalesce(nullif(v_snap->>'id', '')::uuid, gen_random_uuid()),
        p_league_id,
        p_event_id,
        (select clubhouse_id from public.leagues where id = p_league_id),
        nullif(v_snap->>'golfer_id', '')::uuid,
        nullif(v_snap->>'guest_golfer_id', '')::uuid,
        nullif(v_snap->>'partnership_id', '')::uuid,
        nullif(v_snap->>'matchup_participant_id', '')::uuid,
        coalesce((v_snap->>'is_substitute')::boolean, false),
        coalesce(nullif(v_snap->>'frozen_handicap_index', '')::numeric, 0),
        nullif(v_snap->>'course_handicap', '')::numeric,
        nullif(v_snap->>'playing_handicap', '')::numeric,
        nullif(v_snap->>'match_play_playing_handicap', '')::int,
        nullif(v_snap->>'payout_playing_handicap', '')::numeric,
        nullif(v_snap->>'course_rating', '')::numeric,
        nullif(v_snap->>'slope_rating', '')::int,
        nullif(v_snap->>'tee_par', '')::int,
        coalesce((v_snap->>'holes')::int, 18),
        coalesce((v_snap->>'allowance_pct')::int, 100),
        nullif(v_snap->>'tee_selection', ''),
        v_now,
        p_manager_id,
        nullif(v_snap->>'source_faircard_handicap', '')::numeric,
        nullif(v_snap->>'source_handicap_status', '')
      )
      on conflict do nothing;
      v_locked := v_locked + 1;
    end loop;
  end if;

  update public.league_events
  set competition_phase = 'in_progress',
      started_at = v_now,
      started_by_manager_id = p_manager_id,
      schedule_revision = schedule_revision + 1,
      updated_at = v_now
  where id = p_event_id
  returning schedule_revision into v_rev;

  return jsonb_build_object(
    'ok', true,
    'already_started', false,
    'locked_count', v_locked,
    'schedule_revision', v_rev,
    'started_at', v_now
  );
end;
$function$;

revoke all on function public.faircard_start_league_week_tx(uuid, uuid, uuid, integer, jsonb, timestamptz) from public;
grant execute on function public.faircard_start_league_week_tx(uuid, uuid, uuid, integer, jsonb, timestamptz) to service_role;
