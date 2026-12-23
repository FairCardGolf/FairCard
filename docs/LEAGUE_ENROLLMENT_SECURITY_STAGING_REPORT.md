# League Enrollment and Privilege Hardening — Staging Verification Report

**Date:** 2026-12-23  
**Branch:** `cursor/rls-enrollment-guard-02a8`  
**Base commit before this slice:** `d29b0f3`  
**Staging-verified branch:** `cursor/rls-enrollment-guard-02a8`
**Environment:** local staging database `faircard_staging_preprod`  
**Production:** not modified. Production deployment is not authorized.

## Scope completed

1. Retained RLS on `league_tee_time_locks` and `league_prize_fund_distributions`.
2. Audited public-table client privileges and default privileges.
3. Applied a least-privilege revoke on staging only.
4. Enforced active league enrollment for regular golfers at server and database boundaries.
5. Added the Manager Hub enroll / cancel workflow and an existing-schedule warning.
6. Verified substitutes, inactive memberships, cross-clubhouse enrollment, concurrency, unauthorized access, and unchanged historical scoring records.

## Database privilege audit

Production, read-only:

| Finding | Result |
| --- | --- |
| Public base tables | 98 |
| `anon` / `authenticated` SELECT | 0 tables |
| `anon` TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | 70 tables each |
| Tables already without anon TRUNCATE | 28, including ops backups, `admin_*`, `golfer_subscriptions`, `issued_faircard_player_ids`, `manager_password_reset_tokens` |
| PUBLIC grants of those privileges | none in the table-grant inventory |
| Application use of TRUNCATE, REFERENCES, or TRIGGER | none found in Hub source |

Why new tables received the grants:

- Role `postgres` default privileges in `public` grant `anon` and `authenticated` `TRUNCATE`, `REFERENCES`, `TRIGGER`, and `MAINTAIN` (`Dxtm`) on new tables.
- Role `supabase_admin` default privileges grant `anon` and `authenticated` full table privileges (`arwdDxtm`), plus sequence and function privileges.
- `REVOKE ALL FROM PUBLIC` does not remove privileges granted directly to `anon` or `authenticated` by those defaults.

Prevention recommended for a later approved production apply:

- Revoke the leftover client privileges on existing public tables.
- `ALTER DEFAULT PRIVILEGES` for `postgres` so future tables do not grant those client privileges.
- A role that can alter `supabase_admin` defaults must revoke that role’s default grants to `anon` and `authenticated`. The staging migration skips this when `supabase_admin` is absent, and it records a notice if the migration role lacks permission.
- Continue granting `service_role` explicitly in each migration. Do not restore client table DML.

Staging started with no `anon` / `authenticated` table grants. Production-like `TRUNCATE`, `REFERENCES`, and `TRIGGER` grants were applied on staging, then the revoke migration removed them. After revoke, client privilege count was 0. A probe table created afterward received no `anon` or `authenticated` grants.

## Migrations applied on staging only

| Migration | Purpose |
| --- | --- |
| `supabase/migrations/20270101_enable_rls_tee_locks_and_prize_fund.sql` | Retained. RLS enabled. `service_role` keeps lock DML and distribution SELECT/INSERT only. |
| `supabase/migrations/20270102_revoke_client_table_privileges.sql` | Revokes client TRUNCATE/REFERENCES/TRIGGER, and MAINTAIN on PostgreSQL 17. Tightens `postgres` default privileges. Reasserts tee-lock and prize-fund `service_role` grants. |
| `supabase/migrations/20270103_enforce_league_enrollment.sql` | Enrollment triggers, transactional partnership-selection replace, and Start Week enrollment assert before handicap snapshots. |

Staging verification after apply:

- RLS remains enabled on both tables.
- `service_role` can update tee-time locks.
- `service_role` can select and insert prize-fund distributions, and cannot update or delete them.
- `anon` and `authenticated` cannot select tee-time locks or execute the new partnership-selection RPC.

## Enrollment rules

Regular golfers need an active `league_memberships` row. `left` is not active enrollment.

Enforced for:

- Partnership assignment to a league
- Individual golfer assignment
- Single-week generation and regeneration
- Full-season generation
- Manual schedule edits that write a regular golfer
- Schedule publishing
- Start Week

Still allowed:

- Clubhouse partnerships that are not assigned to a league
- Registered substitutes who are active clubhouse members and are not enrolled in the league
- Guest substitutes under the existing guest rules

Existing schedule rows are not deleted. Publish, Start Week, and regeneration stay blocked until the regular golfers are enrolled. The Manager Hub lists the golfers and their permanent Player IDs, with **Enroll Golfers** and **Cancel**. Enrollment is explicit. Partnership members are not removed automatically.

## Staging tests

`npx tsx scripts/staging-enrollment-security-verify.ts` — **30/30 passed**

Covered:

- Fully enrolled partnership assignment
- Partially enrolled partnership blocked, with Player ID `FCJ8GU33GT`
- Completely unenrolled partnership blocked
- Failed assignment left the previous league selection in place
- Clubhouse partnership remained active
- Enrollment followed by partnership assignment, week generation, and season generation
- Existing schedule with an unenrolled regular golfer: publish blocked, matchup count unchanged
- Registered substitute who was not enrolled
- Guest substitute
- Inactive clubhouse membership rejected
- `left` league membership blocked regeneration
- Cross-clubhouse enrollment rejected
- Concurrent enrollment and partnership selection failed closed, then enrollment completed
- Individual assignment of a golfer whose membership was `left`
- Publish and Start Week after enrollment
- Manual enrolled partnership edit
- `anon` / `authenticated` table and RPC denial
- Scorecard, handicap history, points, and payout counts unchanged

`npx tsx scripts/hub-staging-security-concurrency-smoke.ts` — **11/11 passed**

## Automated checks

| Check | Result |
| --- | --- |
| `npm test` | 273 passed, 0 failed |
| `npx tsc --noEmit` | clean |
| `npm run build` | success, Next.js 16.5.0 |

## Browser verification

Staging Manager Hub session on the local staging database, league `[STAGING] Enrollment Workflow`.

- Warning: “This schedule includes golfers who are not enrolled in this league.”
- Dialog listed Jonathan Blake (TEST) `FCJ8GU33GT` and David Coleman (TEST) `FCXFV5BBP4`
- **Cancel** left the 4:00 PM matchup in place
- **Enroll Golfers** enrolled the listed golfers, kept the same matchup, and left the confirmation “Golfers enrolled. Existing matchups were kept.” visible after the week refresh
- Assigning Bishop / Blake after Blake was marked left showed “This partnership contains golfers who are not enrolled in this league.” with Player ID `FCJ8GU33GT`
- **Enroll Golfers** continued the assignment; the matchup remained

Artifacts:

- `/opt/cursor/artifacts/enrollment-workflow-final/enrollment-final-flow.webm`
- `/opt/cursor/artifacts/enrollment-workflow-final/01-warning-and-matchup.png`
- `/opt/cursor/artifacts/enrollment-workflow-final/02-review-golfers-dialog.png`
- `/opt/cursor/artifacts/enrollment-workflow-final/05-success-message-live-after-refresh.png`
- `/opt/cursor/artifacts/enrollment-workflow/10-partnership-enrollment-dialog.png`
- `/opt/cursor/artifacts/enrollment-workflow/14-schedule-after-continued-assignment.png`

## Production status

Read-only recheck after staging work:

- Production RLS on `league_tee_time_locks` and `league_prize_fund_distributions` is still disabled
- Production still grants anon TRUNCATE on 70 tables
- No production migration, merge, or deploy was performed
- Production Test 3 records were not modified
- Scoring simulation was not started
- Historical scores, handicaps, points, and payouts were not changed

## Residual notes

- Existing production schedules that already contain unenrolled regular golfers will remain stored. After an approved apply, publish, Start Week, and regeneration will be blocked until those golfers are enrolled.
- Changing `supabase_admin` default privileges needs a privileged role during the approved production apply.
- Local staging runs PostgreSQL 16, so MAINTAIN revoke was verified from the production privilege catalog and written into the migration for PostgreSQL 17. Staging verified TRUNCATE, REFERENCES, and TRIGGER revoke.
