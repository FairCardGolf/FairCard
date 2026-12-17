-- Additive: alternating / per-week course sides for leagues.
-- Safe with currently deployed Hub (defaults; new columns unused until Hub deploy).
-- Does NOT convert historical leagues. Does NOT touch orphan pairings or Player IDs.
-- NOT applied to production until explicit approval.

begin;

alter table public.leagues
  add column if not exists course_side_mode text not null default 'static';

alter table public.leagues
  drop constraint if exists leagues_course_side_mode_check;

alter table public.leagues
  add constraint leagues_course_side_mode_check
  check (course_side_mode in ('static', 'alternate'));

alter table public.leagues
  add column if not exists alternate_start_side text;

alter table public.leagues
  drop constraint if exists leagues_alternate_start_side_check;

alter table public.leagues
  add constraint leagues_alternate_start_side_check
  check (
    alternate_start_side is null
    or alternate_start_side in ('front_nine', 'back_nine')
  );

comment on column public.leagues.course_side_mode is
  'static = single course_side for season; alternate = Front/Back rotate by week.';
comment on column public.leagues.alternate_start_side is
  'When course_side_mode=alternate, Week 1 side (front_nine or back_nine).';

alter table public.league_events
  add column if not exists course_side text;

-- Backfill event sides from parent league where missing
update public.league_events e
set course_side = coalesce(
  e.course_side,
  (
    select case
      when l.course_side_mode = 'alternate' then
        case
          when coalesce(l.alternate_start_side, 'front_nine') = 'back_nine' then
            case when (e.week_number % 2) = 1 then 'back_nine' else 'front_nine' end
          else
            case when (e.week_number % 2) = 1 then 'front_nine' else 'back_nine' end
        end
      else l.course_side
    end
    from public.leagues l
    where l.id = e.league_id
  ),
  case when e.holes = 9 then 'front_nine' else 'full_course' end
)
where e.course_side is null;

alter table public.league_events
  alter column course_side set default 'full_course';

alter table public.league_events
  alter column course_side set not null;

alter table public.league_events
  drop constraint if exists league_events_course_side_check;

alter table public.league_events
  add constraint league_events_course_side_check
  check (course_side in ('front_nine', 'back_nine', 'full_course'));

comment on column public.league_events.course_side is
  'Played side for this week; may override league alternate pattern for this week only.';

alter table public.league_event_handicap_snapshots
  add column if not exists course_side text;

alter table public.league_event_handicap_snapshots
  drop constraint if exists league_event_handicap_snapshots_course_side_check;

alter table public.league_event_handicap_snapshots
  add constraint league_event_handicap_snapshots_course_side_check
  check (
    course_side is null
    or course_side in ('front_nine', 'back_nine', 'full_course')
  );

commit;
