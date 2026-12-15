# Manager Hub password recovery

## Production status

| Item | Status |
|---|---|
| SQL migration `manager_password_reset` | **Applied** (`20261215020344`) |
| App deploy | **Live** on `www.faircardgolf.com` (password recovery + login-by-email fix) |
| `fcgtest` account | Password reset succeeded (`session_version=3`); sign in as `fcgtest` or `admin@faircardgolf.com` |
| Owner Portal / `ADMIN_DATA_MODE` / C4–C8 | Untouched / paused |

## Post-reset login note

Manager Hub login accepts **username or email**. After a reset, the login page prefills the username from the reset flow so managers are not stuck trying email-only against the old username field.

## Preflight results (before apply)

1. Backup: created locked fingerprint table `_ops_backup_20260422_managers_pre_pw_reset` (1 row). Supabase project `ACTIVE_HEALTHY`.
2. Existing accounts/passwords unchanged before and after migration.
3. Atomic consume via `consume_manager_password_reset(token_hash, password_hash)`.
4. Session invalidation via `managers.session_version` checked in `getSession()` (all Hub layouts).
5. Reset links prefer `https://www.faircardgolf.com`.
6. Resend already used for verification emails; forgot-password API returns branded-flow generic confirmation.
7. Rate limits use existing `rate_limit_buckets` (+ Sec-Fetch-Site on mutations).
8. `faircard_admin` has no SELECT/INSERT/EXECUTE on reset tokens/function.

## Manual owner test

Use Forgot password with the FCG Test manager email yourself. Do not rely on automated password changes.
