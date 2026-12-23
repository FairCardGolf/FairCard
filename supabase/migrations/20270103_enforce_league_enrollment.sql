-- Transactional enrollment boundary for league scheduling.
-- Regular golfers must have an active league membership.
-- Registered substitutes need an active clubhouse membership, not league enrollment.
-- Guest substitutes stay on the existing guest path.
-- Clubhouse partnerships may exist without league enrollment.
-- Existing schedule rows are left in place; new writes, publish, and Start Week are blocked
-- until regular golfers are enrolled.
-- Staging only until explicit production approval.

create or replace function public.faircard_golfer_actively_enrolled(
  p_league_id uuid,
  p_golfer_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.league_memberships m
    where m.league_id = p_league_id
      and coalesce(m.golfer_id, m.player_id) = p_golfer_id
      and m.status = 'active'
  );
$$;

create or replace function public.faircard_golfer_active_in_league_clubhouse(
  p_league_id uuid,
  p_golfer_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.leagues l
    join public.clubhouse_memberships cm
      on cm.clubhouse_id = l.clubhouse_id
    where l.id = p_league_id
      and cm.golfer_id = p_golfer_id
      and cm.status = 'active'
  );
$$;

create or replace function public.faircard_guest_active_in_league_clubhouse(
  p_league_id uuid,
  p_guest_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.leagues l
    join public.clubhouse_guest_golfers g
      on g.clubhouse_id = l.clubhouse_id
    where l.id = p_league_id
      and g.id = p_guest_id
      and g.status = 'active'
      and g.archived_at is null
  );
$$;

create or replace function public.faircard_assert_regular_golfer_enrolled(
  p_league_id uuid,
  p_golfer_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_golfer_id is null then
    return;
  end if;
  if not public.faircard_golfer_actively_enrolled(p_league_id, p_golfer_id) then
    raise exception 'faircard_enrollment: regular golfer is not actively enrolled in this league'
      using errcode = 'P0001',
            hint = 'This schedule includes golfers who are not enrolled in this league.';
  end if;
end;
$$;

create or replace function public.faircard_assert_event_regular_golfers_enrolled(
  p_event_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_league_id uuid;
  v_golfer uuid;
begin
  select e.league_id into v_league_id
  from public.league_events e
  where e.id = p_event_id;

  if v_league_id is null then
    raise exception 'faircard_enrollment: league week not found'
      using errcode = 'P0001';
  end if;

  for v_golfer in
    select p.actual_golfer_id
    from public.league_event_matchup_participants p
    where p.league_event_id = p_event_id
      and p.actual_golfer_id is not null
      and coalesce(p.is_substitute, false) = false
      and p.guest_golfer_id is null
    union
    select lpp.player_id
    from public.league_pairing_players lpp
    where lpp.league_event_id = p_event_id
      and lpp.player_id is not null
      and coalesce(lpp.is_substitute, false) = false
      and lpp.guest_golfer_id is null
  loop
    perform public.faircard_assert_regular_golfer_enrolled(v_league_id, v_golfer);
  end loop;
end;
$$;

create or replace function public.faircard_assert_partnership_enrolled(
  p_league_id uuid,
  p_partnership_id uuid
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_league_clubhouse uuid;
  v_partner_clubhouse uuid;
  v_status text;
  v_golfer uuid;
begin
  select clubhouse_id into v_league_clubhouse
  from public.leagues
  where id = p_league_id;

  select clubhouse_id, status
    into v_partner_clubhouse, v_status
  from public.clubhouse_partnerships
  where id = p_partnership_id;

  if v_league_clubhouse is null or v_partner_clubhouse is null then
    raise exception 'faircard_enrollment: partnership or league not found'
      using errcode = 'P0001';
  end if;
  if v_partner_clubhouse is distinct from v_league_clubhouse then
    raise exception 'faircard_enrollment: partnership belongs to another clubhouse'
      using errcode = 'P0001';
  end if;
  if v_status is distinct from 'active' then
    raise exception 'faircard_enrollment: only active partnerships can be assigned'
      using errcode = 'P0001';
  end if;

  for v_golfer in
    select m.golfer_id
    from public.clubhouse_partnership_members m
    where m.partnership_id = p_partnership_id
  loop
    if not public.faircard_golfer_actively_enrolled(p_league_id, v_golfer) then
      raise exception 'faircard_enrollment: partnership contains golfers who are not enrolled in this league'
        using errcode = 'P0001',
              hint = 'This partnership contains golfers who are not enrolled in this league.';
    end if;
  end loop;
end;
$$;

create or replace function public.faircard_enforce_partnership_selection_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.faircard_assert_partnership_enrolled(new.league_id, new.partnership_id);
  return new;
end;
$$;

create or replace function public.faircard_enforce_matchup_participant_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_league_id uuid;
begin
  select e.league_id into v_league_id
  from public.league_events e
  where e.id = new.league_event_id;

  if new.guest_golfer_id is not null then
    if not public.faircard_guest_active_in_league_clubhouse(v_league_id, new.guest_golfer_id) then
      raise exception 'faircard_enrollment: guest substitute is not active in this clubhouse'
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  if coalesce(new.is_substitute, false) then
    if not public.faircard_golfer_active_in_league_clubhouse(v_league_id, new.actual_golfer_id) then
      raise exception 'faircard_enrollment: registered substitute must be an active clubhouse golfer'
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- Existing unenrolled rows may be left unchanged. A new regular assignment,
  -- or a change of the scheduled golfer, requires active league enrollment.
  if tg_op = 'UPDATE'
     and old.actual_golfer_id is not distinct from new.actual_golfer_id
     and coalesce(old.is_substitute, false) = false
     and new.guest_golfer_id is null then
    return new;
  end if;

  perform public.faircard_assert_regular_golfer_enrolled(v_league_id, new.actual_golfer_id);
  return new;
end;
$$;

create or replace function public.faircard_enforce_pairing_player_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_league_id uuid;
  v_event_id uuid;
begin
  v_event_id := new.league_event_id;
  if v_event_id is null then
    select lp.league_event_id into v_event_id
    from public.league_pairings lp
    where lp.id = new.pairing_id;
  end if;

  select e.league_id into v_league_id
  from public.league_events e
  where e.id = v_event_id;

  if new.guest_golfer_id is not null then
    if not public.faircard_guest_active_in_league_clubhouse(v_league_id, new.guest_golfer_id) then
      raise exception 'faircard_enrollment: guest substitute is not active in this clubhouse'
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.player_id is null then
    return new;
  end if;

  if coalesce(new.is_substitute, false) then
    if not public.faircard_golfer_active_in_league_clubhouse(v_league_id, new.player_id) then
      raise exception 'faircard_enrollment: registered substitute must be an active clubhouse golfer'
        using errcode = 'P0001';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE'
     and old.player_id is not distinct from new.player_id
     and coalesce(old.is_substitute, false) = false
     and new.guest_golfer_id is null then
    return new;
  end if;

  perform public.faircard_assert_regular_golfer_enrolled(v_league_id, new.player_id);
  return new;
end;
$$;

create or replace function public.faircard_enforce_publish_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    perform public.faircard_assert_event_regular_golfers_enrolled(new.league_event_id);
  end if;
  return new;
end;
$$;

create or replace function public.faircard_enforce_start_week_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.started_at is not null and old.started_at is null)
     or (new.competition_phase = 'in_progress' and old.competition_phase is distinct from 'in_progress') then
    perform public.faircard_assert_event_regular_golfers_enrolled(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists faircard_partnership_selection_enrollment on public.league_partnership_selections;
create trigger faircard_partnership_selection_enrollment
before insert or update of league_id, partnership_id
on public.league_partnership_selections
for each row
execute function public.faircard_enforce_partnership_selection_enrollment();

drop trigger if exists faircard_matchup_participant_enrollment on public.league_event_matchup_participants;
create trigger faircard_matchup_participant_enrollment
before insert or update of actual_golfer_id, guest_golfer_id, is_substitute, league_event_id
on public.league_event_matchup_participants
for each row
execute function public.faircard_enforce_matchup_participant_enrollment();

drop trigger if exists faircard_pairing_player_enrollment on public.league_pairing_players;
create trigger faircard_pairing_player_enrollment
before insert or update of player_id, guest_golfer_id, is_substitute, league_event_id, pairing_id
on public.league_pairing_players
for each row
execute function public.faircard_enforce_pairing_player_enrollment();

drop trigger if exists faircard_publish_enrollment on public.league_pairings;
create trigger faircard_publish_enrollment
before update of status
on public.league_pairings
for each row
execute function public.faircard_enforce_publish_enrollment();

drop trigger if exists faircard_start_week_enrollment on public.league_events;
create trigger faircard_start_week_enrollment
before update of started_at, competition_phase
on public.league_events
for each row
execute function public.faircard_enforce_start_week_enrollment();

-- Replace partnership selections in one transaction so a rejected enrollment
-- check cannot delete the league's existing selections first.
create or replace function public.faircard_replace_league_partnership_selections(
  p_manager_id uuid,
  p_league_id uuid,
  p_partnership_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public.faircard_assert_manager_league(p_manager_id, p_league_id);

  if p_partnership_ids is not null then
    foreach v_id in array p_partnership_ids loop
      perform public.faircard_assert_partnership_enrolled(p_league_id, v_id);
    end loop;
  end if;

  delete from public.league_partnership_selections
  where league_id = p_league_id;

  if p_partnership_ids is not null then
    insert into public.league_partnership_selections (
      league_id, partnership_id, created_by_manager_id
    )
    select p_league_id, x, p_manager_id
    from unnest(p_partnership_ids) as x;
  end if;
end;
$$;

-- Assert enrollment before Start Week writes handicap snapshots.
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

  if not exists (
    select 1 from public.league_pairings lp
    where lp.league_event_id = p_event_id and lp.status = 'published'
  ) then
    raise exception 'faircard_start: pairings_not_published' using errcode = 'P0001';
  end if;

  perform public.faircard_assert_event_regular_golfers_enrolled(p_event_id);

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

revoke all on function public.faircard_golfer_actively_enrolled(uuid, uuid) from public, anon, authenticated;
revoke all on function public.faircard_golfer_active_in_league_clubhouse(uuid, uuid) from public, anon, authenticated;
revoke all on function public.faircard_guest_active_in_league_clubhouse(uuid, uuid) from public, anon, authenticated;
revoke all on function public.faircard_assert_regular_golfer_enrolled(uuid, uuid) from public, anon, authenticated;
revoke all on function public.faircard_assert_event_regular_golfers_enrolled(uuid) from public, anon, authenticated;
revoke all on function public.faircard_assert_partnership_enrolled(uuid, uuid) from public, anon, authenticated;
revoke all on function public.faircard_replace_league_partnership_selections(uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.faircard_start_league_week_tx(uuid, uuid, uuid, integer, jsonb, timestamptz) from public, anon, authenticated;

grant execute on function public.faircard_replace_league_partnership_selections(uuid, uuid, uuid[]) to service_role;
grant execute on function public.faircard_start_league_week_tx(uuid, uuid, uuid, integer, jsonb, timestamptz) to service_role;
grant execute on function public.faircard_assert_event_regular_golfers_enrolled(uuid) to service_role;
grant execute on function public.faircard_assert_partnership_enrolled(uuid, uuid) to service_role;
