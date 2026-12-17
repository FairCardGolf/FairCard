-- Division-scoped pairing sync + one-week tee lock skips.
--
-- Root cause (multi-division regenerate):
-- faircard_sync_pairings_from_matchups always rebuilt ALL pairings for the
-- league week. When East already held pairing rows and West (or a second East
-- regenerate) introduced new matchups with pairing_id null, the reuse path
-- claimed East pairings that were still linked to other-division matchups not
-- yet visited in the slot_index loop. That violated
-- league_event_matchups_pairing_uidx (one matchup per pairing) and forced
-- managers to manually detach pairings before regenerating.
--
-- Fix: pass division scope from faircard_apply_week_schedule_revision into
-- sync. When scoped, only park / reuse / update / orphan-delete pairings for
-- that division. Other divisions remain untouched inside the same atomic txn.
--
-- Also: skipped_weeks on league_tee_time_locks so a one-week lock override
-- does not delete or alter the recurring lock preference for other weeks.
--
-- Additive / backward-compatible. No historical recalculation. No Player ID
-- changes. Staging only until explicit production approval.

-- ---------------------------------------------------------------------------
-- 1) One-week skip list on recurring tee locks
-- ---------------------------------------------------------------------------
alter table public.league_tee_time_locks
  add column if not exists skipped_weeks integer[] not null default '{}'::integer[];

comment on column public.league_tee_time_locks.skipped_weeks is
  'Week numbers where this recurring lock is temporarily ignored. Does not remove the lock.';

-- ---------------------------------------------------------------------------
-- 2) Division-scoped pairing sync
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.faircard_sync_pairings_from_matchups(
  p_event_id uuid,
  p_starting_hole integer,
  p_confirm_published boolean,
  p_fail_point text DEFAULT NULL::text,
  p_division_scope uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_was_published boolean := false;
  v_now timestamptz := now();
  v_matchup record;
  v_pairing_id uuid;
  v_existing_id uuid;
  v_used uuid[] := array[]::uuid[];
  v_part record;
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
  -- Published confirm is scoped: regenerating East must not require confirm
  -- solely because West pairings are published (and vice versa).
  select exists (
    select 1 from public.league_pairings lp
    where lp.league_event_id = p_event_id
      and lp.status = 'published'
      and (
        p_division_scope is null
        or lp.division_id is not distinct from p_division_scope
      )
  ) into v_was_published;

  if v_was_published and not coalesce(p_confirm_published, false) then
    raise exception 'faircard_sync: published_confirm_required'
      using errcode = 'P0001',
            hint = 'Published Pairings exist. Confirm to update groups and return them to draft.';
  end if;

  if p_fail_point = 'after_schedule' then
    raise exception 'faircard_fail_point: after_schedule' using errcode = 'P0001';
  end if;

  -- Park only in-scope pairings so other divisions keep their group numbers.
  update public.league_pairings lp
  set group_number = 9000 + lp.group_number,
      updated_at = v_now
  where lp.league_event_id = p_event_id
    and (
      p_division_scope is null
      or lp.division_id is not distinct from p_division_scope
    );

  for v_matchup in
    select m.*
    from public.league_event_matchups m
    where m.league_event_id = p_event_id
      and (
        p_division_scope is null
        or m.division_id is not distinct from p_division_scope
      )
    order by m.slot_index, m.id
  loop
    v_count := v_count + 1;
    v_pairing_id := v_matchup.pairing_id;

    -- Do not reuse a pairing that belongs to another division / is out of scope.
    if v_pairing_id is not null then
      if not exists (
        select 1 from public.league_pairings p
        where p.id = v_pairing_id
          and p.league_event_id = p_event_id
          and (
            p_division_scope is null
            or p.division_id is not distinct from p_division_scope
            -- Allow claiming a previously unscoped/null-division draft into this scope.
            or p.division_id is null
          )
          and not (p.id = any (v_used))
          and not exists (
            select 1 from public.league_event_matchups om
            where om.pairing_id = p.id
              and om.league_event_id = p_event_id
              and om.id is distinct from v_matchup.id
              and (
                p_division_scope is null
                or om.division_id is distinct from p_division_scope
              )
          )
      ) then
        v_pairing_id := null;
      end if;
    end if;

    if v_pairing_id is null then
      -- Reuse an in-scope parked pairing that is not claimed by an out-of-scope matchup.
      select p.id into v_existing_id
      from public.league_pairings p
      where p.league_event_id = p_event_id
        and not (p.id = any (v_used))
        and (
          p_division_scope is null
          or p.division_id is not distinct from p_division_scope
          or p.division_id is null
        )
        and not exists (
          select 1 from public.league_event_matchups om
          where om.pairing_id = p.id
            and om.league_event_id = p_event_id
            and om.id is distinct from v_matchup.id
            and (
              p_division_scope is null
              or om.division_id is distinct from p_division_scope
            )
        )
      order by
        case
          when p.division_id is not distinct from v_matchup.division_id then 0
          when p.division_id is null then 1
          else 2
        end,
        p.group_number,
        p.id
      limit 1;

      if v_existing_id is not null then
        v_pairing_id := v_existing_id;
      else
        v_pairing_id := gen_random_uuid();
        insert into public.league_pairings (
          id, league_event_id, group_number, starting_hole, tee_time,
          status, label, division_id, published_at, created_at, updated_at
        ) values (
          v_pairing_id, p_event_id, v_matchup.slot_index,
          coalesce(p_starting_hole, 1), v_matchup.tee_time,
          'draft', coalesce(v_matchup.label, 'Group ' || v_matchup.slot_index),
          v_matchup.division_id, null, v_now, v_now
        );
      end if;
    end if;

    v_used := array_append(v_used, v_pairing_id);

    update public.league_pairings
    set group_number = v_matchup.slot_index,
        starting_hole = coalesce(p_starting_hole, 1),
        tee_time = v_matchup.tee_time,
        label = coalesce(v_matchup.label, 'Group ' || v_matchup.slot_index),
        division_id = v_matchup.division_id,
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

      -- When regenerating, a golfer may move to a different tee group. Remove any
      -- other in-scope pairing_player rows for the same golfer/guest first so
      -- unique (league_event_id, player_id/guest) cannot collide mid-loop.
      delete from public.league_pairing_players lpp
      using public.league_pairings lp
      where lpp.pairing_id = lp.id
        and lp.league_event_id = p_event_id
        and lpp.pairing_id is distinct from v_pairing_id
        and (
          p_division_scope is null
          or lp.division_id is not distinct from p_division_scope
        )
        and (
          (v_part.actual_golfer_id is not null and lpp.player_id = v_part.actual_golfer_id)
          or (v_part.guest_golfer_id is not null and lpp.guest_golfer_id = v_part.guest_golfer_id)
        );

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

  -- Orphan cleanup is scoped so other-division pairings are never deleted here.
  delete from public.league_pairing_players lpp
  using public.league_pairings lp
  where lpp.pairing_id = lp.id
    and lp.league_event_id = p_event_id
    and (
      p_division_scope is null
      or lp.division_id is not distinct from p_division_scope
    )
    and not (lp.id = any (v_used));

  delete from public.league_pairings lp
  where lp.league_event_id = p_event_id
    and (
      p_division_scope is null
      or lp.division_id is not distinct from p_division_scope
    )
    and not (lp.id = any (v_used));

  if v_was_published then
    update public.league_pairings
    set status = 'draft', published_at = null, updated_at = v_now
    where league_event_id = p_event_id
      and (
        p_division_scope is null
        or division_id is not distinct from p_division_scope
      );

    if p_fail_point = 'after_publish_status' then
      raise exception 'faircard_fail_point: after_publish_status' using errcode = 'P0001';
    end if;
  end if;

  -- Consistency: only in-scope schedule keys vs in-scope pairing keys.
  select coalesce(array_agg(k order by k), array[]::text[]) into v_sched_keys
  from (
    select distinct
      case
        when p.guest_golfer_id is not null then 'guest:' || p.guest_golfer_id::text
        when p.actual_golfer_id is not null then 'g:' || p.actual_golfer_id::text
      end as k
    from public.league_event_matchup_participants p
    join public.league_event_matchups m on m.id = p.matchup_id
    where p.league_event_id = p_event_id
      and (p.actual_golfer_id is not null or p.guest_golfer_id is not null)
      and (
        p_division_scope is null
        or m.division_id is not distinct from p_division_scope
      )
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
      and (
        p_division_scope is null
        or lp.division_id is not distinct from p_division_scope
      )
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
$function$;

-- Single 5-arg signature only. Defaults keep older 3/4-arg call sites working
-- without ambiguous overload resolution when p_fail_point is passed as NULL.
DROP FUNCTION IF EXISTS public.faircard_sync_pairings_from_matchups(uuid, integer, boolean, text);

revoke all on function public.faircard_sync_pairings_from_matchups(uuid, integer, boolean, text, uuid) from public;
grant execute on function public.faircard_sync_pairings_from_matchups(uuid, integer, boolean, text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3) Apply week revision passes division scope into pairing sync
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.faircard_apply_week_schedule_revision(
  p_manager_id uuid,
  p_league_id uuid,
  p_event_id uuid,
  p_expected_revision integer,
  p_matchups jsonb,
  p_confirm_published boolean DEFAULT false,
  p_allow_protected boolean DEFAULT false,
  p_fail_point text DEFAULT NULL::text,
  p_division_scope uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
  v_scope_division uuid;
begin
  v_clubhouse := public.faircard_assert_manager_league(p_manager_id, p_league_id);

  if not exists (
    select 1 from public.league_events e
    where e.id = p_event_id and e.league_id = p_league_id
  ) then
    raise exception 'faircard_apply: league week not found' using errcode = 'P0001';
  end if;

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

  v_scope_division := p_division_scope;
  if v_scope_division is null then
    select nullif(elem->>'division_id', '')::uuid
    into v_scope_division
    from jsonb_array_elements(coalesce(p_matchups, '[]'::jsonb)) AS elem
    where nullif(elem->>'division_id', '') is not null
    limit 1;
    if v_scope_division is not null
       and exists (
         select 1 from jsonb_array_elements(coalesce(p_matchups, '[]'::jsonb)) x
         where nullif(x->>'division_id', '')::uuid is distinct from v_scope_division
       ) then
      v_scope_division := null;
    end if;
  end if;

  delete from public.league_event_matchup_participants p
  where p.league_event_id = p_event_id
    and exists (
      select 1
      from public.league_event_matchups m
      where m.id = p.matchup_id
        and m.league_event_id = p_event_id
        and m.league_id = p_league_id
        and (
          v_scope_division is null
          or m.division_id is not distinct from v_scope_division
        )
    );

  update public.league_event_matchups m
  set slot_index = m.slot_index + 100000
  where m.league_event_id = p_event_id
    and m.league_id = p_league_id
    and (
      v_scope_division is null
      or m.division_id is not distinct from v_scope_division
    );

  v_keep_matchups := array[]::uuid[];

  for v_m in select * from jsonb_array_elements(p_matchups)
  loop
    v_matchup_id := coalesce(nullif(v_m->>'id', '')::uuid, gen_random_uuid());
    v_keep_matchups := array_append(v_keep_matchups, v_matchup_id);

    insert into public.league_event_matchups (
      id, league_id, league_event_id, pairing_id, session_index, slot_index,
      tee_time, partnership_a_id, partnership_b_id, is_bye, label, division_id,
      team_a_id, team_b_id, updated_at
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
      nullif(v_m->>'division_id', '')::uuid,
      nullif(v_m->>'team_a_id', '')::uuid,
      nullif(v_m->>'team_b_id', '')::uuid,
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
      division_id = excluded.division_id,
      team_a_id = excluded.team_a_id,
      team_b_id = excluded.team_b_id,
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

  if v_scope_division is not null then
    delete from public.league_event_matchups m
    where m.league_event_id = p_event_id
      and m.league_id = p_league_id
      and m.division_id is not distinct from v_scope_division
      and not (m.id = any (v_keep_matchups));
  else
    delete from public.league_event_matchups m
    where m.league_event_id = p_event_id
      and m.league_id = p_league_id
      and not (m.id = any (v_keep_matchups));
  end if;

  -- Critical fix: pass division scope into pairing sync.
  v_sync := public.faircard_sync_pairings_from_matchups(
    p_event_id,
    v_starting_hole,
    p_confirm_published,
    p_fail_point,
    v_scope_division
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
$function$;

revoke all on function public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text, uuid) from public;
grant execute on function public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text, uuid) to service_role;

NOTIFY pgrst, 'reload schema';
