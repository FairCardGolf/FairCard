-- Rollback for 20260422_manager_password_reset.sql
-- Does not remove managers.password_hash or other account data.

begin;

drop function if exists public.consume_manager_password_reset(text, text);

drop table if exists public.manager_password_reset_tokens;

alter table public.managers
  drop column if exists session_version;

alter table public.managers
  drop column if exists password_changed_at;

commit;
