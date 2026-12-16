-- Isolated fictional FairCard Manager Hub preview dataset.
-- Never connected to production Supabase.

create table if not exists preview_meta (
  key text primary key,
  value text not null
);

create table if not exists clubhouses (
  id text primary key,
  name text not null,
  join_code text not null
);

create table if not exists golfers (
  id text primary key,
  clubhouse_id text not null references clubhouses(id),
  first_name text not null,
  last_name text not null,
  faircard_handicap numeric(5,1),
  handicap_status text not null,
  rounds_played integer not null default 0,
  pending_approval boolean not null default false
);

create table if not exists partnerships (
  id text primary key,
  clubhouse_id text not null references clubhouses(id),
  name text not null,
  golfer_a_id text not null references golfers(id),
  golfer_b_id text not null references golfers(id),
  status text not null default 'active'
);

create table if not exists guests (
  id text primary key,
  clubhouse_id text not null references clubhouses(id),
  first_name text not null,
  last_name text not null,
  handicap numeric(5,1)
);

create table if not exists leagues (
  id text primary key,
  clubhouse_id text not null references clubhouses(id),
  name text not null,
  season_label text not null,
  weeks integer not null
);

create table if not exists league_weeks (
  id text primary key,
  league_id text not null references leagues(id),
  week_number integer not null,
  event_date date not null,
  phase text not null,
  frozen_handicaps boolean not null default false,
  notes text not null default ''
);

create table if not exists matchups (
  id text primary key,
  week_id text not null references league_weeks(id),
  tee_time text not null,
  side_a text not null,
  side_b text not null,
  has_registered_sub boolean not null default false,
  has_guest_sub boolean not null default false
);

create table if not exists tournaments (
  id text primary key,
  clubhouse_id text not null references clubhouses(id),
  name text not null,
  status text not null,
  rounds integer not null,
  notes text not null default ''
);

create table if not exists tournament_rounds (
  id text primary key,
  tournament_id text not null references tournaments(id),
  round_number integer not null,
  round_date date not null,
  start_time text not null,
  tee_name text not null,
  holes integer not null,
  course_rating numeric(4,1),
  slope_rating integer,
  tee_par integer,
  example_playing_hcp integer
);

create table if not exists handicap_history (
  id serial primary key,
  golfer_id text not null references golfers(id),
  changed_on date not null,
  source text not null,
  previous_handicap numeric(5,1),
  new_handicap numeric(5,1),
  reason text not null
);

create table if not exists golf_rounds (
  id text primary key,
  golfer_id text not null references golfers(id),
  played_on date not null,
  holes integer not null,
  gross_score integer not null,
  differential numeric(6,2),
  source text not null,
  voided boolean not null default false
);

create table if not exists processing_issues (
  id text primary key,
  clubhouse_id text not null references clubhouses(id),
  kind text not null,
  summary text not null,
  detail text not null
);

create table if not exists preview_audit (
  id serial primary key,
  created_at timestamptz not null default now(),
  action text not null,
  detail text not null default ''
);

insert into preview_meta (key, value) values
  ('isolation', 'no_production_supabase'),
  ('dataset', 'fictional_twin_oaks_cedar_ridge'),
  ('version', '2026-12-16-preview-v1')
on conflict (key) do update set value = excluded.value;

insert into clubhouses (id, name, join_code) values
  ('ch_twin_oaks', 'Twin Oaks Preview Clubhouse', 'TOP4821'),
  ('ch_cedar_ridge', 'Cedar Ridge Preview Clubhouse', 'CRP7730')
on conflict (id) do nothing;

-- 40 registered golfers at Twin Oaks (g01..g40); 8 at Cedar Ridge for isolation
insert into golfers (id, clubhouse_id, first_name, last_name, faircard_handicap, handicap_status, rounds_played, pending_approval)
select
  'g' || lpad(n::text, 2, '0'),
  'ch_twin_oaks',
  (array['Alex','Jordan','Sam','Casey','Riley','Morgan','Avery','Quinn','Taylor','Cameron',
          'Drew','Jamie','Reese','Harper','Parker','Skyler','Rowan','Finley','Hayden','Blake',
          'Logan','Emerson','Sawyer','Dakota','Kendall','Peyton','Sydney','Charlie','Frankie','Jessie',
          'Robin','Shawn','Terry','Chris','Pat','Lee','Dale','Lynn','Tracy','Kelly'])[n],
  (array['Rivera','Lee','Patel','Nguyen','Brooks','Chen','Walsh','Diaz','Owen','Kim',
          'Foster','Hayes','Singh','Cole','Bennett','Price','Reed','Hughes','Bailey','Murray',
          'Cox','Ward','Torres','Perry','Long','Powell','Jenkins','Fisher','Butler','Simmons',
          'Foster','Graham','Sullivan','Wallace','Woods','West','Reynolds','Porter','Hunter','Lane'])[n],
  round((4.0 + (n % 18) + (n % 7) * 0.3)::numeric, 1),
  case when n <= 5 then 'pending_approval' else 'faircard_calculated' end,
  3 + (n % 12),
  n <= 5
from generate_series(1, 40) as n
on conflict (id) do nothing;

insert into golfers (id, clubhouse_id, first_name, last_name, faircard_handicap, handicap_status, rounds_played, pending_approval)
select
  'cr_g' || lpad(n::text, 2, '0'),
  'ch_cedar_ridge',
  (array['Nora','Elliot','Micah','Sage','Blair','Eden','Jules','Remy'])[n],
  (array['Adler','Boone','Cross','Drake','Ellis','Frost','Gale','Holt'])[n],
  round((6.0 + n * 1.2)::numeric, 1),
  'manager_approved',
  2 + n,
  false
from generate_series(1, 8) as n
on conflict (id) do nothing;

-- Mark pending approvals explicitly
update golfers set handicap_status = 'pending_approval', pending_approval = true
where id in ('g01','g02','g03','g04','g05');

-- 20 two-person partnerships (g01-g02 ... g39-g40)
insert into partnerships (id, clubhouse_id, name, golfer_a_id, golfer_b_id, status)
select
  'p' || lpad(n::text, 2, '0'),
  'ch_twin_oaks',
  'Team ' || n,
  'g' || lpad(((n - 1) * 2 + 1)::text, 2, '0'),
  'g' || lpad(((n - 1) * 2 + 2)::text, 2, '0'),
  'active'
from generate_series(1, 20) as n
on conflict (id) do nothing;

insert into guests (id, clubhouse_id, first_name, last_name, handicap) values
  ('guest_01', 'ch_twin_oaks', 'Morgan', 'Visitor', 14.0),
  ('guest_02', 'ch_twin_oaks', 'Riley', 'DropIn', 18.5),
  ('guest_03', 'ch_twin_oaks', 'Chris', 'TempPlay', 11.2),
  ('guest_cr1', 'ch_cedar_ridge', 'Cedar', 'Guest', 16.0)
on conflict (id) do nothing;

insert into leagues (id, clubhouse_id, name, season_label, weeks) values
  ('lg_mens_twin', 'ch_twin_oaks', 'Twin Oaks Men''s Weeknight League', '2026 Season', 16),
  ('lg_cedar_social', 'ch_cedar_ridge', 'Cedar Ridge Social Nine', '2026 Season', 8)
on conflict (id) do nothing;

-- 16-week season: weeks 1-6 completed/finalized, week 7 active+frozen, 8-16 upcoming
insert into league_weeks (id, league_id, week_number, event_date, phase, frozen_handicaps, notes)
select
  'lw_' || lpad(n::text, 2, '0'),
  'lg_mens_twin',
  n,
  (date '2026-03-03' + ((n - 1) * 7)),
  case
    when n <= 6 then 'finalized'
    when n = 7 then 'in_progress'
    else 'upcoming'
  end,
  n = 7,
  case
    when n = 7 then 'Active week — FairCard indexes frozen for competition'
    when n <= 6 then 'Completed week with scored matchups'
    else 'Scheduled'
  end
from generate_series(1, 16) as n
on conflict (id) do nothing;

-- Sample matchups for active week 7 + a completed week
insert into matchups (id, week_id, tee_time, side_a, side_b, has_registered_sub, has_guest_sub) values
  ('m_w7_1', 'lw_07', '17:30', 'Team 1 (Alex / Jordan)', 'Team 2 (Sam / Casey)', false, false),
  ('m_w7_2', 'lw_07', '17:38', 'Team 3 (Riley / Morgan) + REG SUB Avery', 'Team 4 (Quinn / Taylor)', true, false),
  ('m_w7_3', 'lw_07', '17:46', 'Team 5 (Cameron / Drew) + GUEST Morgan Visitor', 'Team 6 (Jamie / Reese)', false, true),
  ('m_w7_4', 'lw_07', '17:54', 'Team 7 (Harper / Parker)', 'Team 8 (Skyler / Rowan)', false, false),
  ('m_w6_1', 'lw_06', '17:30', 'Team 9 (Finley / Hayden)', 'Team 10 (Blake / Logan)', true, false),
  ('m_w6_2', 'lw_06', '17:38', 'Team 11 + GUEST Riley DropIn', 'Team 12 (Sawyer / Dakota)', false, true)
on conflict (id) do nothing;

insert into tournaments (id, clubhouse_id, name, status, rounds, notes) values
  ('t_two_day', 'ch_twin_oaks', 'Lakeside Two-Day Classic (36 holes)', 'active', 2,
   'Frozen FairCard index for entire event. Per-round PH from Blue then White tees. golf_rounds wait until finalize.'),
  ('t_multi_tee', 'ch_twin_oaks', 'Member-Guest Multi-Tee Challenge', 'upcoming', 3,
   'Three rounds, different tees (Championship / White / Gold). Same-day AM/PM possible on round 2.'),
  ('t_cedar_nine', 'ch_cedar_ridge', 'Cedar Ridge Nine-Hole Cup', 'draft', 1,
   'Isolated second clubhouse tournament — not visible to Twin Oaks managers in a real Hub.')
on conflict (id) do nothing;

insert into tournament_rounds (id, tournament_id, round_number, round_date, start_time, tee_name, holes, course_rating, slope_rating, tee_par, example_playing_hcp) values
  ('tr_td_1', 't_two_day', 1, '2026-07-11', '08:00', 'Blue', 18, 72.4, 135, 72, 15),
  ('tr_td_2', 't_two_day', 2, '2026-07-12', '07:30', 'White', 18, 70.1, 122, 72, 12),
  ('tr_mt_1', 't_multi_tee', 1, '2026-08-01', '07:00', 'Championship', 18, 73.1, 138, 72, 16),
  ('tr_mt_2', 't_multi_tee', 2, '2026-08-01', '13:30', 'White', 18, 70.1, 122, 72, 12),
  ('tr_mt_3', 't_multi_tee', 3, '2026-08-02', '08:00', 'Gold', 18, 68.5, 118, 71, 11)
on conflict (id) do nothing;

-- Historical rounds + handicap changes for first 12 golfers
insert into golf_rounds (id, golfer_id, played_on, holes, gross_score, differential, source, voided)
select
  'gr_' || g.n || '_' || r.n,
  'g' || lpad(g.n::text, 2, '0'),
  date '2026-02-01' + ((g.n + r.n) * 3),
  18,
  78 + ((g.n + r.n) % 10),
  round((10.0 + (g.n % 5) + r.n * 0.4)::numeric, 2),
  case when r.n % 2 = 0 then 'league_finalization' else 'tournament_finalization' end,
  false
from generate_series(1, 12) as g(n)
cross join generate_series(1, 4) as r(n)
on conflict (id) do nothing;

insert into handicap_history (golfer_id, changed_on, source, previous_handicap, new_handicap, reason)
select
  'g' || lpad(n::text, 2, '0'),
  date '2026-01-15',
  'manager_approval',
  null,
  round((12.0 + (n % 6))::numeric, 1),
  'Starting FairCard Handicap approval'
from generate_series(6, 12) as n;

insert into handicap_history (golfer_id, changed_on, source, previous_handicap, new_handicap, reason)
values
  ('g06', '2026-03-20', 'manual_adjustment', 12.0, 11.2, 'Committee review after winter layoff'),
  ('g06', '2026-04-15', 'league_finalization', 11.2, 10.8, 'Week 4 eligible rounds'),
  ('g07', '2026-05-01', 'tournament_finalization', 13.0, 12.4, 'Spring Open eligible rounds'),
  ('g08', '2026-05-20', 'retroactive_correction', 14.1, 13.6, 'Substitute ownership correction'),
  ('g09', '2026-06-01', 'manual_adjustment', 9.5, 9.0, 'Audited mid-season adjustment — locks untouched');

insert into processing_issues (id, clubhouse_id, kind, summary, detail) values
  ('issue_ratings', 'ch_twin_oaks', 'awaiting_ratings',
   '2 league scorecards awaiting course rating/slope',
   'Week 5 cards for Team 15 cannot compute differentials until Twin Oaks White tee ratings are confirmed.'),
  ('issue_incomplete', 'ch_twin_oaks', 'skipped_incomplete',
   '1 tournament scorecard incomplete',
   'Member-Guest practice card missing holes 16–18 — excluded from FairCard Handicap processing.')
on conflict (id) do nothing;
