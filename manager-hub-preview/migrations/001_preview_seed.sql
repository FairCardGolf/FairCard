-- Isolated Manager Hub preview database (platform-provisioned).
-- No production connection. Sample data only.

create table if not exists preview_checklist (
  id text primary key,
  label text not null,
  status text not null default 'ready',
  notes text not null default ''
);

insert into preview_checklist (id, label, status, notes) values
  ('partners-reset', 'Create Partners reset behavior', 'ready', 'Sample partners form resets after save.'),
  ('weekly-edit', 'Weekly schedule editing', 'ready', 'Drag tee times and edit week settings.'),
  ('season-gen', 'Automatic season generation', 'ready', 'Round-robin sample season.'),
  ('dnd', 'Drag-and-drop scheduling', 'ready', 'Client-side reorder demo.'),
  ('dup-golfer', 'Duplicate golfer prevention', 'ready', 'Blocked when same golfer appears twice.'),
  ('subs', 'Substitute assignments', 'ready', 'Registered + guest substitutes.'),
  ('guests', 'Guest Golfers', 'ready', 'Clubhouse-scoped guest list.'),
  ('start-week', 'Start Week', 'ready', 'Freezes sample week handicaps.'),
  ('finalize-week', 'Finalize Week', 'ready', 'Marks sample week finalized.'),
  ('multi-day', 'Multi-day tournament setup', 'ready', 'Two-day 36-hole + different tees.'),
  ('hcp-dash', 'Handicaps dashboard', 'ready', 'Summary + processing issues.'),
  ('hcp-hist', 'Individual handicap history', 'ready', 'Append-only sample history.'),
  ('manual-adj', 'Manual adjustments', 'ready', 'Reason required; locks untouched.'),
  ('locks', 'Active handicap locks', 'ready', 'League + tournament lock samples.'),
  ('issues', 'Processing issues', 'ready', 'Missing ratings sample.'),
  ('pdf-week', 'Weekly schedule PDF', 'ready', 'Download sample layout.'),
  ('pdf-season', 'Full-season schedule PDF', 'ready', 'Download sample layout.'),
  ('hcp-export', 'Handicap PDF and CSV exports', 'ready', 'Download sample exports.')
on conflict (id) do nothing;

create table if not exists preview_audit (
  id serial primary key,
  created_at timestamptz not null default now(),
  action text not null,
  detail text not null default ''
);
