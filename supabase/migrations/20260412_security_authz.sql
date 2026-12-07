-- FairCard Manager Hub — email verification + clubhouse-ID authz hardening
-- Non-destructive. Safe to re-run.
-- Preserves existing managers (backfilled as verified) and historical data.
-- Does not delete clubhouses, leagues, tournaments, or scorecards.
-- Validate on a test database before production.

BEGIN;

-- ---------------------------------------------------------------------------
-- Manager email verification (signup gate for Manager Hub)
-- ---------------------------------------------------------------------------
alter table public.managers
  add column if not exists email_verified_at timestamptz;

alter table public.managers
  add column if not exists email_verification_token_hash text;

alter table public.managers
  add column if not exists email_verification_expires_at timestamptz;

-- Preserve existing accounts: treat them as already verified.
update public.managers
set email_verified_at = coalesce(
  email_verified_at,
  updated_at,
  now()
)
where email_verified_at is null;

create index if not exists managers_email_verified_at_idx
  on public.managers (email_verified_at);

-- ---------------------------------------------------------------------------
-- Ensure clubhouse_id columns exist, then backfill from owning manager
-- (never by course name)
-- ---------------------------------------------------------------------------
alter table public.managers
  add column if not exists clubhouse_id uuid references public.clubhouses (id) on delete set null;

alter table public.leagues
  add column if not exists clubhouse_id uuid references public.clubhouses (id) on delete set null;

alter table public.tournaments
  add column if not exists clubhouse_id uuid references public.clubhouses (id) on delete set null;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'leagues'
      and column_name = 'manager_id'
  ) then
    update public.leagues l
    set clubhouse_id = m.clubhouse_id
    from public.managers m
    where l.manager_id = m.id
      and l.clubhouse_id is null
      and m.clubhouse_id is not null;
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'tournaments'
      and column_name = 'manager_id'
  ) then
    update public.tournaments t
    set clubhouse_id = m.clubhouse_id
    from public.managers m
    where t.manager_id = m.id
      and t.clubhouse_id is null
      and m.clubhouse_id is not null;
  end if;
end $$;

create index if not exists leagues_clubhouse_id_idx
  on public.leagues (clubhouse_id)
  where clubhouse_id is not null;

create index if not exists tournaments_clubhouse_id_idx
  on public.tournaments (clubhouse_id)
  where clubhouse_id is not null;

COMMIT;
