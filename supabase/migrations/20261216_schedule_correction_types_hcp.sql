-- Extend league_schedule_corrections types for chronological HCP corrections.

begin;

alter table public.league_schedule_corrections
  drop constraint if exists league_schedule_corrections_correction_type_check;

alter table public.league_schedule_corrections
  add constraint league_schedule_corrections_correction_type_check
  check (correction_type in (
    'assign_substitute',
    'remove_substitute',
    'retroactive_substitute',
    'transfer_score_ownership',
    'guest_score_entry',
    'retroactive_handicap_correction'
  ));

commit;
