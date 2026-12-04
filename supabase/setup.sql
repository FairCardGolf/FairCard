-- Run this once in the Supabase SQL Editor (Dashboard → SQL → New query).
-- Safe to re-run: uses IF NOT EXISTS.

-- Lead form submissions from the FairCard marketing site
create table if not exists public.info_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  full_name text not null,
  email text not null,
  course_name text not null,
  league_size integer not null check (league_size > 0),
  biggest_headache text
);

-- Course manager accounts (username login; email can change later)
create table if not exists public.managers (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  username text not null,
  email text not null,
  course_name text not null,
  password_hash text not null,
  constraint managers_username_format check (username ~ '^[a-z0-9_]{3,32}$')
);

create unique index if not exists managers_username_uidx
  on public.managers (username);

create unique index if not exists managers_email_uidx
  on public.managers (lower(email));

alter table public.managers enable row level security;

-- Privacy-friendly first-party analytics (page views + form submits)
create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  event_type text not null check (event_type in ('page_view', 'form_submit')),
  path text
);

-- Lock tables down: only the service role (server) can read/write.
alter table public.info_requests enable row level security;
alter table public.analytics_events enable row level security;

-- No public policies on purpose.
-- Your Next.js API routes use the service_role key, which bypasses RLS.

-- Helpful indexes for the dashboard
create index if not exists info_requests_created_at_idx
  on public.info_requests (created_at desc);

create index if not exists info_requests_email_course_created_idx
  on public.info_requests (email, course_name, created_at desc);

create index if not exists analytics_events_created_at_idx
  on public.analytics_events (created_at desc);

create index if not exists analytics_events_type_idx
  on public.analytics_events (event_type);

-- Example analytics queries (run anytime in SQL Editor):
-- select count(*) as page_views from analytics_events where event_type = 'page_view';
-- select count(*) as form_submits from analytics_events where event_type = 'form_submit';
