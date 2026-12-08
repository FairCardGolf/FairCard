-- FairCard Manager Hub — revoked staff + join-code hardening (DB layer)
-- Non-destructive. Safe to re-run (idempotent).
-- Does NOT delete managers, clubhouses, leagues, tournaments, golfers, or scores.
-- Does NOT change Manager Hub UI for authorized managers.
--
-- REVIEW ONLY BEFORE PRODUCTION:
--   1. Run the PREVIEW query below (read-only) and confirm the result set.
--   2. Validate on staging / isolated Supabase (or local roles fixture).
--   3. Deploy the updated website FIRST, then apply this SQL.
--   4. Do not highlight a subset — run the whole script.
--
-- ---------------------------------------------------------------------------
-- PREVIEW (read-only) — run BEFORE applying. Paste separately in SQL editor:
--
--   SELECT
--     m.id,
--     m.username,
--     m.email,
--     m.clubhouse_id,
--     c.name AS pointed_clubhouse_name,
--     EXISTS (
--       SELECT 1
--       FROM public.clubhouse_managers cm
--       WHERE cm.manager_id = m.id
--     ) AS has_any_membership,
--     EXISTS (
--       SELECT 1
--       FROM public.clubhouse_managers cm
--       WHERE cm.manager_id = m.id
--         AND cm.clubhouse_id = m.clubhouse_id
--     ) AS has_membership_for_pointer
--   FROM public.managers m
--   LEFT JOIN public.clubhouses c ON c.id = m.clubhouse_id
--   WHERE m.clubhouse_id IS NOT NULL
--     AND NOT EXISTS (
--       SELECT 1
--       FROM public.clubhouse_managers cm
--       WHERE cm.manager_id = m.id
--         AND cm.clubhouse_id = m.clubhouse_id
--     )
--   ORDER BY m.username;
--
-- Expected: only revoked / orphaned pointers. Legitimate owners and active
-- staff MUST have has_membership_for_pointer = true and must NOT appear here.
-- ---------------------------------------------------------------------------
--
-- What this migration does:
--   A) Trigger: DELETE on clubhouse_managers clears matching managers.clubhouse_id
--   B) Helper: manager_has_active_clubhouse_membership (membership row required)
--   C) One-time hygiene: null stale clubhouse_id pointers (no row deletes)
--   D) Reaffirm RLS + revoke table privileges from anon/authenticated
--   E) Explicit EXECUTE revoke from PUBLIC, anon, authenticated on new functions
--
-- Staff revoke model: Manager Hub DELETES clubhouse_managers rows (no inactive
-- status on that table). Golfer clubhouse_memberships may be inactive separately;
-- those do not grant Manager Hub access.

BEGIN;

-- ---------------------------------------------------------------------------
-- A) Clear stale managers.clubhouse_id when membership is revoked (DELETE)
-- ---------------------------------------------------------------------------
create or replace function public.faircard_clear_manager_clubhouse_on_revoke()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  -- Only clear when the manager still points at THIS clubhouse.
  -- Never deletes the manager row. Never restores access.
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

-- Fail closed: only service_role may execute (PUBLIC / anon / authenticated revoked)
revoke all on function public.faircard_clear_manager_clubhouse_on_revoke() from public;
do $$
begin
  begin
    revoke all on function public.faircard_clear_manager_clubhouse_on_revoke() from anon;
  exception when undefined_object then null;
  end;
  begin
    revoke all on function public.faircard_clear_manager_clubhouse_on_revoke() from authenticated;
  exception when undefined_object then null;
  end;
  begin
    grant execute on function public.faircard_clear_manager_clubhouse_on_revoke() to service_role;
  exception when undefined_object then null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- B) Active membership helper (fail closed) — presence of membership row only
-- ---------------------------------------------------------------------------
create or replace function public.manager_has_active_clubhouse_membership(
  p_manager_id uuid,
  p_clubhouse_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.clubhouse_managers cm
    where cm.manager_id = p_manager_id
      and cm.clubhouse_id = p_clubhouse_id
  );
$$;

revoke all on function public.manager_has_active_clubhouse_membership(uuid, uuid) from public;
do $$
begin
  begin
    revoke all on function public.manager_has_active_clubhouse_membership(uuid, uuid) from anon;
  exception when undefined_object then null;
  end;
  begin
    revoke all on function public.manager_has_active_clubhouse_membership(uuid, uuid) from authenticated;
  exception when undefined_object then null;
  end;
  begin
    grant execute on function public.manager_has_active_clubhouse_membership(uuid, uuid) to service_role;
  exception when undefined_object then null;
  end;
end $$;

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
