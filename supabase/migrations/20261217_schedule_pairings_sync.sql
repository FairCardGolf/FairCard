-- Additive: enable Schedule → Pairings sync for guests and stable participant links.
-- Does NOT modify existing rows. Safe to apply; not applied to production in this PR.
-- Preserves C0–C8 / service_role-only posture.

begin;

-- Guests need nullable player_id (registered golfers still unique per event).
alter table public.league_pairing_players
  alter column player_id drop not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'league_pairing_players_player_xor'
  ) then
    alter table public.league_pairing_players
      add constraint league_pairing_players_player_xor
      check (
        (player_id is not null and guest_golfer_id is null)
        or (player_id is null and guest_golfer_id is not null)
        or (player_id is null and guest_golfer_id is null and display_name is not null)
      );
  end if;
end
$$;

-- One pairing-player row per matchup participant (idempotent sync).
create unique index if not exists league_pairing_players_matchup_participant_uidx
  on public.league_pairing_players (matchup_participant_id)
  where matchup_participant_id is not null;

-- Reverse lookup: at most one matchup linked to a pairing.
create unique index if not exists league_event_matchups_pairing_uidx
  on public.league_event_matchups (pairing_id)
  where pairing_id is not null;

-- Session-level advisory lock for concurrent Schedule→Pairings sync.
create or replace function public.faircard_lock_league_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text, 0));
end;
$$;

revoke all on function public.faircard_lock_league_event(uuid) from public;
grant execute on function public.faircard_lock_league_event(uuid) to service_role;

commit;
