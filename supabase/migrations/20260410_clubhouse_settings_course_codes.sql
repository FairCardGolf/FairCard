-- FairCard Manager Hub — clubhouse settings, permanent join codes, course config
-- Non-destructive and safe to re-run.
-- Do not delete existing leagues, tournaments, golfers, or historical join codes.
-- Keeps RLS. service_role only. Run entire script with nothing highlighted.
--
-- IMPORTANT: Validate on a test database before production.

BEGIN;

-- ---------------------------------------------------------------------------
-- Global issued join-code registry (all code types + legacy AAA####)
-- Prevents collisions and reassignment of previously issued codes.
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

create index if not exists issued_join_codes_owner_idx
  on public.issued_join_codes (owner_table, owner_id);

create index if not exists issued_join_codes_type_idx
  on public.issued_join_codes (code_type);

alter table public.issued_join_codes enable row level security;
grant select, insert, update on table public.issued_join_codes to service_role;
revoke delete on table public.issued_join_codes from service_role;

-- ---------------------------------------------------------------------------
-- Clubhouse profile + permanent join code
-- ---------------------------------------------------------------------------
alter table public.clubhouses
  add column if not exists join_code text;

alter table public.clubhouses
  add column if not exists join_code_prefix text;

alter table public.clubhouses
  add column if not exists join_code_issued_at timestamptz;

alter table public.clubhouses
  add column if not exists logo_url text;

alter table public.clubhouses
  add column if not exists street_address text not null default '';

alter table public.clubhouses
  add column if not exists city text not null default '';

alter table public.clubhouses
  add column if not exists state text not null default '';

alter table public.clubhouses
  add column if not exists postal_code text not null default '';

alter table public.clubhouses
  add column if not exists phone text not null default '';

alter table public.clubhouses
  add column if not exists email text not null default '';

alter table public.clubhouses
  add column if not exists website text not null default '';

alter table public.clubhouses
  add column if not exists timezone text not null default 'America/Chicago';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'clubhouses_join_code_format'
  ) then
    alter table public.clubhouses
      add constraint clubhouses_join_code_format
      check (
        join_code is null
        or join_code ~ '^[A-Z]{3}[0-9]{4}$'
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'clubhouses_join_code_prefix_format'
  ) then
    alter table public.clubhouses
      add constraint clubhouses_join_code_prefix_format
      check (
        join_code_prefix is null
        or join_code_prefix ~ '^[A-Z]{3}$'
      );
  end if;
end
$$;

create unique index if not exists clubhouses_join_code_uidx
  on public.clubhouses (join_code)
  where join_code is not null;

-- ---------------------------------------------------------------------------
-- League / tournament join code formats: allow legacy AAA#### and new L/T codes
-- ---------------------------------------------------------------------------
alter table public.leagues drop constraint if exists leagues_join_code_format;

alter table public.leagues
  add constraint leagues_join_code_format
  check (
    join_code is null
    or join_code ~ '^[A-Z]{3}[0-9]{4}$'
    or join_code ~ '^L[0-9]{6}$'
  );

alter table public.tournaments drop constraint if exists tournaments_join_code_format;

alter table public.tournaments
  add constraint tournaments_join_code_format
  check (
    join_code is null
    or join_code ~ '^[A-Z]{3}[0-9]{4}$'
    or join_code ~ '^T[0-9]{6}$'
  );

-- ---------------------------------------------------------------------------
-- Permanent six-character golfer player codes (alongside legacy faircard_player_id)
-- ---------------------------------------------------------------------------
alter table public.golfers
  add column if not exists player_code text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'golfers_player_code_format'
  ) then
    alter table public.golfers
      add constraint golfers_player_code_format
      check (
        player_code is null
        or player_code ~ '^[A-Z0-9]{6}$'
      );
  end if;
end
$$;

create unique index if not exists golfers_player_code_uidx
  on public.golfers (player_code)
  where player_code is not null;

-- League memberships: soft-leave without deleting history
alter table public.league_memberships
  add column if not exists status text not null default 'active';

alter table public.league_memberships
  add column if not exists left_at timestamptz;

alter table public.league_memberships
  add column if not exists golfer_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'league_memberships_status_check'
  ) then
    alter table public.league_memberships
      add constraint league_memberships_status_check
      check (status in ('active', 'left'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'league_memberships_golfer_id_fkey'
  ) then
    alter table public.league_memberships
      add constraint league_memberships_golfer_id_fkey
      foreign key (golfer_id)
      references public.golfers (id)
      on delete restrict;
  end if;
end
$$;

-- Soft-leave for clubhouse memberships (already has inactive)
alter table public.clubhouse_memberships
  add column if not exists left_at timestamptz;

-- ---------------------------------------------------------------------------
-- Seed issued_join_codes from existing league / tournament codes (legacy)
-- ---------------------------------------------------------------------------
insert into public.issued_join_codes (code, code_type, owner_table, owner_id, issued_at)
select upper(l.join_code), 'legacy', 'leagues', l.id, coalesce(l.created_at, now())
from public.leagues l
where l.join_code is not null
  and length(trim(l.join_code)) > 0
on conflict (code) do nothing;

insert into public.issued_join_codes (code, code_type, owner_table, owner_id, issued_at)
select upper(t.join_code), 'legacy', 'tournaments', t.id, coalesce(t.created_at, now())
from public.tournaments t
where t.join_code is not null
  and length(trim(t.join_code)) > 0
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Course layouts, holes, tee boxes, yardages, ratings
-- ---------------------------------------------------------------------------
create table if not exists public.course_layouts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  name text not null,
  holes integer not null check (holes in (9, 18)),
  is_primary boolean not null default false,
  notes text not null default '',
  unique (clubhouse_id, name)
);

create index if not exists course_layouts_clubhouse_id_idx
  on public.course_layouts (clubhouse_id);

create table if not exists public.course_holes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  layout_id uuid not null references public.course_layouts (id) on delete cascade,
  hole_number integer not null check (hole_number between 1 and 18),
  name text not null default '',
  par integer not null check (par between 3 and 6),
  stroke_index integer not null check (stroke_index between 1 and 18),
  unique (layout_id, hole_number),
  unique (layout_id, stroke_index)
);

create index if not exists course_holes_layout_id_idx
  on public.course_holes (layout_id);

create table if not exists public.course_tees (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  layout_id uuid not null references public.course_layouts (id) on delete cascade,
  name text not null,
  color text not null default '#64748b',
  sort_order integer not null default 0,
  gender_category text not null default 'all'
    check (gender_category in ('all', 'men', 'women', 'junior')),
  unique (layout_id, name)
);

create index if not exists course_tees_layout_id_idx
  on public.course_tees (layout_id);

create table if not exists public.course_tee_yardages (
  id uuid primary key default gen_random_uuid(),
  tee_id uuid not null references public.course_tees (id) on delete cascade,
  hole_id uuid not null references public.course_holes (id) on delete cascade,
  yardage integer not null check (yardage between 1 and 999),
  unique (tee_id, hole_id)
);

create table if not exists public.course_tee_ratings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tee_id uuid not null references public.course_tees (id) on delete cascade,
  rating_category text not null default 'all'
    check (rating_category in ('all', 'men', 'women', 'junior')),
  course_rating numeric(4,1),
  slope_rating integer,
  front_course_rating numeric(4,1),
  front_slope_rating integer,
  back_course_rating numeric(4,1),
  back_slope_rating integer,
  unique (tee_id, rating_category),
  check (
    slope_rating is null
    or (slope_rating >= 55 and slope_rating <= 155)
  ),
  check (
    front_slope_rating is null
    or (front_slope_rating >= 55 and front_slope_rating <= 155)
  ),
  check (
    back_slope_rating is null
    or (back_slope_rating >= 55 and back_slope_rating <= 155)
  )
);

-- Historical snapshots so edits cannot rewrite completed competitions
create table if not exists public.course_config_snapshots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  layout_id uuid references public.course_layouts (id) on delete set null,
  source text not null default 'manual_save',
  league_id uuid references public.leagues (id) on delete set null,
  tournament_id uuid references public.tournaments (id) on delete set null,
  snapshot_json jsonb not null,
  created_by_manager_id uuid references public.managers (id) on delete set null
);

create index if not exists course_config_snapshots_clubhouse_idx
  on public.course_config_snapshots (clubhouse_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Competition defaults (do not mutate existing competitions when changed)
-- ---------------------------------------------------------------------------
create table if not exists public.clubhouse_competition_defaults (
  clubhouse_id uuid primary key references public.clubhouses (id) on delete cascade,
  updated_at timestamptz not null default now(),
  tee_interval_minutes integer not null default 7
    check (tee_interval_minutes between 1 and 30),
  default_group_size integer not null default 4
    check (default_group_size between 1 and 5),
  default_tee_id uuid references public.course_tees (id) on delete set null,
  default_start_time text not null default '08:00',
  default_holes integer not null default 18 check (default_holes in (9, 18)),
  start_style text not null default 'tee_times'
    check (start_style in ('tee_times', 'shotgun')),
  pairing_mode text not null default 'manual'
    check (pairing_mode in ('manual', 'automatic')),
  scoring_basis text not null default 'net'
    check (scoring_basis in ('gross', 'net', 'combined')),
  handicap_allowance_pct integer not null default 95
    check (handicap_allowance_pct between 0 and 100)
);

-- ---------------------------------------------------------------------------
-- Staff roles + invitations
-- ---------------------------------------------------------------------------
alter table public.clubhouse_managers
  add column if not exists updated_at timestamptz not null default now();

alter table public.clubhouse_managers
  add column if not exists invited_by_manager_id uuid;

alter table public.clubhouse_managers drop constraint if exists clubhouse_managers_role_check;

alter table public.clubhouse_managers
  add constraint clubhouse_managers_role_check
  check (
    role in (
      'owner',
      'manager',
      'course_manager',
      'league_manager',
      'tournament_manager',
      'scorekeeper',
      'readonly'
    )
  );

update public.clubhouse_managers
set role = 'course_manager'
where role = 'manager';

create table if not exists public.clubhouse_staff_invitations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  email text not null,
  role text not null
    check (
      role in (
        'owner',
        'course_manager',
        'league_manager',
        'tournament_manager',
        'scorekeeper',
        'readonly'
      )
    ),
  invited_by_manager_id uuid not null references public.managers (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  token_hash text not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_manager_id uuid references public.managers (id) on delete set null
);

create unique index if not exists clubhouse_staff_invitations_pending_email_uidx
  on public.clubhouse_staff_invitations (clubhouse_id, lower(email))
  where status = 'pending';

create index if not exists clubhouse_staff_invitations_clubhouse_idx
  on public.clubhouse_staff_invitations (clubhouse_id, status);

-- ---------------------------------------------------------------------------
-- Manager account profile fields + pending email verification
-- ---------------------------------------------------------------------------
alter table public.managers
  add column if not exists first_name text not null default '';

alter table public.managers
  add column if not exists last_name text not null default '';

alter table public.managers
  add column if not exists profile_image_url text;

alter table public.managers
  add column if not exists pending_email text;

alter table public.managers
  add column if not exists pending_email_token_hash text;

alter table public.managers
  add column if not exists pending_email_expires_at timestamptz;

alter table public.managers
  add column if not exists updated_at timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- Notification preferences
-- ---------------------------------------------------------------------------
create table if not exists public.manager_notification_preferences (
  manager_id uuid primary key references public.managers (id) on delete cascade,
  updated_at timestamptz not null default now(),
  dashboard_enabled boolean not null default true,
  email_enabled boolean not null default false,
  new_clubhouse_members boolean not null default true,
  handicap_approvals boolean not null default true,
  league_registrations boolean not null default true,
  tournament_registrations boolean not null default true,
  submitted_scorecards boolean not null default true,
  upcoming_league_nights boolean not null default true,
  upcoming_tournaments boolean not null default true,
  scoring_discrepancies boolean not null default true,
  staff_invitations boolean not null default true
);

-- ---------------------------------------------------------------------------
-- Expand activity types (drop/recreate check via constraint replace)
-- ---------------------------------------------------------------------------
alter table public.clubhouse_activity drop constraint if exists clubhouse_activity_activity_type_check;

alter table public.clubhouse_activity
  add constraint clubhouse_activity_activity_type_check
  check (
    activity_type in (
      'golfer_joined_clubhouse',
      'golfer_joined_league',
      'league_created',
      'tournament_created',
      'handicap_approved',
      'handicap_adjusted',
      'pairings_updated',
      'tee_times_assigned',
      'scores_submitted',
      'score_corrected',
      'results_finalized',
      'course_updated',
      'course_ratings_updated',
      'staff_permission_changed',
      'account_security_changed',
      'clubhouse_updated',
      'general'
    )
  );

-- Append-only: revoke update/delete for activity if previously granted
revoke update, delete on table public.clubhouse_activity from service_role;
grant select, insert on table public.clubhouse_activity to service_role;

-- ---------------------------------------------------------------------------
-- RLS + grants for new tables
-- ---------------------------------------------------------------------------
alter table public.course_layouts enable row level security;
alter table public.course_holes enable row level security;
alter table public.course_tees enable row level security;
alter table public.course_tee_yardages enable row level security;
alter table public.course_tee_ratings enable row level security;
alter table public.course_config_snapshots enable row level security;
alter table public.clubhouse_competition_defaults enable row level security;
alter table public.clubhouse_staff_invitations enable row level security;
alter table public.manager_notification_preferences enable row level security;

grant select, insert, update, delete on table public.course_layouts to service_role;
grant select, insert, update, delete on table public.course_holes to service_role;
grant select, insert, update, delete on table public.course_tees to service_role;
grant select, insert, update, delete on table public.course_tee_yardages to service_role;
grant select, insert, update, delete on table public.course_tee_ratings to service_role;
grant select, insert on table public.course_config_snapshots to service_role;
revoke update, delete on table public.course_config_snapshots from service_role;
grant select, insert, update, delete on table public.clubhouse_competition_defaults to service_role;
grant select, insert, update, delete on table public.clubhouse_staff_invitations to service_role;
grant select, insert, update, delete on table public.manager_notification_preferences to service_role;

COMMIT;
