-- Rollback helper for 20260423_manager_email_login.sql
-- Does NOT drop managers.username, email uniqueness, or name columns —
-- those pre-existed or remain required for safe dual-read. This file is a
-- no-op marker documenting that the email-login transition is additive.

-- Intentionally empty beyond documentation.
select 1;
