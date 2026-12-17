-- Multi-division schedules share a league_event but use per-division tee slots.
-- Unique (league_event_id, slot_index) blocked generating a second division
-- after 20261226 scoped the +100000 renumber offset to the replace division
-- (so other divisions' slots stay in place and collide with 1..N inserts).
--
-- Slot index is ordinal within a division (or undivided week), not globally
-- across all divisions on the same calendar week.
--
-- Additive / backward-compatible. Staging only until explicit production approval.

alter table public.league_event_matchups
  drop constraint if exists league_event_matchups_league_event_id_slot_index_key;

create unique index if not exists league_event_matchups_event_division_slot_uidx
  on public.league_event_matchups (
    league_event_id,
    coalesce(division_id, '00000000-0000-0000-0000-000000000000'::uuid),
    slot_index
  );

comment on index public.league_event_matchups_event_division_slot_uidx is
  'Tee slot uniqueness is per division (or undivided event). Divisions may both use slot 1.';
