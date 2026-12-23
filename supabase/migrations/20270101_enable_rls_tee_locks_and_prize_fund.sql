-- Restore the Hub deny-by-default pattern on tables added in 20261227/20261228.
-- Those migrations revoked PUBLIC and granted service_role, but did not enable RLS.
-- Manager Hub uses service_role, which bypasses RLS. No client policies are added.
-- Staging only until explicit production approval.

alter table public.league_tee_time_locks enable row level security;
alter table public.league_prize_fund_distributions enable row level security;

revoke all on table public.league_tee_time_locks from public, anon, authenticated;
revoke all on table public.league_prize_fund_distributions from public, anon, authenticated;

grant select, insert, update, delete on table public.league_tee_time_locks to service_role;
grant select, insert on table public.league_prize_fund_distributions to service_role;
