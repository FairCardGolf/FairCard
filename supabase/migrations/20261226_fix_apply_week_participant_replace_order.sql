-- Fix season/week regeneration when matchups already exist.
-- Root cause: Auto Generate Entire Season creates new matchup/participant UUIDs.
-- The apply RPC upserted new participant rows before deleting old ones, violating
-- unique (league_event_id, actual_golfer_id) / guest indexes. The season transaction
-- rolled back, leaving only the previously generated week (Test 3 production symptom).
--
-- Also scope the temporary slot_index offset to the division being replaced so
-- other divisions' tee slots are not left shifted by +100000.
--
-- Additive / backward-compatible. Staging only until explicit production approval.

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

  -- Resolve division scope before mutating rows so participant/slot prep is scoped.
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

  -- Remove in-scope participants before inserting replacements.
  -- Regeneration always allocates new participant UUIDs; leaving old rows in place
  -- violates unique (league_event_id, actual_golfer_id/guest_golfer_id). Nulling
  -- those columns is not allowed by league_event_matchup_participants_player_xor.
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

  -- Avoid unique (league_event_id, slot_index) collisions while renumbering.
  -- Only offset matchups in the replace scope.
  update public.league_event_matchups m
  set slot_index = m.slot_index + 100000
  where m.league_event_id = p_event_id
    and m.league_id = p_league_id
    and (
      v_scope_division is null
      or m.division_id is not distinct from v_scope_division
    );

  -- Reset keep list; upsert rebuilds it with definitive ids.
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
$function$;

revoke all on function public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text, uuid) from public;
grant execute on function public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text, uuid) to service_role;
