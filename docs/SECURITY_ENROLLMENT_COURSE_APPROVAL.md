# Security, Enrollment, and Course Configuration — Production Approval Package

**Branch:** `cursor/rls-enrollment-guard-02a8`  
**Verified code commit:** `4e8a833094ea39487258e635a4e5d521a26ae01f`  
**Status:** Staging verification complete. **Do not merge, deploy, apply production migrations, or simulate Test 3 scores until explicitly approved.**

This package is the approval request. It is not itself that approval.

## Decision requested

Approve a later production apply of the four migrations below and a later Hub deploy of this branch. Production remains unchanged until that approval.

## Included changes

| Requested change | Where it lives | Staging result |
| --- | --- | --- |
| RLS on `league_tee_time_locks` and `league_prize_fund_distributions` | `20270101_enable_rls_tee_locks_and_prize_fund.sql` | Enabled. `service_role` keeps lock DML. Prize-fund distributions stay SELECT/INSERT only. |
| Revoke unnecessary client `TRUNCATE`, `REFERENCES`, `TRIGGER`, and `MAINTAIN` | `20270102_revoke_client_table_privileges.sql` | Staging client privilege count is 0. |
| Stop future migrations from re-granting those client privileges | Same migration, `postgres` default privileges | Probe tables on staging received no `anon` / `authenticated` grants. |
| Transactional league enrollment validation | `20270103_enforce_league_enrollment.sql` plus Hub server checks | Regular golfers need active enrollment for assignment, generation, regeneration, manual edits, publish, and Start Week. |
| Manager enrollment resolution | Manager Hub enrollment dialog | Warning, Player IDs, Cancel, Enroll Golfers, and continued assignment verified in the browser. |
| Registered and guest substitute exceptions | Enrollment migration and schedule checks | Unenrolled registered substitutes and guest substitutes remained allowed. |
| In-place course save | `20270104_save_course_layout_in_place.sql` | Existing layout, hole, and tee IDs were preserved. |
| Nine-hole rating validation and persistence | Course validation and save RPC | Incomplete front/back pairs are rejected. Complete pairs persist. |
| Preserve yardages and historical competition data | In-place save; Start Week and tournament snapshots | Staging yardage count, locked handicap snapshots, and finalized results stayed unchanged. |

## Migrations, in apply order

1. `supabase/migrations/20270101_enable_rls_tee_locks_and_prize_fund.sql`
2. `supabase/migrations/20270102_revoke_client_table_privileges.sql`
3. `supabase/migrations/20270103_enforce_league_enrollment.sql`
4. `supabase/migrations/20270104_save_course_layout_in_place.sql`

`20270104` also makes the course-hole unique constraints deferrable so an in-place hole update can swap stroke indexes inside one transaction. It grants the save function to `service_role` only.

## How saved course ratings reach competitions

- An unstarted league week does not store course ratings. Start Week reads the current Settings → Course layout and locks the side-specific rating, slope, and par onto `league_event_handicap_snapshots`.
- A tournament created after the course save copies the current side-specific ratings onto the tournament and its rounds, and snapshots the hole card.
- Handicap processing for a started week uses the snapshot ratings, not a later Settings change.
- Locked scorecards and finalized weeks are not rewritten by a course save.

Staging check `scripts/staging-course-rating-competition-verify.ts` passed 10/10:

- Saved front ratings resolved to 35.4 / 122 / par 36
- Saved back ratings resolved to 35.8 / 126 / par 36
- Saved 18-hole ratings resolved to 71.2 / 128 / par 72
- Unstarted 9-hole league weeks were present and unstarted
- Newly created front-nine and back-nine tournaments copied those saved ratings
- A later course save changed future rating resolution
- The already created tournament kept the ratings copied at creation
- The existing unstarted seed tournament kept its stored null ratings
- Locked handicap snapshot hashes, locked scorecards, finalized week count, handicap history, and payouts were unchanged

## Test results

| Check | Result |
| --- | --- |
| `npm test` | 277 passed, 0 failed |
| `npx tsc --noEmit` | clean |
| `npm run build` | success, Next.js 16.5.0 |
| `scripts/staging-enrollment-security-verify.ts` | 30/30 |
| `scripts/hub-staging-security-concurrency-smoke.ts` | 11/11 |
| `scripts/test-handicap-security-gate.mjs` | passed, including 24 handicap unit checks and staging RLS/grant checks |
| `scripts/staging-course-layout-save-verify.ts` | 6/6 |
| `scripts/staging-course-rating-competition-verify.ts` | 10/10 |

## Browser verification

Staging Manager Hub, 2026-12-23.

Enrollment, league `[STAGING] Enrollment Workflow`, join code L113930:

- Warning shown for the existing Week 1 matchup
- Dialog listed Jonathan Blake (TEST) `FCJ8GU33GT` and David Coleman (TEST) `FCXFV5BBP4`
- Cancel left the matchup in place
- Enroll Golfers kept the matchup and left “Golfers enrolled. Existing matchups were kept.” visible after refresh

Course save, FCG Test, `[TEST-SEED] Primary 18`, with the layout not marked primary before save:

- Save Changes returned “Course configuration saved.”
- Reload still showed 71.2 / 128, Front CR 35.4, Front Slope 122, Back CR 35.8, Back Slope 126
- Layout ID, tee ID, and hole IDs were unchanged
- Stored yardage count remained 0

## Production status at package time

Read-only:

- RLS is still disabled on `league_tee_time_locks` and `league_prize_fund_distributions`
- `anon` still has TRUNCATE on 70 public tables
- None of the four new functions are present
- FCG Test layout `d5a9cba6-89c7-4ee5-b17c-ac57beed192f` is still `is_primary = false`, with 18-hole ratings 71.2 / 128 and empty nine-hole ratings
- Production default privileges still grant `anon` and `authenticated` `Dxtm` on new tables created by `postgres`, and full table, sequence, and function rights on objects created by `supabase_admin`

## Outstanding issues

1. Production apply still needs a privileged role to revoke `supabase_admin` default privileges. The migration emits a notice if the migration role cannot do that.
2. After apply, publish, Start Week, and regeneration stay blocked for any live schedule whose regular golfers are not actively enrolled. Existing matchups are kept.
3. Saving Settings → Course does not rewrite ratings already stored on an existing tournament. A tournament created before the nine-hole ratings are saved keeps those stored ratings until a manager updates that tournament. The staging seed tournament `[TEST-SEED] FCG Seed Open` currently has null ratings and no rounds.
4. League scorecard save still loads the full 18-hole card and the 18-hole course rating and slope. Start Week and handicap processing use the week’s side-specific snapshot. This approval pass did not submit scores.
5. Production nine-hole ratings are still empty. Nine-hole Start Week cannot lock a course handicap until those pairs are saved after the course-save fix is deployed.

## Production pre-apply checklist

- Written approval for this package
- Fresh production backup accepted under the usual release gate
- List scheduled regular golfers who are not actively enrolled, including Test 3, without changing those records during the listing
- Apply the four migrations in order
- Have a privileged role finish the `supabase_admin` default-privilege revoke
- Recheck RLS, client privilege counts, `service_role` grants, and RPC execute grants
- Confirm C0–C8 protections, Owner Portal isolation, and existing RPC restrictions
- Deploy the Hub only after the migration checks
- Do not simulate Test 3 scores as part of this release

## Rollback plan

If the Hub deploy must be reversed, redeploy the previously approved production Hub commit. Do not rewrite scores, handicaps, points, or payouts to roll back.

Database rollback is a separate approved change, not an automatic down migration:

- `20270104`: drop `faircard_save_course_configuration`. The deferrable hole constraints can remain. Ratings saved by managers after deploy stay saved.
- `20270103`: drop the enrollment triggers and restore `faircard_start_league_week_tx` from the previous migration only after approval. Do not delete schedule rows to undo enrollment enforcement.
- `20270102`: do not restore client `TRUNCATE`, `REFERENCES`, or `TRIGGER` unless a specific approved rollback requires it. If default privileges must be restored, do that explicitly and recheck them.
- `20270101`: disable RLS on the two tables only with approval. Keep prize-fund distributions append-only unless that protection is separately approved for removal.

A backup restore is the fallback if a migration apply fails partway and the post-apply checks do not pass.

## Explicitly not done

- Production migration apply
- Merge to `main`
- Production deploy
- Production Test 3 record changes
- Test 3 score simulation
