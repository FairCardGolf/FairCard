-- Shared rate-limit buckets for serverless API protection.
-- Safe to re-run.

create table if not exists public.rate_limit_buckets (
  bucket_key text primary key,
  count integer not null default 0 check (count >= 0),
  reset_at timestamptz not null
);

create index if not exists rate_limit_buckets_reset_at_idx
  on public.rate_limit_buckets (reset_at);

alter table public.rate_limit_buckets enable row level security;
-- No public policies: only the service role (Next.js server) can read/write.
