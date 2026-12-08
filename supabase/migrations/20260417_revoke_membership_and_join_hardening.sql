-- FairCard Manager Hub — revoked staff + join-code hardening (DB layer)
-- Non-destructive. Safe to re-run.
-- Does NOT delete managers, clubhouses, leagues, tournaments, golfers, or scores.
-- Does NOT change Manager Hub UI.
--
-- REVIEW ONLY BEFORE PRODUCTION:
--   1. Read this entire script.
--   2. Validate on a staging / test Supabase project first.
--   3. Do not highlight a subset — run the whole script.
--   4. App-layer fixes in this release also clear managers.clubhouse_id on
--      revoke and refuse to re-insert clubhouse_managers from a stale pointer.
--
-- What this migration does:
--   A) Trigger: when a clubhouse_managers row is deleted, clear that manager's
--      managers.clubhouse_id if it still points at the revoked clubhouse.
--      This stops stale pointers from surviving staff revocation.
--   B) Helper: manager_has_active_clubhouse_membership(manager, clubhouse)
--      for fail-closed capability checks (membership row required).
--   C) Reaffirm RLS on sensitive tables with NO anon/authenticated policies.
--      Next.js continues to use service_role (bypasses RLS); policies stay
--      deny-by-default for PostgREST public roles.
--
-- What this migration does NOT do:
--   - Invitation-only signup
--   - Destructive deletes / truncates
--   - Changing existing owner memberships that are still present

BEGIN;

-- ---------------------------------------------------------------------------
-- A) Clear stale managers.clubhouse_id when membership is revoked
-- ---------------------------------------------------------------------------
create or replace function public.faircard_clear_manager_clubhouse_on_revoke()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only clear when the manager still points at THIS clubhouse.
  -- Leaves other clubhouse pointers alone. Never deletes the manager row.
  update public.managers
  set
    clubhouse_id = null,
    updated_at = now()
  where id = old.manager_id
    and clubhouse_id is not distinct from old.clubhouse_id;

  return old;
end;
$$;

drop trigger if exists clubhouse_managers_clear_manager_clubhouse_on_delete
  on public.clubhouse_managers;

create trigger clubhouse_managers_clear_manager_clubhouse_on_delete
  after delete on public.clubhouse_managers
  for each row
  execute function public.faircard_clear_manager_clubhouse_on_revoke();

revoke all on function public.faircard_clear_manager_clubhouse_on_revoke() from public;
grant execute on function public.faircard_clear_manager_clubhouse_on_revoke() to service_role;

-- ---------------------------------------------------------------------------
-- B) Active membership helper (fail closed)
-- ---------------------------------------------------------------------------
create or replace function public.manager_has_active_clubhouse_membership(
  p_manager_id uuid,
  p_clubhouse_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.clubhouse_managers cm
    where cm.manager_id = p_manager_id
      and cm.clubhouse_id = p_clubhouse_id
  );
$$;

revoke all on function public.manager_has_active_clubhouse_membership(uuid, uuid) from public;
grant execute on function public.manager_has_active_clubhouse_membership(uuid, uuid) to service_role;

-- One-time hygiene: clear managers.clubhouse_id when no membership exists
-- for that clubhouse. Does not delete any rows; only nulls stale pointers.
update public.managers m
set
  clubhouse_id = null,
  updated_at = now()
where m.clubhouse_id is not null
  and not exists (
    select 1
    from public.clubhouse_managers cm
    where cm.manager_id = m.id
      and cm.clubhouse_id = m.clubhouse_id
  );

-- ---------------------------------------------------------------------------
-- C) Reaffirm RLS deny-by-default for public roles (idempotent)
-- ---------------------------------------------------------------------------
alter table public.managers enable row level security;
alter table public.clubhouses enable row level security;
alter table public.clubhouse_managers enable row level security;
alter table public.leagues enable row level security;
alter table public.tournaments enable row level security;
alter table public.golfers enable row level security;
alter table public.league_memberships enable row level security;
alter table public.tournament_registrations enable row level security;

-- Explicitly revoke table privileges from anon/authenticated if present.
-- service_role retains access and continues to bypass RLS for the Next.js API.
do $$
begin
  begin
    revoke all on table public.managers from anon, authenticated;
  exception when undefined_object then null;
  end;
  begin
    revoke all on table public.clubhouses from anon, authenticated;
  exception when undefined_object then null;
  end;
  begin
    revoke all on table public.clubhouse_managers from anon, authenticated;
  exception when undefined_object then null;
  end;
  begin
    revoke all on table public.leagues from anon, authenticated;
  exception when undefined_object then null;
  end;
  begin
    revoke all on table public.tournaments from anon, authenticated;
  exception when undefined_object then null;
  end;
  begin
    revoke all on table public.golfers from anon, authenticated;
  exception when undefined_object then null;
  end;
  begin
    revoke all on table public.league_memberships from anon, authenticated;
  exception when undefined_object then null;
  end;
  begin
    revoke all on table public.tournament_registrations from anon, authenticated;
  exception when undefined_object then null;
  end;
end $$;

COMMIT;
