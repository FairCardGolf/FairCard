-- FairCard Player ID format: CLUBHOUSE_PREFIX (2–5 letters) + 5 digits.
-- Ordered after production 20261216* migrations (supersedes earlier 20260424 stamp).
-- Does NOT convert existing faircard_player_id values.
-- Backward compatible with the currently deployed Hub: legacy FC* IDs remain valid.

-- Stored Player ID prefix (separate from join_code_prefix used for AAA#### clubhouse join codes)
alter table public.clubhouses
  add column if not exists player_id_prefix text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'clubhouses_player_id_prefix_format'
  ) then
    alter table public.clubhouses
      add constraint clubhouses_player_id_prefix_format
      check (
        player_id_prefix is null
        or player_id_prefix ~ '^[A-Z]{2,5}$'
      );
  end if;
end $$;

-- Original clubhouse that issued the Player ID (immutable once set)
alter table public.golfers
  add column if not exists original_clubhouse_id uuid
    references public.clubhouses (id) on delete set null;

create index if not exists golfers_original_clubhouse_id_idx
  on public.golfers (original_clubhouse_id);

-- Accept legacy FC* IDs and new PREFIX+5DIGITS IDs. Existing rows keep their IDs.
alter table public.golfers
  drop constraint if exists golfers_faircard_player_id_format;

alter table public.golfers
  add constraint golfers_faircard_player_id_format
  check (
    faircard_player_id ~ '^[A-Z]{2,5}[0-9]{5}$'
    or faircard_player_id ~ '^FC[A-Z0-9]{6,12}$'
  );

-- Case-insensitive uniqueness (Player IDs are case-insensitive for lookup)
create unique index if not exists golfers_faircard_player_id_lower_uidx
  on public.golfers (lower(faircard_player_id));

-- Permanent issuance registry so IDs are never reused after golfer row deletion.
create table if not exists public.issued_faircard_player_ids (
  faircard_player_id text not null,
  golfer_id uuid null references public.golfers (id) on delete set null,
  issued_at timestamptz not null default now(),
  constraint issued_faircard_player_ids_format check (
    faircard_player_id ~ '^[A-Z]{2,5}[0-9]{5}$'
    or faircard_player_id ~ '^FC[A-Z0-9]{6,12}$'
  )
);

create unique index if not exists issued_faircard_player_ids_lower_uidx
  on public.issued_faircard_player_ids (lower(faircard_player_id));

create index if not exists issued_faircard_player_ids_golfer_id_idx
  on public.issued_faircard_player_ids (golfer_id);

alter table public.issued_faircard_player_ids enable row level security;

revoke all on table public.issued_faircard_player_ids from anon, authenticated;
grant select, insert on table public.issued_faircard_player_ids to service_role;

-- Backfill registry from existing golfers (no ID changes).
insert into public.issued_faircard_player_ids (faircard_player_id, golfer_id, issued_at)
select g.faircard_player_id, g.id, coalesce(g.created_at, now())
from public.golfers g
where not exists (
  select 1
  from public.issued_faircard_player_ids i
  where lower(i.faircard_player_id) = lower(g.faircard_player_id)
);

comment on column public.clubhouses.player_id_prefix is
  'Optional 2–5 letter FairCard Player ID prefix. Independent of join_code_prefix.';

comment on column public.golfers.original_clubhouse_id is
  'Clubhouse used when the golfer first received a FairCard Player ID. Never rewritten on later joins.';

comment on table public.issued_faircard_player_ids is
  'Permanent registry of issued FairCard Player IDs. Rows persist after golfer deletion so IDs are never reused.';

comment on constraint golfers_faircard_player_id_format on public.golfers is
  'New format PREFIX+5 digits; legacy FC[A-Z0-9]{6,12} retained until approved conversion.';
