# Manager Hub email-only login

## Status

| Item | Status |
|---|---|
| Hub SQL `manager_email_login` | **Applied** to production |
| Owner Portal SQL `admin_visible_managers_names` | **Applied** to production |
| Pre-migrate fingerprint backup | `_ops_backup_20260423_managers_pre_email_login` |
| App changes (Hub + Owner Portal) | Branch `cursor/email-only-login-02a8` → production deploy |
| Owner Portal / `ADMIN_DATA_MODE` / C4–C8 | Untouched / isolated / paused |

## Behavior

- Login identifier is **email only** (trim + lowercase).
- Signup collects **first name, last name, email, password, course name**.
- Legacy `managers.username` is retained and auto-generated for new accounts (JWT / internal only).
- Existing passwords, IDs, clubhouse memberships, and competition data are preserved.
- Password recovery, change password, change email, rate limits, hashing, and session_version remain.
- Owner Portal lists **name + email** via extended `admin_visible_managers` (still read-only; no MFA/auth changes).
- `ADMIN_DATA_MODE=isolated`; C4–C8 remain paused.

## Production preflight (before apply)

1. Confirm `select lower(email), count(*) from managers group by 1 having count(*) > 1` is empty.
2. Apply Hub migration on a clone/staging first.
3. Apply Owner Portal view migration after Hub name columns exist.
4. Deploy Hub app, then Owner Portal app.
5. Smoke: register → verify → login by email → forgot/reset → change password → change email.
6. Confirm `fcgtest` / `admin@faircardgolf.com` signs in with current password.

## Local verification

```bash
# Unit tests
npm test

# SQL workflow (local Postgres only)
DATABASE_URL=postgres://postgres@127.0.0.1:5432/fc_hub_email_login_test \
  node scripts/test-manager-email-login.mjs
```
