-- FairCard Manager Hub — clubhouses, golfers, handicaps, notifications, activity
-- Non-destructive, safe to re-run. Does not delete managers, leagues, or join codes.
-- Keeps RLS enabled. Grants minimum privileges to service_role only.
-- Does not grant anon or authenticated.

-- ---------------------------------------------------------------------------
-- Stable clubhouse IDs (preserve existing course_name associations)
-- ---------------------------------------------------------------------------
create table if not exists public.clubhouses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  name_normalized text not null
);

create unique index if not exists clubhouses_name_normalized_uidx
  on public.clubhouses (name_normalized);

alter table public.managers
  add column if not exists clubhouse_id uuid;

alter table public.leagues
  add column if not exists clubhouse_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'managers_clubhouse_id_fkey'
  ) then
    alter table public.managers
      add constraint managers_clubhouse_id_fkey
      foreign key (clubhouse_id)
      references public.clubhouses (id)
      on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'leagues_clubhouse_id_fkey'
  ) then
    alter table public.leagues
      add constraint leagues_clubhouse_id_fkey
      foreign key (clubhouse_id)
      references public.clubhouses (id)
      on delete restrict;
  end if;
end
$$;

-- Backfill clubhouses from existing manager / league course names
insert into public.clubhouses (name, name_normalized)
select distinct on (lower(trim(src.course_name)))
  trim(src.course_name) as name,
  lower(trim(src.course_name)) as name_normalized
from (
  select course_name from public.managers where course_name is not null
  union all
  select course_name from public.leagues where course_name is not null
) src
where trim(src.course_name) <> ''
  and not exists (
    select 1
    from public.clubhouses c
    where c.name_normalized = lower(trim(src.course_name))
  )
order by lower(trim(src.course_name)), trim(src.course_name);

update public.managers m
set clubhouse_id = c.id
from public.clubhouses c
where m.clubhouse_id is null
  and c.name_normalized = lower(trim(m.course_name));

update public.leagues l
set clubhouse_id = c.id
from public.clubhouses c
where l.clubhouse_id is null
  and c.name_normalized = lower(trim(l.course_name));

create index if not exists managers_clubhouse_id_idx
  on public.managers (clubhouse_id);

create index if not exists leagues_clubhouse_id_idx
  on public.leagues (clubhouse_id);

-- ---------------------------------------------------------------------------
-- Global FairCard golfer accounts (one account, many clubhouses)
-- ---------------------------------------------------------------------------
create table if not exists public.golfers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  faircard_player_id text not null,
  email text,
  first_name text not null,
  last_name text not null,
  -- Stored signed: positive = strokes received; negative = plus handicap (e.g. -2.5 = +2.5)
  faircard_handicap numeric(5,1),
  handicap_status text not null default 'pending_review'
    check (
      handicap_status in (
        'pending_review',
        'manager_approved',
        'faircard_calculated',
        'official'
      )
    ),
  self_reported_handicap numeric(5,1),
  rounds_played integer not null default 0
    check (rounds_played >= 0),
  constraint golfers_faircard_player_id_format
    check (faircard_player_id ~ '^FC[A-Z0-9]{6,12}$'),
  constraint golfers_faircard_handicap_range
    check (
      faircard_handicap is null
      or faircard_handicap between -10.0 and 54.0
    ),
  constraint golfers_self_reported_handicap_range
    check (
      self_reported_handicap is null
      or self_reported_handicap between -10.0 and 54.0
    )
);

create unique index if not exists golfers_faircard_player_id_uidx
  on public.golfers (faircard_player_id);

create unique index if not exists golfers_email_lower_uidx
  on public.golfers (lower(email))
  where email is not null;

create index if not exists golfers_name_idx
  on public.golfers (last_name, first_name);

-- ---------------------------------------------------------------------------
-- Clubhouse memberships (no duplicate golfer per clubhouse)
-- ---------------------------------------------------------------------------
create table if not exists public.clubhouse_memberships (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  golfer_id uuid not null references public.golfers (id) on delete cascade,
  joined_at timestamptz not null default now(),
  status text not null default 'active'
    check (status in ('active', 'inactive')),
  -- Clubhouse-scoped review queue (does not imply USGA Official Handicap)
  handicap_review_status text not null default 'pending_review'
    check (
      handicap_review_status in (
        'pending_review',
        'manager_approved',
        'not_required'
      )
    ),
  self_reported_handicap numeric(5,1),
  -- Provisional FairCard Handicap for this clubhouse only
  provisional_handicap numeric(5,1),
  review_notes text not null default '',
  reviewed_by_manager_id uuid references public.managers (id) on delete set null,
  reviewed_at timestamptz,
  constraint clubhouse_memberships_self_reported_range
    check (
      self_reported_handicap is null
      or self_reported_handicap between -10.0 and 54.0
    ),
  constraint clubhouse_memberships_provisional_range
    check (
      provisional_handicap is null
      or provisional_handicap between -10.0 and 54.0
    )
);

create unique index if not exists clubhouse_memberships_clubhouse_golfer_uidx
  on public.clubhouse_memberships (clubhouse_id, golfer_id);

create index if not exists clubhouse_memberships_clubhouse_id_idx
  on public.clubhouse_memberships (clubhouse_id);

create index if not exists clubhouse_memberships_golfer_id_idx
  on public.clubhouse_memberships (golfer_id);

create index if not exists clubhouse_memberships_pending_review_idx
  on public.clubhouse_memberships (clubhouse_id, handicap_review_status)
  where handicap_review_status = 'pending_review';

-- ---------------------------------------------------------------------------
-- Handicap history (supports future calc + official integrations)
-- ---------------------------------------------------------------------------
create table if not exists public.handicap_history (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  golfer_id uuid not null references public.golfers (id) on delete cascade,
  clubhouse_id uuid references public.clubhouses (id) on delete set null,
  previous_handicap numeric(5,1),
  new_handicap numeric(5,1) not null,
  changed_at timestamptz not null default now(),
  manager_id uuid references public.managers (id) on delete set null,
  reason text not null default '',
  source text not null
    check (
      source in (
        'manager_approval',
        'self_report',
        'faircard_calculation',
        'official_import',
        'system'
      )
    ),
  -- Scope: global FairCard Handicap vs clubhouse provisional only
  scope text not null default 'global'
    check (scope in ('global', 'clubhouse_provisional')),
  constraint handicap_history_new_range
    check (new_handicap between -10.0 and 54.0),
  constraint handicap_history_previous_range
    check (
      previous_handicap is null
      or previous_handicap between -10.0 and 54.0
    )
);

create index if not exists handicap_history_golfer_id_idx
  on public.handicap_history (golfer_id, changed_at desc);

create index if not exists handicap_history_clubhouse_id_idx
  on public.handicap_history (clubhouse_id, changed_at desc);

-- Append-only: block UPDATE/DELETE of handicap history rows
do $$
begin
  if to_regprocedure('public.faircard_handicap_history_immutable()') is null then
    execute $fn$
      create function public.faircard_handicap_history_immutable()
      returns trigger
      language plpgsql
      as $body$
      begin
        raise exception 'handicap_history is append-only and cannot be modified or deleted';
      end;
      $body$
    $fn$;
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_trigger
    where tgname = 'handicap_history_no_update'
      and tgrelid = 'public.handicap_history'::regclass
  ) then
    create trigger handicap_history_no_update
      before update on public.handicap_history
      for each row
      execute function public.faircard_handicap_history_immutable();
  end if;

  if not exists (
    select 1
    from pg_trigger
    where tgname = 'handicap_history_no_delete'
      and tgrelid = 'public.handicap_history'::regclass
  ) then
    create trigger handicap_history_no_delete
      before delete on public.handicap_history
      for each row
      execute function public.faircard_handicap_history_immutable();
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Rounds played (stub for future scoring; Total Rounds uses this table)
-- ---------------------------------------------------------------------------
create table if not exists public.golf_rounds (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  golfer_id uuid not null references public.golfers (id) on delete cascade,
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  league_event_id uuid references public.league_events (id) on delete set null,
  played_on date not null default (timezone('utc', now()))::date,
  status text not null default 'completed'
    check (status in ('scheduled', 'in_progress', 'completed', 'void')),
  holes integer check (holes is null or holes in (9, 18))
);

create index if not exists golf_rounds_clubhouse_id_idx
  on public.golf_rounds (clubhouse_id);

create index if not exists golf_rounds_golfer_id_idx
  on public.golf_rounds (golfer_id);

create index if not exists golf_rounds_completed_idx
  on public.golf_rounds (clubhouse_id, status)
  where status = 'completed';

-- ---------------------------------------------------------------------------
-- Manager notifications (real events only — no seed rows)
-- ---------------------------------------------------------------------------
create table if not exists public.manager_notifications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  manager_id uuid not null references public.managers (id) on delete cascade,
  type text not null
    check (
      type in (
        'golfer_joined_clubhouse',
        'handicap_review_required',
        'pairings_required',
        'tee_times_required',
        'results_attention',
        'general'
      )
    ),
  title text not null,
  body text not null default '',
  href text not null default '/dashboard',
  related_golfer_id uuid references public.golfers (id) on delete set null,
  related_league_id uuid references public.leagues (id) on delete set null,
  related_event_id uuid references public.league_events (id) on delete set null,
  read_at timestamptz
);

create index if not exists manager_notifications_manager_unread_idx
  on public.manager_notifications (manager_id, created_at desc)
  where read_at is null;

create index if not exists manager_notifications_clubhouse_id_idx
  on public.manager_notifications (clubhouse_id, created_at desc);

-- Dedupe pairing/tee reminders per manager + event + type
create unique index if not exists manager_notifications_event_type_uidx
  on public.manager_notifications (manager_id, type, related_event_id)
  where related_event_id is not null
    and type in ('pairings_required', 'tee_times_required', 'results_attention');

-- Dedupe handicap review notice per manager + golfer
create unique index if not exists manager_notifications_handicap_golfer_uidx
  on public.manager_notifications (manager_id, type, related_golfer_id)
  where related_golfer_id is not null
    and type = 'handicap_review_required'
    and read_at is null;

-- ---------------------------------------------------------------------------
-- Clubhouse activity feed
-- ---------------------------------------------------------------------------
create table if not exists public.clubhouse_activity (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  clubhouse_id uuid not null references public.clubhouses (id) on delete cascade,
  activity_type text not null
    check (
      activity_type in (
        'golfer_joined_clubhouse',
        'golfer_joined_league',
        'league_created',
        'handicap_approved',
        'pairings_updated',
        'tee_times_assigned',
        'scores_submitted',
        'results_finalized',
        'general'
      )
    ),
  title text not null,
  summary text not null default '',
  href text not null default '/dashboard',
  golfer_id uuid references public.golfers (id) on delete set null,
  league_id uuid references public.leagues (id) on delete set null,
  manager_id uuid references public.managers (id) on delete set null,
  related_event_id uuid references public.league_events (id) on delete set null
);

create index if not exists clubhouse_activity_clubhouse_created_idx
  on public.clubhouse_activity (clubhouse_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.clubhouses enable row level security;
alter table public.golfers enable row level security;
alter table public.clubhouse_memberships enable row level security;
alter table public.handicap_history enable row level security;
alter table public.golf_rounds enable row level security;
alter table public.manager_notifications enable row level security;
alter table public.clubhouse_activity enable row level security;

-- ---------------------------------------------------------------------------
-- service_role grants (prevent 42501). No anon/authenticated grants.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on table public.clubhouses to service_role;
grant select, insert, update, delete on table public.golfers to service_role;
grant select, insert, update, delete on table public.clubhouse_memberships to service_role;
-- History is append-only: no UPDATE/DELETE grant
grant select, insert on table public.handicap_history to service_role;
revoke update, delete on table public.handicap_history from service_role;
grant select, insert, update, delete on table public.golf_rounds to service_role;
grant select, insert, update, delete on table public.manager_notifications to service_role;
grant select, insert, update, delete on table public.clubhouse_activity to service_role;
grant select, update on table public.managers to service_role;
grant select, insert, update, delete on table public.leagues to service_role;

-- ---------------------------------------------------------------------------
-- Atomic FairCard Handicap approval (single transaction)
-- Validates manager owns the clubhouse membership, prevents duplicate approval,
-- writes append-only history, and never overwrites established global handicaps.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regprocedure(
    'public.faircard_approve_membership_handicap(uuid,uuid,numeric,text)'
  ) is null then
    execute $fn$
      create function public.faircard_approve_membership_handicap(
        p_manager_id uuid,
        p_membership_id uuid,
        p_starting_handicap numeric,
        p_notes text default ''
      )
      returns table (
        membership_id uuid,
        golfer_id uuid,
        updated_global boolean,
        clubhouse_id uuid
      )
      language plpgsql
      security definer
      set search_path = public
      as $body$
      declare
        v_manager_clubhouse uuid;
        v_membership public.clubhouse_memberships%rowtype;
        v_golfer public.golfers%rowtype;
        v_now timestamptz := now();
        v_notes text := coalesce(nullif(trim(p_notes), ''), 'Manager assigned initial FairCard Handicap');
        v_can_set_global boolean;
        v_updated_global boolean := false;
      begin
        if p_starting_handicap is null
           or p_starting_handicap < -10.0
           or p_starting_handicap > 54.0 then
          raise exception 'Invalid FairCard Handicap value';
        end if;

        select m.clubhouse_id
          into v_manager_clubhouse
        from public.managers m
        where m.id = p_manager_id;

        if v_manager_clubhouse is null then
          raise exception 'Manager clubhouse not found';
        end if;

        select *
          into v_membership
        from public.clubhouse_memberships cm
        where cm.id = p_membership_id
          and cm.clubhouse_id = v_manager_clubhouse
        for update;

        if not found then
          raise exception 'Membership not found for this clubhouse';
        end if;

        if v_membership.handicap_review_status <> 'pending_review' then
          raise exception 'This golfer has already been reviewed';
        end if;

        select *
          into v_golfer
        from public.golfers g
        where g.id = v_membership.golfer_id
        for update;

        if not found then
          raise exception 'Golfer account not found';
        end if;

        update public.clubhouse_memberships
        set provisional_handicap = p_starting_handicap,
            handicap_review_status = 'manager_approved',
            review_notes = coalesce(p_notes, ''),
            reviewed_by_manager_id = p_manager_id,
            reviewed_at = v_now,
            updated_at = v_now
        where id = v_membership.id
          and handicap_review_status = 'pending_review';

        if not found then
          raise exception 'This golfer has already been reviewed';
        end if;

        insert into public.handicap_history (
          golfer_id,
          clubhouse_id,
          previous_handicap,
          new_handicap,
          changed_at,
          manager_id,
          reason,
          source,
          scope
        ) values (
          v_golfer.id,
          v_membership.clubhouse_id,
          v_membership.provisional_handicap,
          p_starting_handicap,
          v_now,
          p_manager_id,
          v_notes,
          'manager_approval',
          'clubhouse_provisional'
        );

        v_can_set_global :=
          v_golfer.faircard_handicap is null
          or v_golfer.handicap_status = 'pending_review';

        if v_can_set_global then
          update public.golfers
          set faircard_handicap = p_starting_handicap,
              handicap_status = 'manager_approved',
              updated_at = v_now
          where id = v_golfer.id;

          insert into public.handicap_history (
            golfer_id,
            clubhouse_id,
            previous_handicap,
            new_handicap,
            changed_at,
            manager_id,
            reason,
            source,
            scope
          ) values (
            v_golfer.id,
            v_membership.clubhouse_id,
            v_golfer.faircard_handicap,
            p_starting_handicap,
            v_now,
            p_manager_id,
            coalesce(
              nullif(trim(p_notes), ''),
              'Initial FairCard Handicap approved by clubhouse manager'
            ),
            'manager_approval',
            'global'
          );

          v_updated_global := true;
        end if;

        update public.manager_notifications
        set read_at = v_now
        where clubhouse_id = v_membership.clubhouse_id
          and type = 'handicap_review_required'
          and related_golfer_id = v_golfer.id
          and read_at is null;

        membership_id := v_membership.id;
        golfer_id := v_golfer.id;
        updated_global := v_updated_global;
        clubhouse_id := v_membership.clubhouse_id;
        return next;
      end;
      $body$
    $fn$;
  end if;
end
$$;

revoke all on function public.faircard_approve_membership_handicap(uuid, uuid, numeric, text)
  from public;
grant execute on function public.faircard_approve_membership_handicap(uuid, uuid, numeric, text)
  to service_role;
