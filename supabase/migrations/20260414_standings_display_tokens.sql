-- FairCard Manager Hub — clubhouse TV standings display tokens
-- Non-destructive. Safe to re-run.
-- Does not delete managers, clubhouses, leagues, tournaments, scores, or settings.
-- Tokens are hashed; plaintext is shown once when issued.
-- Keeps RLS. service_role only.
--
-- IMPORTANT: Validate on a test database before production.
-- Run after 20260413_staff_role_enforcement.sql.

BEGIN;

create table if not exists public.standings_display_tokens (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_viewed_at timestamptz,
  revoked_at timestamptz,
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  competition_type text not null
    check (competition_type in ('league_week', 'tournament')),
  league_id uuid references public.leagues (id) on delete cascade,
  league_event_id uuid references public.league_events (id) on delete cascade,
  tournament_id uuid references public.tournaments (id) on delete cascade,
  basis text not null default 'gross'
    check (basis in ('gross', 'net', 'points', 'combined')),
  division_id uuid,
  rotate_seconds integer not null default 20
    check (rotate_seconds between 8 and 120),
  label text not null default 'Clubhouse TV',
  token_hash text not null,
  created_by_manager_id uuid not null references public.managers (id) on delete restrict,
  constraint standings_display_tokens_competition_fk_check
    check (
      (competition_type = 'league_week' and league_id is not null and league_event_id is not null)
      or (competition_type = 'tournament' and tournament_id is not null)
    )
);

create unique index if not exists standings_display_tokens_hash_uidx
  on public.standings_display_tokens (token_hash);

create index if not exists standings_display_tokens_clubhouse_idx
  on public.standings_display_tokens (clubhouse_id, created_at desc);

alter table public.standings_display_tokens enable row level security;

grant select, insert, update on table public.standings_display_tokens to service_role;
revoke delete on table public.standings_display_tokens from service_role;

COMMIT;
