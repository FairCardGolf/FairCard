-- Grant Hub service_role access to league expansion tables.
-- RLS remains enabled; service_role is the Manager Hub server path (same as legacy league tables).
-- Staging only until explicit production approval.

begin;

grant select, insert, update, delete on table public.league_divisions to service_role;
grant select, insert, update, delete on table public.league_teams to service_role;
grant select, insert, update, delete on table public.league_points_settings to service_role;
grant select, insert, update, delete on table public.league_match_point_results to service_role;
grant select, insert, update, delete on table public.league_prize_pots to service_role;
grant select, insert, update, delete on table public.league_payout_records to service_role;
grant select, insert, update, delete on table public.league_week_flights to service_role;

commit;
