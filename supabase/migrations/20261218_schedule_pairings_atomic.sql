-- Additive: atomic Schedule↔Pairings apply with in-transaction advisory locks
-- and optimistic schedule_revision. Safe alongside currently deployed Hub
-- (new columns default; new RPCs unused until Hub deploy).
-- Preserves C0–C8: security definer, fixed search_path, service_role EXECUTE only.
-- Does NOT reconcile orphan production pairings or rewrite historical scorecards.

begin;

-- ---------------------------------------------------------------------------
-- 1) Optimistic concurrency revision on league weeks
-- ---------------------------------------------------------------------------
alter table public.league_events
  add column if not exists schedule_revision integer not null default 1;

alter table public.league_events
  drop constraint if exists league_events_schedule_revision_check;

alter table public.league_events
  add constraint league_events_schedule_revision_check
  check (schedule_revision >= 1);

comment on column public.league_events.schedule_revision is
  'Optimistic concurrency token for Schedule/Pairings mutations.';

-- ---------------------------------------------------------------------------
-- 2) Auth helper: manager must belong to the league clubhouse
-- ---------------------------------------------------------------------------
create or replace function public.faircard_assert_manager_league(
  p_manager_id uuid,
  p_league_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clubhouse_id uuid;
  v_league_clubhouse uuid;
  v_ok boolean;
begin
  if p_manager_id is null or p_league_id is null then
    raise exception 'faircard_auth: manager and league are required'
      using errcode = 'P0001';
  end if;

  select m.clubhouse_id into v_clubhouse_id
  from public.managers m
  where m.id = p_manager_id;

  select exists (
    select 1
    from public.clubhouse_managers cm
    where cm.manager_id = p_manager_id
      and (v_clubhouse_id is null or cm.clubhouse_id = v_clubhouse_id)
  ) into v_ok;

  if not coalesce(v_ok, false) then
    raise exception 'faircard_auth: manager is not authorized for a clubhouse'
      using errcode = 'P0001';
  end if;

  -- Prefer clubhouse_managers row; fall back to managers.clubhouse_id
  select cm.clubhouse_id into v_clubhouse_id
  from public.clubhouse_managers cm
  where cm.manager_id = p_manager_id
  order by cm.created_at asc
  limit 1;

  if v_clubhouse_id is null then
    select m.clubhouse_id into v_clubhouse_id
    from public.managers m
    where m.id = p_manager_id;
  end if;

  select l.clubhouse_id into v_league_clubhouse
  from public.leagues l
  where l.id = p_league_id;

  if v_league_clubhouse is null or v_clubhouse_id is null
     or v_league_clubhouse <> v_clubhouse_id then
    raise exception 'faircard_auth: league is outside this manager clubhouse'
      using errcode = 'P0001';
  end if;

  return v_clubhouse_id;
end;
$$;

revoke all on function public.faircard_assert_manager_league(uuid, uuid) from public;
grant execute on function public.faircard_assert_manager_league(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3) Protection check (started / scored / finalized / handicap locks)
-- ---------------------------------------------------------------------------
create or replace function public.faircard_event_is_protected(p_event_id uuid)
returns table(is_protected boolean, reason text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phase text;
  v_started timestamptz;
  v_finalized timestamptz;
  v_cards int;
  v_snaps int;
begin
  select e.competition_phase, e.started_at, e.finalized_at
    into v_phase, v_started, v_finalized
  from public.league_events e
  where e.id = p_event_id;

  if not found then
    return query select true, 'League week not found.'::text;
    return;
  end if;

  if v_finalized is not null or v_phase = 'finalized' then
    return query select true,
      'This week is finalized. Use audited correction workflows.'::text;
    return;
  end if;

  if v_started is not null
     or v_phase in ('in_progress', 'ready_to_finalize') then
    return query select true,
      'This week has started (handicaps locked). Use audited substitute/correction workflows.'::text;
    return;
  end if;

  select count(*)::int into v_cards
  from public.league_scorecards s
  where s.league_event_id = p_event_id;
  if v_cards > 0 then
    return query select true,
      'This week already has scorecards. Use audited correction workflows.'::text;
    return;
  end if;

  select count(*)::int into v_snaps
  from public.league_event_handicap_snapshots h
  where h.league_event_id = p_event_id;
  if v_snaps > 0 then
    return query select true,
      'This week has handicap locks. Use audited correction workflows.'::text;
    return;
  end if;

  return query select false, null::text;
end;
$$;

revoke all on function public.faircard_event_is_protected(uuid) from public;
grant execute on function public.faircard_event_is_protected(uuid) to service_role;

-- Keep legacy lock helper but document that it only helps inside a larger txn.
create or replace function public.faircard_lock_league_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text, 0));
end;
$$;

revoke all on function public.faircard_lock_league_event(uuid) from public;
grant execute on function public.faircard_lock_league_event(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4) Internal: sync draft pairings from current matchups (caller holds lock)
-- ---------------------------------------------------------------------------
create or replace function public.faircard_sync_pairings_from_matchups(
  p_event_id uuid,
  p_starting_hole integer,
  p_confirm_published boolean,
  p_fail_point text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_was_published boolean := false;
  v_now timestamptz := now();
  v_matchup record;
  v_pairing_id uuid;
  v_existing_id uuid;
  v_used uuid[] := array[]::uuid[];
  v_slot int;
  v_part record;
  v_player_id uuid;
  v_team_slot int;
  v_display text;
  v_row_id uuid;
  v_count int := 0;
  v_keep_player_ids uuid[];
  v_sched_keys text[];
  v_pair_keys text[];
  v_only_sched text[];
  v_only_pair text[];
begin
  select exists (
    select 1 from public.league_pairings lp
    where lp.league_event_id = p_event_id and lp.status = 'published'
  ) into v_was_published;

  if v_was_published and not coalesce(p_confirm_published, false) then
    raise exception 'faircard_sync: published_confirm_required'
      using errcode = 'P0001',
            hint = 'Published Pairings exist. Confirm to update groups and return them to draft.';
  end if;

  if p_fail_point = 'after_schedule' then
    raise exception 'faircard_fail_point: after_schedule' using errcode = 'P0001';
  end if;

  -- Park existing pairings at high group numbers to avoid unique conflicts
  update public.league_pairings lp
  set group_number = 9000 + lp.group_number,
      updated_at = v_now
  where lp.league_event_id = p_event_id;

  for v_matchup in
    select m.*
    from public.league_event_matchups m
    where m.league_event_id = p_event_id
    order by m.slot_index
  loop
    v_count := v_count + 1;
    v_pairing_id := v_matchup.pairing_id;

    if v_pairing_id is null
       or not exists (
         select 1 from public.league_pairings p
         where p.id = v_pairing_id and p.league_event_id = p_event_id
       ) then
      -- Reuse by parked group, else create
      select p.id into v_existing_id
      from public.league_pairings p
      where p.league_event_id = p_event_id
        and not (p.id = any (v_used))
      order by p.group_number
      limit 1;

      if v_existing_id is not null then
        v_pairing_id := v_existing_id;
      else
        v_pairing_id := gen_random_uuid();
        insert into public.league_pairings (
          id, league_event_id, group_number, starting_hole, tee_time,
          status, label, published_at, created_at, updated_at
        ) values (
          v_pairing_id, p_event_id, v_matchup.slot_index,
          coalesce(p_starting_hole, 1), v_matchup.tee_time,
          'draft', coalesce(v_matchup.label, 'Group ' || v_matchup.slot_index),
          null, v_now, v_now
        );
      end if;
    end if;

    v_used := array_append(v_used, v_pairing_id);

    update public.league_pairings
    set group_number = v_matchup.slot_index,
        starting_hole = coalesce(p_starting_hole, 1),
        tee_time = v_matchup.tee_time,
        label = coalesce(v_matchup.label, 'Group ' || v_matchup.slot_index),
        status = 'draft',
        published_at = null,
        updated_at = v_now
    where id = v_pairing_id
      and league_event_id = p_event_id;

    update public.league_event_matchups
    set pairing_id = v_pairing_id,
        updated_at = v_now
    where id = v_matchup.id
      and league_event_id = p_event_id;

    if p_fail_point = 'after_pairings' and v_count = 1 then
      raise exception 'faircard_fail_point: after_pairings' using errcode = 'P0001';
    end if;

    -- Sync players for this pairing from participants
    v_team_slot := 1;
    v_keep_player_ids := array[]::uuid[];

    for v_part in
      select *
      from public.league_event_matchup_participants p
      where p.matchup_id = v_matchup.id
      order by p.side, p.created_at
    loop
      if v_part.actual_golfer_id is null and v_part.guest_golfer_id is null then
        continue;
      end if;

      v_display := trim(both from coalesce(v_part.display_first_name, '') || ' ' || coalesce(v_part.display_last_name, ''));
      if v_display = '' then
        v_display := 'Golfer';
      end if;
      if v_part.is_substitute then
        v_display := v_display || ' (SUB)';
      end if;

      select lpp.id into v_row_id
      from public.league_pairing_players lpp
      where lpp.pairing_id = v_pairing_id
        and (
          (v_part.id is not null and lpp.matchup_participant_id = v_part.id)
          or (v_part.actual_golfer_id is not null and lpp.player_id = v_part.actual_golfer_id)
          or (v_part.guest_golfer_id is not null and lpp.guest_golfer_id = v_part.guest_golfer_id)
        )
      order by case when lpp.matchup_participant_id = v_part.id then 0 else 1 end
      limit 1;

      if v_row_id is null then
        v_row_id := gen_random_uuid();
        insert into public.league_pairing_players (
          id, pairing_id, league_event_id, player_id, guest_golfer_id,
          original_golfer_id, is_substitute, replaced_golfer_id, handicap_snapshot,
          matchup_participant_id, partnership_id, display_name, team_slot
        ) values (
          v_row_id, v_pairing_id, p_event_id,
          case when v_part.guest_golfer_id is not null then null else v_part.actual_golfer_id end,
          v_part.guest_golfer_id,
          v_part.original_golfer_id, v_part.is_substitute, v_part.replaced_golfer_id,
          v_part.handicap_snapshot, v_part.id, v_part.partnership_id,
          v_display, v_team_slot
        );
      else
        update public.league_pairing_players
        set league_event_id = p_event_id,
            player_id = case when v_part.guest_golfer_id is not null then null else v_part.actual_golfer_id end,
            guest_golfer_id = v_part.guest_golfer_id,
            original_golfer_id = v_part.original_golfer_id,
            is_substitute = v_part.is_substitute,
            replaced_golfer_id = v_part.replaced_golfer_id,
            handicap_snapshot = v_part.handicap_snapshot,
            matchup_participant_id = v_part.id,
            partnership_id = v_part.partnership_id,
            display_name = v_display,
            team_slot = v_team_slot
        where id = v_row_id;
      end if;

      v_keep_player_ids := array_append(v_keep_player_ids, v_row_id);
      v_team_slot := v_team_slot + 1;

      if p_fail_point = 'after_substitute' and v_part.is_substitute then
        raise exception 'faircard_fail_point: after_substitute' using errcode = 'P0001';
      end if;
    end loop;

    if p_fail_point = 'after_participants' and v_count = 1 then
      raise exception 'faircard_fail_point: after_participants' using errcode = 'P0001';
    end if;

    delete from public.league_pairing_players lpp
    where lpp.pairing_id = v_pairing_id
      and not (lpp.id = any (v_keep_player_ids));
  end loop;

  -- Remove orphan pairings not reused (only when unprotected caller already gated)
  delete from public.league_pairing_players lpp
  using public.league_pairings lp
  where lpp.pairing_id = lp.id
    and lp.league_event_id = p_event_id
    and not (lp.id = any (v_used));

  delete from public.league_pairings lp
  where lp.league_event_id = p_event_id
    and not (lp.id = any (v_used));

  if v_was_published then
    update public.league_pairings
    set status = 'draft', published_at = null, updated_at = v_now
    where league_event_id = p_event_id;

    if p_fail_point = 'after_publish_status' then
      raise exception 'faircard_fail_point: after_publish_status' using errcode = 'P0001';
    end if;
  end if;

  -- Final consistency: schedule keys vs draft/all pairing keys after sync
  select coalesce(array_agg(k order by k), array[]::text[]) into v_sched_keys
  from (
    select distinct
      case
        when p.guest_golfer_id is not null then 'guest:' || p.guest_golfer_id::text
        when p.actual_golfer_id is not null then 'g:' || p.actual_golfer_id::text
      end as k
    from public.league_event_matchup_participants p
    where p.league_event_id = p_event_id
      and (p.actual_golfer_id is not null or p.guest_golfer_id is not null)
  ) s
  where k is not null;

  select coalesce(array_agg(k order by k), array[]::text[]) into v_pair_keys
  from (
    select distinct
      case
        when lpp.guest_golfer_id is not null then 'guest:' || lpp.guest_golfer_id::text
        when lpp.player_id is not null then 'g:' || lpp.player_id::text
      end as k
    from public.league_pairing_players lpp
    join public.league_pairings lp on lp.id = lpp.pairing_id
    where lp.league_event_id = p_event_id
  ) s
  where k is not null;

  select coalesce(array_agg(x), array[]::text[]) into v_only_sched
  from unnest(v_sched_keys) x
  where not (x = any (v_pair_keys));

  select coalesce(array_agg(x), array[]::text[]) into v_only_pair
  from unnest(v_pair_keys) x
  where not (x = any (v_sched_keys));

  if cardinality(v_only_sched) > 0 or cardinality(v_only_pair) > 0 then
    raise exception 'faircard_sync: consistency_failed'
      using errcode = 'P0001',
            detail = format('only_schedule=%s only_pairings=%s', v_only_sched, v_only_pair);
  end if;

  if p_fail_point = 'before_commit' then
    raise exception 'faircard_fail_point: before_commit' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'pairing_count', v_count,
    'unpublished_for_review', v_was_published
  );
end;
$$;

revoke all on function public.faircard_sync_pairings_from_matchups(uuid, integer, boolean, text) from public;
grant execute on function public.faircard_sync_pairings_from_matchups(uuid, integer, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5) Atomic apply: replace week schedule snapshot + sync pairings
-- ---------------------------------------------------------------------------
create or replace function public.faircard_apply_week_schedule_revision(
  p_manager_id uuid,
  p_league_id uuid,
  p_event_id uuid,
  p_expected_revision integer,
  p_matchups jsonb,
  p_confirm_published boolean default false,
  p_allow_protected boolean default false,
  p_fail_point text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clubhouse uuid;
  v_rev int;
  v_starting_hole int;
  v_prot boolean;
  v_prot_reason text;
  v_sync jsonb;
  v_m jsonb;
  v_p jsonb;
  v_matchup_id uuid;
  v_part_id uuid;
  v_keep_matchups uuid[] := array[]::uuid[];
  v_keep_parts uuid[] := array[]::uuid[];
  v_now timestamptz := now();
  v_seen_golfers uuid[] := array[]::uuid[];
  v_seen_guests uuid[] := array[]::uuid[];
  v_g uuid;
  v_guest uuid;
begin
  v_clubhouse := public.faircard_assert_manager_league(p_manager_id, p_league_id);

  if not exists (
    select 1 from public.league_events e
    where e.id = p_event_id and e.league_id = p_league_id
  ) then
    raise exception 'faircard_apply: league week not found' using errcode = 'P0001';
  end if;

  -- Transaction-scoped advisory lock (held until commit/rollback)
  perform public.faircard_lock_league_event(p_event_id);

  select e.schedule_revision into v_rev
  from public.league_events e
  where e.id = p_event_id
  for update;

  if v_rev is distinct from p_expected_revision then
    raise exception 'faircard_apply: schedule_revision_conflict'
      using errcode = 'P0001',
            hint = format('expected=%s actual=%s', p_expected_revision, v_rev);
  end if;

  select p.is_protected, p.reason into v_prot, v_prot_reason
  from public.faircard_event_is_protected(p_event_id) p;

  if v_prot and not coalesce(p_allow_protected, false) then
    raise exception 'faircard_apply: week_protected'
      using errcode = 'P0001', hint = coalesce(v_prot_reason, 'Week is protected.');
  end if;

  select coalesce(l.starting_hole, 1) into v_starting_hole
  from public.leagues l
  where l.id = p_league_id;

  if p_fail_point = 'before_schedule' then
    raise exception 'faircard_fail_point: before_schedule' using errcode = 'P0001';
  end if;

  if p_matchups is null or jsonb_typeof(p_matchups) <> 'array' then
    raise exception 'faircard_apply: matchups must be a JSON array' using errcode = 'P0001';
  end if;

  -- Duplicate validation across payload
  for v_m in select * from jsonb_array_elements(p_matchups)
  loop
    for v_p in select * from jsonb_array_elements(coalesce(v_m->'participants', '[]'::jsonb))
    loop
      v_g := nullif(v_p->>'actual_golfer_id', '')::uuid;
      v_guest := nullif(v_p->>'guest_golfer_id', '')::uuid;
      if v_g is not null then
        if v_g = any (v_seen_golfers) then
          raise exception 'faircard_apply: duplicate_golfer'
            using errcode = 'P0001', hint = v_g::text;
        end if;
        v_seen_golfers := array_append(v_seen_golfers, v_g);
      end if;
      if v_guest is not null then
        if v_guest = any (v_seen_guests) then
          raise exception 'faircard_apply: duplicate_guest'
            using errcode = 'P0001', hint = v_guest::text;
        end if;
        v_seen_guests := array_append(v_seen_guests, v_guest);
      end if;
    end loop;
  end loop;

  -- Upsert matchups + participants
  for v_m in select * from jsonb_array_elements(p_matchups)
  loop
    v_matchup_id := coalesce(nullif(v_m->>'id', '')::uuid, gen_random_uuid());
    v_keep_matchups := array_append(v_keep_matchups, v_matchup_id);

    insert into public.league_event_matchups (
      id, league_id, league_event_id, pairing_id, session_index, slot_index,
      tee_time, partnership_a_id, partnership_b_id, is_bye, label, updated_at
    ) values (
      v_matchup_id,
      p_league_id,
      p_event_id,
      nullif(v_m->>'pairing_id', '')::uuid,
      coalesce((v_m->>'session_index')::int, 0),
      (v_m->>'slot_index')::int,
      nullif(v_m->>'tee_time', ''),
      nullif(v_m->>'partnership_a_id', '')::uuid,
      nullif(v_m->>'partnership_b_id', '')::uuid,
      coalesce((v_m->>'is_bye')::boolean, false),
      nullif(v_m->>'label', ''),
      v_now
    )
    on conflict (id) do update set
      session_index = excluded.session_index,
      slot_index = excluded.slot_index,
      tee_time = excluded.tee_time,
      partnership_a_id = excluded.partnership_a_id,
      partnership_b_id = excluded.partnership_b_id,
      is_bye = excluded.is_bye,
      label = excluded.label,
      updated_at = v_now
    where public.league_event_matchups.league_event_id = p_event_id
      and public.league_event_matchups.league_id = p_league_id;

    v_keep_parts := array[]::uuid[];
    for v_p in select * from jsonb_array_elements(coalesce(v_m->'participants', '[]'::jsonb))
    loop
      v_part_id := coalesce(nullif(v_p->>'id', '')::uuid, gen_random_uuid());
      v_keep_parts := array_append(v_keep_parts, v_part_id);

      insert into public.league_event_matchup_participants (
        id, matchup_id, league_event_id, side, partnership_id,
        original_golfer_id, actual_golfer_id, guest_golfer_id,
        is_substitute, replaced_golfer_id, handicap_snapshot,
        display_first_name, display_last_name, updated_at
      ) values (
        v_part_id,
        v_matchup_id,
        p_event_id,
        v_p->>'side',
        nullif(v_p->>'partnership_id', '')::uuid,
        nullif(v_p->>'original_golfer_id', '')::uuid,
        nullif(v_p->>'actual_golfer_id', '')::uuid,
        nullif(v_p->>'guest_golfer_id', '')::uuid,
        coalesce((v_p->>'is_substitute')::boolean, false),
        nullif(v_p->>'replaced_golfer_id', '')::uuid,
        nullif(v_p->>'handicap_snapshot', '')::numeric,
        coalesce(v_p->>'display_first_name', ''),
        coalesce(v_p->>'display_last_name', ''),
        v_now
      )
      on conflict (id) do update set
        side = excluded.side,
        partnership_id = excluded.partnership_id,
        original_golfer_id = excluded.original_golfer_id,
        actual_golfer_id = excluded.actual_golfer_id,
        guest_golfer_id = excluded.guest_golfer_id,
        is_substitute = excluded.is_substitute,
        replaced_golfer_id = excluded.replaced_golfer_id,
        handicap_snapshot = excluded.handicap_snapshot,
        display_first_name = excluded.display_first_name,
        display_last_name = excluded.display_last_name,
        updated_at = v_now
      where public.league_event_matchup_participants.league_event_id = p_event_id
        and public.league_event_matchup_participants.matchup_id = v_matchup_id;
    end loop;

    delete from public.league_event_matchup_participants p
    where p.matchup_id = v_matchup_id
      and p.league_event_id = p_event_id
      and not (p.id = any (v_keep_parts));
  end loop;

  delete from public.league_event_matchups m
  where m.league_event_id = p_event_id
    and m.league_id = p_league_id
    and not (m.id = any (v_keep_matchups));

  -- Sync pairings inside same transaction
  v_sync := public.faircard_sync_pairings_from_matchups(
    p_event_id,
    v_starting_hole,
    p_confirm_published,
    p_fail_point
  );

  update public.league_events
  set schedule_revision = schedule_revision + 1,
      updated_at = v_now
  where id = p_event_id;

  select schedule_revision into v_rev
  from public.league_events
  where id = p_event_id;

  return jsonb_build_object(
    'ok', true,
    'schedule_revision', v_rev,
    'pairing_count', v_sync->>'pairing_count',
    'unpublished_for_review', (v_sync->>'unpublished_for_review')::boolean,
    'clubhouse_id', v_clubhouse
  );
end;
$$;

revoke all on function public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text) from public;
grant execute on function public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- 6) Multi-week apply with deterministic lock ordering
-- ---------------------------------------------------------------------------
create or replace function public.faircard_apply_season_schedule_revisions(
  p_manager_id uuid,
  p_league_id uuid,
  p_weeks jsonb,
  p_confirm_published boolean default false,
  p_fail_point text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_week jsonb;
  v_event_id uuid;
  v_ids uuid[];
  v_id uuid;
  v_results jsonb := '[]'::jsonb;
  v_one jsonb;
begin
  perform public.faircard_assert_manager_league(p_manager_id, p_league_id);

  if p_weeks is null or jsonb_typeof(p_weeks) <> 'array' then
    raise exception 'faircard_season: weeks must be a JSON array' using errcode = 'P0001';
  end if;

  select array_agg((w->>'event_id')::uuid order by (w->>'event_id')::uuid)
    into v_ids
  from jsonb_array_elements(p_weeks) w;

  -- Acquire locks in deterministic UUID order to avoid deadlocks
  if v_ids is not null then
    foreach v_id in array v_ids
    loop
      perform public.faircard_lock_league_event(v_id);
    end loop;
  end if;

  for v_week in
    select * from jsonb_array_elements(p_weeks) w
    order by (w->>'event_id')::text
  loop
    v_event_id := (v_week->>'event_id')::uuid;
    v_one := public.faircard_apply_week_schedule_revision(
      p_manager_id,
      p_league_id,
      v_event_id,
      (v_week->>'expected_revision')::int,
      v_week->'matchups',
      p_confirm_published,
      false,
      p_fail_point
    );
    v_results := v_results || jsonb_build_array(v_one);
  end loop;

  return jsonb_build_object('ok', true, 'weeks', v_results);
end;
$$;

revoke all on function public.faircard_apply_season_schedule_revisions(uuid, uuid, jsonb, boolean, text) from public;
grant execute on function public.faircard_apply_season_schedule_revisions(uuid, uuid, jsonb, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- 7) Publish pairings under the same lock + revision
-- ---------------------------------------------------------------------------
create or replace function public.faircard_publish_league_pairings(
  p_manager_id uuid,
  p_league_id uuid,
  p_event_id uuid,
  p_expected_revision integer,
  p_publish boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rev int;
  v_now timestamptz := now();
  v_has_schedule boolean;
  v_prot boolean;
  v_prot_reason text;
begin
  perform public.faircard_assert_manager_league(p_manager_id, p_league_id);

  if not exists (
    select 1 from public.league_events e
    where e.id = p_event_id and e.league_id = p_league_id
  ) then
    raise exception 'faircard_publish: league week not found' using errcode = 'P0001';
  end if;

  perform public.faircard_lock_league_event(p_event_id);

  select e.schedule_revision into v_rev
  from public.league_events e
  where e.id = p_event_id
  for update;

  if v_rev is distinct from p_expected_revision then
    raise exception 'faircard_publish: schedule_revision_conflict'
      using errcode = 'P0001',
            hint = format('expected=%s actual=%s', p_expected_revision, v_rev);
  end if;

  -- Publishing after finalize is blocked; draft downgrade also blocked when finalized
  select p.is_protected, p.reason into v_prot, v_prot_reason
  from public.faircard_event_is_protected(p_event_id) p;
  if v_prot and exists (
    select 1 from public.league_events e
    where e.id = p_event_id
      and (e.finalized_at is not null or e.competition_phase = 'finalized')
  ) then
    raise exception 'faircard_publish: week_finalized'
      using errcode = 'P0001', hint = coalesce(v_prot_reason, 'Week is finalized.');
  end if;

  if p_publish then
    select exists (
      select 1 from public.league_event_matchup_participants p
      where p.league_event_id = p_event_id
    ) into v_has_schedule;

    if v_has_schedule then
      -- Ensure draft pairings match schedule before publish
      perform public.faircard_sync_pairings_from_matchups(
        p_event_id,
        coalesce((select starting_hole from public.leagues where id = p_league_id), 1),
        true,
        null
      );
    end if;

    update public.league_pairings
    set status = 'published',
        published_at = v_now,
        updated_at = v_now
    where league_event_id = p_event_id;
  else
    update public.league_pairings
    set status = 'draft',
        published_at = null,
        updated_at = v_now
    where league_event_id = p_event_id;
  end if;

  update public.league_events
  set schedule_revision = schedule_revision + 1,
      updated_at = v_now
  where id = p_event_id
  returning schedule_revision into v_rev;

  return jsonb_build_object(
    'ok', true,
    'schedule_revision', v_rev,
    'published', p_publish
  );
end;
$$;

revoke all on function public.faircard_publish_league_pairings(uuid, uuid, uuid, integer, boolean) from public;
grant execute on function public.faircard_publish_league_pairings(uuid, uuid, uuid, integer, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 8) Start-week lock gate: validates revision + consistency, bumps revision
--    (handicap snapshot rows still written by Hub after this returns inside
--     a follow-up — use faircard_start_league_week_tx for full atomicity)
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
set search_path = public
as $$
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

  -- Consistency vs published pairings when schedule exists
  select coalesce(array_agg(k order by k), array[]::text[]) into v_sched_keys
  from (
    select distinct
      case
        when p.guest_golfer_id is not null then 'guest:' || p.guest_golfer_id::text
        when p.actual_golfer_id is not null then 'g:' || p.actual_golfer_id::text
      end as k
    from public.league_event_matchup_participants p
    where p.league_event_id = p_event_id
  ) s where k is not null;

  if cardinality(v_sched_keys) > 0 then
    if not exists (
      select 1 from public.league_pairings lp
      where lp.league_event_id = p_event_id and lp.status = 'published'
    ) then
      raise exception 'faircard_start: pairings_not_published' using errcode = 'P0001';
    end if;

    select coalesce(array_agg(k order by k), array[]::text[]) into v_pair_keys
    from (
      select distinct
        case
          when lpp.guest_golfer_id is not null then 'guest:' || lpp.guest_golfer_id::text
          when lpp.player_id is not null then 'g:' || lpp.player_id::text
        end as k
      from public.league_pairing_players lpp
      join public.league_pairings lp on lp.id = lpp.pairing_id
      where lp.league_event_id = p_event_id and lp.status = 'published'
    ) s where k is not null;

    if v_sched_keys is distinct from v_pair_keys then
      raise exception 'faircard_start: schedule_pairings_inconsistent' using errcode = 'P0001';
    end if;
  end if;

  if p_snapshots is not null and jsonb_typeof(p_snapshots) = 'array' then
    for v_snap in select * from jsonb_array_elements(p_snapshots)
    loop
      insert into public.league_event_handicap_snapshots (
        id, league_id, league_event_id, clubhouse_id,
        golfer_id, guest_golfer_id, partnership_id,
        matchup_participant_id, is_substitute,
        frozen_handicap_index, course_handicap, playing_handicap,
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
$$;

revoke all on function public.faircard_start_league_week_tx(uuid, uuid, uuid, integer, jsonb, timestamptz) from public;
grant execute on function public.faircard_start_league_week_tx(uuid, uuid, uuid, integer, jsonb, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 9) Finalize stamp under the same advisory lock + revision bump
--    (handicap processing remains in Hub; this serializes the phase transition)
-- ---------------------------------------------------------------------------
create or replace function public.faircard_finalize_league_week_tx(
  p_manager_id uuid,
  p_league_id uuid,
  p_event_id uuid,
  p_expected_revision integer,
  p_handicap_process_status text default 'processed',
  p_finalized_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rev int;
  v_phase text;
  v_finalized timestamptz;
  v_now timestamptz := coalesce(p_finalized_at, now());
begin
  perform public.faircard_assert_manager_league(p_manager_id, p_league_id);
  perform public.faircard_lock_league_event(p_event_id);

  select e.schedule_revision, e.competition_phase, e.finalized_at
    into v_rev, v_phase, v_finalized
  from public.league_events e
  where e.id = p_event_id and e.league_id = p_league_id
  for update;

  if not found then
    raise exception 'faircard_finalize: league week not found' using errcode = 'P0001';
  end if;

  if v_rev is distinct from p_expected_revision then
    raise exception 'faircard_finalize: schedule_revision_conflict'
      using errcode = 'P0001',
            hint = format('expected=%s actual=%s', p_expected_revision, v_rev);
  end if;

  if v_finalized is not null or v_phase = 'finalized' then
    return jsonb_build_object(
      'ok', true,
      'already_finalized', true,
      'schedule_revision', v_rev,
      'finalized_at', v_finalized
    );
  end if;

  update public.league_events
  set competition_phase = 'finalized',
      status = 'completed',
      finalized_at = v_now,
      finalized_by_manager_id = p_manager_id,
      handicap_process_status = coalesce(p_handicap_process_status, 'processed'),
      schedule_revision = schedule_revision + 1,
      updated_at = v_now
  where id = p_event_id
  returning schedule_revision into v_rev;

  return jsonb_build_object(
    'ok', true,
    'already_finalized', false,
    'schedule_revision', v_rev,
    'finalized_at', v_now
  );
end;
$$;

revoke all on function public.faircard_finalize_league_week_tx(uuid, uuid, uuid, integer, text, timestamptz) from public;
grant execute on function public.faircard_finalize_league_week_tx(uuid, uuid, uuid, integer, text, timestamptz) to service_role;

commit;
