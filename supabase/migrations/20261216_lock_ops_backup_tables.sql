-- Lock down all public._ops_backup_* fingerprint / snapshot tables.
-- Goal: no unauthorized access by anon, authenticated, managers (via service_role
-- PostgREST), golfers, or faircard_admin (Owner Portal). Preserve recoverability
-- for postgres / BYPASSRLS operators. Do not delete backup tables.

begin;

do $$
declare
  r record;
  role_name text;
begin
  for r in
    select c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname like '\_ops\_backup\_%' escape '\'
    order by c.relname
  loop
    -- Fail closed: even table owner is subject to RLS unless BYPASSRLS.
    execute format(
      'alter table public.%I enable row level security',
      r.table_name
    );
    execute format(
      'alter table public.%I force row level security',
      r.table_name
    );

    -- Drop any accidental policies (none expected).
    for role_name in
      select p.policyname
      from pg_policies p
      where p.schemaname = 'public' and p.tablename = r.table_name
    loop
      execute format(
        'drop policy if exists %I on public.%I',
        role_name,
        r.table_name
      );
    end loop;

    execute format('revoke all on table public.%I from public', r.table_name);
    execute format('revoke all on table public.%I from anon', r.table_name);
    execute format(
      'revoke all on table public.%I from authenticated',
      r.table_name
    );
    execute format(
      'revoke all on table public.%I from service_role',
      r.table_name
    );

    if exists (select 1 from pg_roles where rolname = 'faircard_admin') then
      execute format(
        'revoke all on table public.%I from faircard_admin',
        r.table_name
      );
    end if;

    execute format(
      'comment on table public.%I is %L',
      r.table_name,
      'Ops fingerprint/snapshot. RLS forced, no policies. Access only via BYPASSRLS operator roles (e.g. postgres). Not for Hub/Owner Portal/API.'
    );
  end loop;
end $$;

commit;
