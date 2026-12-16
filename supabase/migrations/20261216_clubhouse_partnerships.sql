-- Clubhouse-wide partnerships for Manager Hub Partners feature.
-- Non-destructive. Does not modify golfers, leagues, scores, or existing pairings.
-- RLS enabled; service_role only. Keep ADMIN_DATA_MODE / Owner Portal unchanged.

begin;

create table if not exists public.clubhouse_partnerships (
  id uuid primary key default gen_random_uuid(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  name text not null,
  status text not null default 'active'
    check (status in ('active', 'archived')),
  -- Sorted golfer UUID list for duplicate active-set detection (order-independent).
  member_key text not null,
  created_by_manager_id uuid references public.managers (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_reason text
);

create unique index if not exists clubhouse_partnerships_active_member_key_uidx
  on public.clubhouse_partnerships (clubhouse_id, member_key)
  where status = 'active';

create index if not exists clubhouse_partnerships_clubhouse_status_idx
  on public.clubhouse_partnerships (clubhouse_id, status);

create table if not exists public.clubhouse_partnership_members (
  partnership_id uuid not null
    references public.clubhouse_partnerships (id) on delete cascade,
  golfer_id uuid not null references public.golfers (id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (partnership_id, golfer_id)
);

create index if not exists clubhouse_partnership_members_golfer_idx
  on public.clubhouse_partnership_members (golfer_id);

-- Frozen membership at the moment a partnership is used in a league night.
create table if not exists public.clubhouse_partnership_member_snapshots (
  id uuid primary key default gen_random_uuid(),
  partnership_id uuid not null
    references public.clubhouse_partnerships (id) on delete restrict,
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  league_id uuid references public.leagues (id) on delete set null,
  league_event_id uuid references public.league_events (id) on delete set null,
  member_key text not null,
  partnership_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.clubhouse_partnership_snapshot_members (
  snapshot_id uuid not null
    references public.clubhouse_partnership_member_snapshots (id) on delete cascade,
  golfer_id uuid not null references public.golfers (id) on delete restrict,
  last_name text not null,
  first_name text not null,
  primary key (snapshot_id, golfer_id)
);

-- Which active partnerships a league intends to use when generating pairings.
create table if not exists public.league_partnership_selections (
  league_id uuid not null references public.leagues (id) on delete cascade,
  partnership_id uuid not null
    references public.clubhouse_partnerships (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by_manager_id uuid references public.managers (id) on delete set null,
  primary key (league_id, partnership_id)
);

create index if not exists league_partnership_selections_partnership_idx
  on public.league_partnership_selections (partnership_id);

-- Optional link from pairing player rows to partnership / snapshot (historical).
alter table public.league_pairing_players
  add column if not exists partnership_id uuid
    references public.clubhouse_partnerships (id) on delete set null;

alter table public.league_pairing_players
  add column if not exists partnership_snapshot_id uuid
    references public.clubhouse_partnership_member_snapshots (id) on delete set null;

create index if not exists league_pairing_players_partnership_idx
  on public.league_pairing_players (partnership_id)
  where partnership_id is not null;

alter table public.clubhouse_partnerships enable row level security;
alter table public.clubhouse_partnership_members enable row level security;
alter table public.clubhouse_partnership_member_snapshots enable row level security;
alter table public.clubhouse_partnership_snapshot_members enable row level security;
alter table public.league_partnership_selections enable row level security;

grant select, insert, update, delete on table public.clubhouse_partnerships to service_role;
grant select, insert, update, delete on table public.clubhouse_partnership_members to service_role;
grant select, insert, update, delete on table public.clubhouse_partnership_member_snapshots to service_role;
grant select, insert, update, delete on table public.clubhouse_partnership_snapshot_members to service_role;
grant select, insert, update, delete on table public.league_partnership_selections to service_role;

comment on table public.clubhouse_partnerships is
  'Clubhouse-wide golfer partnerships reusable across leagues. Not Owner Portal writable.';
comment on table public.clubhouse_partnership_member_snapshots is
  'Historical membership freeze when partnerships are applied to pairings.';

commit;
