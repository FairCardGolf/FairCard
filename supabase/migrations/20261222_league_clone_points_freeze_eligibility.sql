-- Freeze points settings per week; flight eligibility; clone support columns.
-- Staging only until explicit production approval.

begin;

-- Per-event frozen copy of points rules (set at Start Week; never silently rewrite)
alter table public.league_events
  add column if not exists points_settings_snapshot jsonb;

comment on column public.league_events.points_settings_snapshot is
  'Frozen points configuration at Start Week. Historical points use this snapshot, not live settings.';

-- Flight eligibility on points settings (league-scoped)
alter table public.league_points_settings
  add column if not exists include_unenrolled_registered_subs boolean not null default false;

alter table public.league_points_settings
  add column if not exists include_guest_subs boolean not null default false;

-- Default Mode A for any rows that somehow had Mode B from early staging defaults
update public.league_points_settings
set extra_hole_points_rule = 'strokes_only'
where extra_hole_points_rule is distinct from 'strokes_only'
  and extra_hole_points_rule is distinct from 'extra_hole_points';

alter table public.league_points_settings
  alter column extra_hole_points_rule set default 'strokes_only';

-- Division archive must not abandon active competition: track archive reason
alter table public.league_divisions
  add column if not exists archive_blocked_reason text;

-- Prize pot confirmation required on clone / season setup
alter table public.league_prize_pots
  add column if not exists confirmed_at timestamptz;

alter table public.league_prize_pots
  add column if not exists confirmed_by_manager_id uuid;

commit;
