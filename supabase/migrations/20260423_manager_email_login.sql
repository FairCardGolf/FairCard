-- FairCard Manager Hub — email-only login transition
-- Non-destructive. Keeps legacy username column for JWT/FK/display fallbacks.
-- Does NOT delete account data. Safe to re-run.
-- Validate on a test database before production.

BEGIN;

-- ---------------------------------------------------------------------------
-- Ensure name columns exist (added in 20260410; idempotent here).
-- ---------------------------------------------------------------------------
alter table public.managers
  add column if not exists first_name text not null default '';

alter table public.managers
  add column if not exists last_name text not null default '';

-- ---------------------------------------------------------------------------
-- Case-insensitive unique email (login identity).
-- Preflight: abort if duplicate lower(email) rows exist.
-- ---------------------------------------------------------------------------
do $$
declare
  dup_count integer;
begin
  select count(*) into dup_count
  from (
    select lower(email) as e
    from public.managers
    group by 1
    having count(*) > 1
  ) d;
  if dup_count > 0 then
    raise exception
      'Cannot enforce managers_email_uidx: % duplicate email group(s). Resolve before migrating.',
      dup_count;
  end if;
end $$;

-- Store emails in canonical lowercase so app lookups stay simple.
update public.managers
set email = lower(trim(email))
where email is distinct from lower(trim(email));

create unique index if not exists managers_email_uidx
  on public.managers (lower(email));

-- Keep legacy username uniqueness + format for internal handles.
create unique index if not exists managers_username_uidx
  on public.managers (username);

-- ---------------------------------------------------------------------------
-- Backfill empty names from legacy username (title-case underscore split).
-- Does not overwrite existing first_name / last_name values.
-- ---------------------------------------------------------------------------
update public.managers
set
  first_name = initcap(replace(split_part(username, '_', 1), '-', ' ')),
  updated_at = coalesce(updated_at, now())
where coalesce(trim(first_name), '') = ''
  and coalesce(trim(username), '') <> '';

update public.managers
set
  last_name = case
    when position('_' in username) > 0 then
      initcap(replace(substring(username from position('_' in username) + 1), '_', ' '))
    else ''
  end,
  updated_at = coalesce(updated_at, now())
where coalesce(trim(last_name), '') = ''
  and position('_' in username) > 0;

comment on column public.managers.username is
  'Legacy internal handle. Login uses email only; do not expose as the sign-in identifier.';

comment on column public.managers.email is
  'Primary manager login identity (case-insensitive unique via managers_email_uidx).';

COMMIT;
