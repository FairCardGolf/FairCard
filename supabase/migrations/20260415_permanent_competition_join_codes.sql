-- FairCard Manager Hub — permanent league/tournament join codes
-- Non-destructive. Safe to re-run.
-- Does not delete managers, clubhouses, leagues, tournaments, scores, or issued codes.
-- Keeps RLS. service_role only.
--
-- IMPORTANT: Validate on a test database before production.
-- Run after 20260414_standings_display_tokens.sql (and 20260410 for issued_join_codes).

BEGIN;

-- ---------------------------------------------------------------------------
-- Ensure issued_join_codes registry exists (idempotent with 20260410)
-- ---------------------------------------------------------------------------
create table if not exists public.issued_join_codes (
  code text primary key,
  code_type text not null
    check (
      code_type in (
        'clubhouse',
        'league',
        'tournament',
        'player',
        'legacy'
      )
    ),
  owner_table text not null,
  owner_id uuid not null,
  issued_at timestamptz not null default now(),
  retired_at timestamptz
);

alter table public.issued_join_codes enable row level security;
grant select, insert, update on table public.issued_join_codes to service_role;
revoke delete on table public.issued_join_codes from service_role;

-- ---------------------------------------------------------------------------
-- Immutability: once a league/tournament join_code is set, it cannot change
-- (NULL → value backfill is allowed; value → different value is blocked)
-- ---------------------------------------------------------------------------
create or replace function public.prevent_competition_join_code_change()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE'
     and old.join_code is not null
     and new.join_code is distinct from old.join_code then
    raise exception
      'Join codes are permanent and cannot be changed or regenerated (%).',
      tg_table_name
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists leagues_join_code_immutable on public.leagues;
create trigger leagues_join_code_immutable
  before update on public.leagues
  for each row
  execute function public.prevent_competition_join_code_change();

drop trigger if exists tournaments_join_code_immutable on public.tournaments;
create trigger tournaments_join_code_immutable
  before update on public.tournaments
  for each row
  execute function public.prevent_competition_join_code_change();

-- Re-seed any missing issued codes from live competitions (never deletes)
insert into public.issued_join_codes (code, code_type, owner_table, owner_id, issued_at)
select upper(l.join_code),
       case when l.join_code ~ '^L[0-9]{6}$' then 'league' else 'legacy' end,
       'leagues',
       l.id,
       coalesce(l.created_at, now())
from public.leagues l
where l.join_code is not null
  and length(trim(l.join_code)) > 0
on conflict (code) do nothing;

insert into public.issued_join_codes (code, code_type, owner_table, owner_id, issued_at)
select upper(t.join_code),
       case when t.join_code ~ '^T[0-9]{6}$' then 'tournament' else 'legacy' end,
       'tournaments',
       t.id,
       coalesce(t.created_at, now())
from public.tournaments t
where t.join_code is not null
  and length(trim(t.join_code)) > 0
on conflict (code) do nothing;

COMMIT;
