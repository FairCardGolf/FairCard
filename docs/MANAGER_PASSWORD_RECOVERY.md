# Manager Hub password recovery

Prepared for production approval. **Do not apply the SQL migration or deploy until approved.**

## Login investigation (FCG Test / `fcgtest`)

| Check | Result |
|---|---|
| Account exists | Yes — username `fcgtest`, clubhouse **FCG Test** |
| Email verified | Yes |
| Password hash present | Yes — bcrypt (`$2b$`), length 60 |
| Production login API | Healthy — wrong password returns generic `Incorrect username or password.` |
| Auth outage / lockout / missing hash | Not observed |

**Conclusion:** The Manager Hub authentication system is functioning. The failed login is consistent with an **incorrect password** (or using email/course name instead of username). Passwords were not read or modified during investigation.

## What this change adds

1. Login: Forgot password link, show/hide password, generic errors, username hint  
2. `/forgot-password` + `POST /api/auth/forgot-password` (generic confirmation; Resend email)  
3. `/reset-password?token=` + reset APIs (30-minute single-use hashed tokens)  
4. Settings change password: current + new + confirm; bumps `session_version` (invalidates other sessions); confirmation email  
5. Rate limits on forgot/reset; `Sec-Fetch-Site` mutation guard  
6. Migration `20260422_manager_password_reset.sql` — `session_version`, `password_changed_at`, `manager_password_reset_tokens` (no Owner Portal grants)

## Local test results

- Unit tests: **111/111 PASS** (includes password policy, token hashing, JWT `session_version`)  
- SQL workflow (migrate → reset → invalidate tokens → rollback → reapply): **PASS**  
- `npm run build`: **PASS** (routes `/forgot-password`, `/reset-password` present)

## Not done until approval

- Apply migration on Supabase project `sbvhjfjrthnopnlagrkf`  
- Deploy Manager Hub to production  
- Owner Portal / MFA / `ADMIN_DATA_MODE` / C4–C8: untouched / paused  
