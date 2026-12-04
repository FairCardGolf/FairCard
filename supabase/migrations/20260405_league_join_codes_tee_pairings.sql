-- FairCard Manager Hub — join codes, tee-time settings, pairing enhancements
-- Non-destructive, safe to re-run. Does not delete managers or league rows.
-- Keeps RLS enabled. Grants minimum privileges to service_role only.
-- Does not grant anon or authenticated.

-- ---------------------------------------------------------------------------
-- Clubhouse join-code prefix (manager/clubhouse setting)
-- ---------------------------------------------------------------------------
alter table public.managers
  add column if not exists course_code_prefix text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'managers_course_code_prefix_format'
  ) then
    alter table public.managers
      add constraint managers_course_code_prefix_format
      check (
        course_code_prefix is null
        or course_code_prefix ~ '^[A-Za-z]{3}$'
      );
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- League join codes + tee/pairing defaults
-- ---------------------------------------------------------------------------
alter table public.leagues
  add column if not exists join_code text;

alter table public.leagues
  add column if not exists tee_interval_minutes integer;

alter table public.leagues
  add column if not exists players_per_team integer;

alter table public.leagues
  add column if not exists groups_count_override integer;

alter table public.leagues
  add column if not exists starting_hole integer;

update public.leagues
set tee_interval_minutes = 7
where tee_interval_minutes is null;

update public.leagues
set players_per_team = 2
where players_per_team is null;

update public.leagues
set starting_hole = 1
where starting_hole is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'leagues_tee_interval_minutes_check'
  ) then
    alter table public.leagues
      add constraint leagues_tee_interval_minutes_check
      check (tee_interval_minutes is null or tee_interval_minutes between 1 and 60);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'leagues_players_per_team_check'
  ) then
    alter table public.leagues
      add constraint leagues_players_per_team_check
      check (players_per_team is null or players_per_team between 1 and 4);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'leagues_groups_count_override_check'
  ) then
    alter table public.leagues
      add constraint leagues_groups_count_override_check
      check (groups_count_override is null or groups_count_override between 1 and 200);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'leagues_starting_hole_check'
  ) then
    alter table public.leagues
      add constraint leagues_starting_hole_check
      check (starting_hole is null or starting_hole between 1 and 18);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'leagues_join_code_format'
  ) then
    alter table public.leagues
      add constraint leagues_join_code_format
      check (
        join_code is null
        or join_code ~ '^[A-Za-z]{3}[0-9]{4}$'
      );
  end if;
end
$$;

-- Case-insensitive global uniqueness for join codes
create unique index if not exists leagues_join_code_lower_uidx
  on public.leagues (lower(join_code))
  where join_code is not null;

-- Backfill join codes for existing leagues (permanent once set)
do $$
declare
  r record;
  prefix text;
  words text[];
  word text;
  built text;
  code text;
  attempt int;
begin
  for r in
    select id, course_name
    from public.leagues
    where join_code is null
  loop
    words := regexp_split_to_array(trim(r.course_name), '\s+');
    built := '';
    foreach word in array words loop
      if word ~* '^(the|and|of|at|golf|club|country|gc)$' then
        continue;
      end if;
      built := built || upper(substr(regexp_replace(word, '[^A-Za-z]', '', 'g'), 1, 1));
      exit when length(built) >= 3;
    end loop;

    if length(built) < 3 then
      built := upper(substr(regexp_replace(coalesce(r.course_name, 'FCX'), '[^A-Za-z]', '', 'g'), 1, 3));
    end if;
    while length(built) < 3 loop
      built := built || 'X';
    end loop;
    prefix := substr(built, 1, 3);

    for attempt in 1..40 loop
      code := prefix || lpad((floor(random() * 10000))::int::text, 4, '0');
      begin
        update public.leagues
        set join_code = code
        where id = r.id
          and join_code is null;
        exit;
      exception
        when unique_violation then
          null;
      end;
    end loop;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Per-event tee overrides (do not affect other weeks)
-- ---------------------------------------------------------------------------
alter table public.league_events
  add column if not exists first_tee_time text;

alter table public.league_events
  add column if not exists tee_interval_minutes integer;

alter table public.league_events
  add column if not exists groups_count_override integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'league_events_tee_interval_minutes_check'
  ) then
    alter table public.league_events
      add constraint league_events_tee_interval_minutes_check
      check (tee_interval_minutes is null or tee_interval_minutes between 1 and 60);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'league_events_groups_count_override_check'
  ) then
    alter table public.league_events
      add constraint league_events_groups_count_override_check
      check (groups_count_override is null or groups_count_override between 1 and 200);
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Pairings enhancements (reuse existing tables)
-- ---------------------------------------------------------------------------
alter table public.league_pairings
  add column if not exists updated_at timestamptz;

alter table public.league_pairings
  add column if not exists status text;

alter table public.league_pairings
  add column if not exists label text;

update public.league_pairings
set updated_at = coalesce(updated_at, created_at, now())
where updated_at is null;

update public.league_pairings
set status = case
  when published_at is not null then 'published'
  else 'draft'
end
where status is null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'league_pairings_status_check'
  ) then
    alter table public.league_pairings
      add constraint league_pairings_status_check
      check (status in ('draft', 'published'));
  end if;
end
$$;

alter table public.league_pairing_players
  add column if not exists league_event_id uuid;

alter table public.league_pairing_players
  add column if not exists team_slot integer;

alter table public.league_pairing_players
  add column if not exists display_name text;

-- Backfill event id from parent pairing
update public.league_pairing_players p
set league_event_id = lp.league_event_id
from public.league_pairings lp
where p.pairing_id = lp.id
  and p.league_event_id is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'league_pairing_players_league_event_id_fkey'
  ) then
    alter table public.league_pairing_players
      add constraint league_pairing_players_league_event_id_fkey
      foreign key (league_event_id)
      references public.league_events (id)
      on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'league_pairing_players_team_slot_check'
  ) then
    alter table public.league_pairing_players
      add constraint league_pairing_players_team_slot_check
      check (team_slot is null or team_slot between 1 and 4);
  end if;
end
$$;

-- One golfer per event across all groups (null player_id allowed for open slots later)
create unique index if not exists league_pairing_players_event_player_uidx
  on public.league_pairing_players (league_event_id, player_id)
  where player_id is not null;

-- Future mobile join depends on authenticated golfer accounts (not created here).
-- league_memberships already enforces unique (league_id, player_id).

-- ---------------------------------------------------------------------------
-- RLS stays on
-- ---------------------------------------------------------------------------
alter table public.leagues enable row level security;
alter table public.league_events enable row level security;
alter table public.league_memberships enable row level security;
alter table public.league_pairings enable row level security;
alter table public.league_pairing_players enable row level security;
alter table public.managers enable row level security;

-- ---------------------------------------------------------------------------
-- Minimum service_role grants (prevents 42501). No anon/authenticated grants.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on table public.leagues to service_role;
grant select, insert, update, delete on table public.league_events to service_role;
grant select, insert, update, delete on table public.league_memberships to service_role;
grant select, insert, update, delete on table public.league_pairings to service_role;
grant select, insert, update, delete on table public.league_pairing_players to service_role;
grant select, update on table public.managers to service_role;
