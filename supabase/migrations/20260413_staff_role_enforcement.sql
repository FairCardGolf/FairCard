-- FairCard Manager Hub — database-level staff capability checks
-- Non-destructive. Safe to re-run.
-- Does not delete managers, clubhouses, leagues, tournaments, or settings.
-- Keeps RLS. service_role only for EXECUTE.
--
-- IMPORTANT: Validate on a test database before production.
-- Run after 20260412_security_authz.sql.

BEGIN;

-- ---------------------------------------------------------------------------
-- Normalize legacy role labels
-- ---------------------------------------------------------------------------
create or replace function public.normalize_clubhouse_role(p_role text)
returns text
language sql
immutable
as $$
  select case lower(coalesce(nullif(trim(p_role), ''), 'readonly'))
    when 'manager' then 'course_manager'
    else lower(coalesce(nullif(trim(p_role), ''), 'readonly'))
  end;
$$;

-- ---------------------------------------------------------------------------
-- Capability matrix (keep in sync with src/lib/auth/capabilities.ts)
-- ---------------------------------------------------------------------------
create or replace function public.clubhouse_manager_has_capability(
  p_manager_id uuid,
  p_clubhouse_id uuid,
  p_capability text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if p_manager_id is null or p_clubhouse_id is null or p_capability is null then
    return false;
  end if;

  select public.normalize_clubhouse_role(cm.role)
  into v_role
  from public.clubhouse_managers cm
  where cm.manager_id = p_manager_id
    and cm.clubhouse_id = p_clubhouse_id
  limit 1;

  if v_role is null then
    return false;
  end if;

  if p_capability = 'account.self' then
    return true;
  end if;

  if v_role = 'owner' then
    return true;
  end if;

  if v_role = 'course_manager' then
    return p_capability in (
      'clubhouse.settings',
      'leagues.manage',
      'tournaments.manage',
      'scoring.edit',
      'handicaps.approve'
    );
  end if;

  if v_role = 'league_manager' then
    return p_capability in (
      'leagues.manage',
      'scoring.edit',
      'handicaps.approve'
    );
  end if;

  if v_role = 'tournament_manager' then
    return p_capability in (
      'tournaments.manage',
      'scoring.edit'
    );
  end if;

  if v_role = 'scorekeeper' then
    return p_capability = 'scoring.edit';
  end if;

  -- readonly and unknown roles: no mutating clubhouse capabilities
  return false;
end;
$$;

create or replace function public.assert_clubhouse_capability(
  p_manager_id uuid,
  p_clubhouse_id uuid,
  p_capability text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.clubhouse_manager_has_capability(
    p_manager_id,
    p_clubhouse_id,
    p_capability
  ) then
    raise exception 'permission denied for capability %', p_capability
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.normalize_clubhouse_role(text) from public;
revoke all on function public.clubhouse_manager_has_capability(uuid, uuid, text) from public;
revoke all on function public.assert_clubhouse_capability(uuid, uuid, text) from public;

grant execute on function public.normalize_clubhouse_role(text) to service_role;
grant execute on function public.clubhouse_manager_has_capability(uuid, uuid, text) to service_role;
grant execute on function public.assert_clubhouse_capability(uuid, uuid, text) to service_role;

-- Ensure role constraint still rejects unknown values (idempotent)
alter table public.clubhouse_managers drop constraint if exists clubhouse_managers_role_check;

alter table public.clubhouse_managers
  add constraint clubhouse_managers_role_check
  check (
    role in (
      'owner',
      'manager',
      'course_manager',
      'league_manager',
      'tournament_manager',
      'scorekeeper',
      'readonly'
    )
  );

COMMIT;
