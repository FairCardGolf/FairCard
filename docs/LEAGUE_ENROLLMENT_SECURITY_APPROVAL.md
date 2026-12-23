# League Enrollment and Privilege Hardening — Production Approval Package

**Branch:** `cursor/rls-enrollment-guard-02a8`  
**Status:** Staging verification complete. **Do not merge, deploy, or apply production migrations until explicitly approved.**

## Decision requested

Approve a later production apply of these staging-verified migrations and the Hub enrollment workflow. This package is not itself that approval.

## Proposed production migrations, in order

1. `supabase/migrations/20270101_enable_rls_tee_locks_and_prize_fund.sql`
   - Enable RLS on `league_tee_time_locks` and `league_prize_fund_distributions`
   - Keep `service_role` SELECT/INSERT/UPDATE/DELETE on tee-time locks
   - Keep prize-fund distributions append-only for `service_role`: SELECT and INSERT only
2. `supabase/migrations/20270102_revoke_client_table_privileges.sql`
   - Revoke `TRUNCATE`, `REFERENCES`, `TRIGGER`, and `MAINTAIN` from `anon`, `authenticated`, and `PUBLIC` on public tables
   - Stop `postgres` default privileges from granting those client privileges on future tables
   - Reassert the tee-lock and prize-fund `service_role` grants
3. `supabase/migrations/20270103_enforce_league_enrollment.sql`
   - Require active league enrollment for regular scheduled golfers
   - Allow registered substitutes and guest substitutes
   - Block publish and Start Week while an unenrolled regular golfer remains
   - Replace league partnership selections in one transaction

## Privileged follow-up required at apply time

Production default privileges for `supabase_admin` currently grant `anon` and `authenticated` full rights on new public tables, sequences, and functions. The migration attempts that revoke and emits a notice if the migration role cannot alter `supabase_admin` defaults. A privileged role must complete that revoke during the approved apply, then confirm:

- new tables created by `postgres` and `supabase_admin` do not grant client privileges
- `service_role` grants remain explicit
- Owner Portal / admin tables stay inaccessible to `anon` and `authenticated`

## Application behavior after approval

- Regular golfers must be actively enrolled before league assignment, schedule generation, manual schedule edits, publish, and Start Week
- Managers see the affected golfers and permanent Player IDs
- Managers must confirm **Enroll Golfers**; Cancel leaves partnerships, team IDs, and matchups unchanged
- Existing schedules are not deleted or rebuilt to hide unenrolled golfers
- Clubhouse partnerships can still exist without league enrollment
- Registered substitutes and guest substitutes keep the current substitution rules

## Production pre-apply checklist

- Fresh production backup accepted under the usual release gate
- Confirm Test 3 and other live leagues: list any scheduled regular golfers who are not actively enrolled
- Do not rewrite historical scores, handicaps, points, or payouts
- Apply the three migrations only after explicit approval
- Recheck RLS, client privilege counts, `service_role` grants, and RPC execute grants
- Confirm C0–C8 protections, Owner Portal isolation, and existing RPC restrictions
- Deploy Hub only after the migrations and the post-apply checks

## Explicitly out of scope until approval

- Production migration apply
- Merge to `main`
- Production deploy
- Production Test 3 record changes
- Scoring simulation

## Staging evidence

See `docs/LEAGUE_ENROLLMENT_SECURITY_STAGING_REPORT.md`.

Staging results:

- Privilege and enrollment verification: 30/30
- Existing security/concurrency smoke: 11/11
- Unit tests: 273/273
- TypeScript: clean
- Production build: success
- Manager Hub browser workflow: warning, Player IDs, Cancel, Enroll Golfers, lasting confirmation, and continued partnership assignment verified
