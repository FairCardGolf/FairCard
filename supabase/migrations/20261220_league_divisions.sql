-- Phase B: optional parent-league divisions + immutable league team IDs.
-- Additive / backward compatible. Staging only until explicit production approval.
-- Preserves Schedule→Pairings atomic path; extends apply/sync for division_id.

begin;

-- ---------------------------------------------------------------------------
-- 1) Parent league flag
-- ---------------------------------------------------------------------------
alter table public.leagues
  add column if not exists divisions_enabled boolean not null default false;

comment on column public.leagues.divisions_enabled is
  'When true, managers may create optional divisions under this parent league.';

-- ---------------------------------------------------------------------------
-- 2) Divisions
-- ---------------------------------------------------------------------------
create table if not exists public.league_divisions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  default_start_time text,
  tee_interval_minutes integer,
  starting_hole integer,
  archived_at timestamptz,
  constraint league_divisions_name_len check (char_length(trim(name)) between 1 and 80)
);

create unique index if not exists league_divisions_active_name_uidx
  on public.league_divisions (league_id, lower(btrim(name)))
  where archived_at is null;

create index if not exists league_divisions_league_idx
  on public.league_divisions (league_id, sort_order);

alter table public.league_divisions enable row level security;

comment on table public.league_divisions is
  'Optional sub-leagues under a parent league. Names are display-only; id is the FK.';

-- ---------------------------------------------------------------------------
-- 3) Immutable league-scoped team identity (wraps clubhouse partnership)
-- ---------------------------------------------------------------------------
create table if not exists public.league_teams (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  division_id uuid references public.league_divisions (id) on delete set null,
  partnership_id uuid not null references public.clubhouse_partnerships (id),
  team_number integer not null,
  display_name text,
  archived_at timestamptz,
  constraint league_teams_number_positive check (team_number > 0)
);

-- One active partnership per league+division scope (null division = undivided).
create unique index if not exists league_teams_active_partnership_scope_uidx
  on public.league_teams (
    league_id,
    coalesce(division_id, '00000000-0000-0000-0000-000000000000'::uuid),
    partnership_id
  )
  where archived_at is null;

create unique index if not exists league_teams_active_number_scope_uidx
  on public.league_teams (
    league_id,
    coalesce(division_id, '00000000-0000-0000-0000-000000000000'::uuid),
    team_number
  )
  where archived_at is null;

create index if not exists league_teams_league_idx
  on public.league_teams (league_id);

create index if not exists league_teams_division_idx
  on public.league_teams (division_id)
  where division_id is not null;

alter table public.league_teams enable row level security;

comment on table public.league_teams is
  'Immutable league team UUID. Reuses clubhouse partnership_id; never keyed by display name.';

-- Backfill undivided league teams from existing team numbers / selections
insert into public.league_teams (league_id, division_id, partnership_id, team_number, display_name)
select
  tn.league_id,
  null,
  tn.partnership_id,
  tn.team_number,
  null
from public.league_partnership_team_numbers tn
where not exists (
  select 1
  from public.league_teams lt
  where lt.league_id = tn.league_id
    and lt.partnership_id = tn.partnership_id
    and lt.division_id is null
    and lt.archived_at is null
);

-- ---------------------------------------------------------------------------
-- 4) Nullable division FKs on existing structures
-- ---------------------------------------------------------------------------
alter table public.league_memberships
  add column if not exists division_id uuid references public.league_divisions (id) on delete set null;

create index if not exists league_memberships_division_idx
  on public.league_memberships (division_id)
  where division_id is not null;

alter table public.league_partnership_selections
  add column if not exists division_id uuid references public.league_divisions (id) on delete set null;

alter table public.league_event_matchups
  add column if not exists division_id uuid references public.league_divisions (id) on delete set null;

create index if not exists league_event_matchups_division_idx
  on public.league_event_matchups (league_event_id, division_id);

alter table public.league_pairings
  add column if not exists division_id uuid references public.league_divisions (id) on delete set null;

create index if not exists league_pairings_division_idx
  on public.league_pairings (league_event_id, division_id);

-- Optional team FK on matchup sides (nullable; partnership_id remains authoritative for now)
alter table public.league_event_matchups
  add column if not exists team_a_id uuid references public.league_teams (id) on delete set null;

alter table public.league_event_matchups
  add column if not exists team_b_id uuid references public.league_teams (id) on delete set null;

commit;

-- ---------------------------------------------------------------------------
-- 5) Extend atomic Schedule→Pairings RPCs for division_id (same-txn)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.faircard_sync_pairings_from_matchups(p_event_id uuid, p_starting_hole integer, p_confirm_published boolean, p_fail_point text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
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
$function$;

revoke all on function public.faircard_sync_pairings_from_matchups(uuid, integer, boolean, text) from public;
grant execute on function public.faircard_sync_pairings_from_matchups(uuid, integer, boolean, text) to service_role;

CREATE OR REPLACE FUNCTION public.faircard_apply_week_schedule_revision(p_manager_id uuid, p_league_id uuid, p_event_id uuid, p_expected_revision integer, p_matchups jsonb, p_confirm_published boolean DEFAULT false, p_allow_protected boolean DEFAULT false, p_fail_point text DEFAULT NULL::text, p_division_scope uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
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

  v_scope_division := p_division_scope;
  if v_scope_division is null then
    select nullif(elem->>'division_id', '')::uuid
    into v_scope_division
    from jsonb_array_elements(coalesce(p_matchups, '[]'::jsonb)) as elem
    where nullif(elem->>'division_id', '') is not null
    limit 1;
    if v_scope_division is not null
       and exists (
         select 1 from jsonb_array_elements(coalesce(p_matchups, '[]'::jsonb)) x
         where nullif(x->>'division_id', '')::uuid is distinct from v_scope_division
       ) then
      v_scope_division := null; -- mixed divisions => full-week replace
    end if;
  end if;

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
$function$;

drop function if exists public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text);
revoke all on function public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text, uuid) from public;
grant execute on function public.faircard_apply_week_schedule_revision(uuid, uuid, uuid, integer, jsonb, boolean, boolean, text, uuid) to service_role;
