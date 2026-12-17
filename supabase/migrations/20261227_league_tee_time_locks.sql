-- Recurring partnership tee time locks (position-based, not clock time).
-- Additive / backward-compatible. Staging only until explicit production approval.

create table if not exists public.league_tee_time_locks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  league_id uuid not null references public.leagues(id) on delete cascade,
  division_id uuid references public.league_divisions(id) on delete cascade,
  league_team_id uuid not null references public.league_teams(id) on delete cascade,
  partnership_id uuid not null references public.clubhouse_partnerships(id) on delete restrict,
  -- Position within the week's ordered tee times (1 = first). Use position_code
  -- 'last' to always bind to the final available slot after generation.
  position_code text not null,
  position_index integer,
  apply_scope text not null default 'entire_season',
  week_number integer,
  active boolean not null default true,
  created_by_manager_id uuid references public.managers(id) on delete set null,
  constraint league_tee_time_locks_position_code_check
    check (position_code = any (array['first','second','third','index','last'])),
  constraint league_tee_time_locks_apply_scope_check
    check (apply_scope = any (array['entire_season','remaining','selected_week'])),
  constraint league_tee_time_locks_position_index_check
    check (position_index is null or position_index >= 1),
  constraint league_tee_time_locks_week_number_check
    check (week_number is null or week_number >= 1),
  constraint league_tee_time_locks_selected_week_requires_number
    check (
      (apply_scope = 'selected_week' and week_number is not null)
      or (apply_scope <> 'selected_week')
    ),
  constraint league_tee_time_locks_index_requires_position
    check (
      (position_code = 'index' and position_index is not null)
      or (position_code <> 'index')
    )
);

create index if not exists league_tee_time_locks_league_idx
  on public.league_tee_time_locks (league_id) where active;

create index if not exists league_tee_time_locks_division_idx
  on public.league_tee_time_locks (league_id, division_id) where active;

create index if not exists league_tee_time_locks_team_idx
  on public.league_tee_time_locks (league_team_id) where active;

-- One active lock per team within a league/division scope key.
create unique index if not exists league_tee_time_locks_active_team_uidx
  on public.league_tee_time_locks (
    league_id,
    coalesce(division_id, '00000000-0000-0000-0000-000000000000'::uuid),
    league_team_id
  )
  where active;

comment on table public.league_tee_time_locks is
  'Recurring partnership tee time position locks. Position is ordinal (first/last/index), not a clock time.';

revoke all on table public.league_tee_time_locks from public;
grant select, insert, update, delete on table public.league_tee_time_locks to service_role;
