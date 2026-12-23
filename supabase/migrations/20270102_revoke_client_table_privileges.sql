-- Least-privilege cleanup for client roles.
-- Production default privileges currently grant anon/authenticated
-- TRUNCATE, REFERENCES, TRIGGER, and MAINTAIN on new public tables.
-- Hub workflows use service_role and do not need those client privileges.
-- This migration does not grant SELECT/INSERT/UPDATE/DELETE to client roles.
-- Staging only until explicit production approval.

do $$
declare
  r record;
  revoke_maintain boolean := current_setting('server_version_num')::int >= 170000;
begin
  for r in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
  loop
    execute format(
      'revoke truncate, references, trigger on table public.%I from public, anon, authenticated',
      r.relname
    );
    if revoke_maintain then
      execute format(
        'revoke maintain on table public.%I from public, anon, authenticated',
        r.relname
      );
    end if;
  end loop;
end $$;

-- Stop future tables created by postgres from inheriting the same client grants.
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger on tables from public, anon, authenticated;

do $$
begin
  if current_setting('server_version_num')::int >= 170000 then
    execute 'alter default privileges for role postgres in schema public revoke maintain on tables from public, anon, authenticated';
  end if;
end $$;

-- supabase_admin defaults grant full table/sequence/function privileges to
-- anon and authenticated. Changing them requires membership in supabase_admin.
-- The notice is intentional when the migration role cannot make that change.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise notice 'supabase_admin is not present; skipped supabase_admin default-privilege revoke';
    return;
  end if;
  begin
    execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public revoke all on sequences from public, anon, authenticated';
    execute 'alter default privileges for role supabase_admin in schema public revoke all on functions from public, anon, authenticated';
  exception
    when insufficient_privilege then
      raise notice 'supabase_admin default privileges unchanged; a privileged role must revoke them before production apply';
  end;
end $$;

-- Keep the accepted tee-lock and prize-fund protections explicit after the revoke.
grant select, insert, update, delete on table public.league_tee_time_locks to service_role;
grant select, insert on table public.league_prize_fund_distributions to service_role;
revoke update, delete on table public.league_prize_fund_distributions from service_role;
