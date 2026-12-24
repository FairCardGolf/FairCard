# Security, Enrollment, Course Configuration, and Nine-Hole Scoring — Production Approval Package

**Branch:** `cursor/rls-enrollment-guard-02a8`  
**Verified code commit:** `0f0b8dcee9e776f68bce119bef4d15c05660e6a7`  
**Status:** Staging verification complete. **Do not merge, deploy, apply production migrations, or simulate Test 3 scores until explicitly approved.**

This package is the approval request. It is not itself that approval.

## Decision requested

Approve a later production apply of the five migrations below and a later Hub deploy of this branch. Production remains unchanged until that approval.

## Nine-hole scorecard finding

The previous package left this open: league scorecard save loaded the full 18-hole card and the live 18-hole course rating and slope, while Start Week and handicap processing used the week snapshot.

That was a functional scoring bug for nine-hole competitions.

Before the fix, the scoring page showed all 18 holes. Submission required all 18. A manager who entered only the played nine could not submit. If all 18 were entered, gross and net included the unplayed nine. Stroke allocation used 18-hole stroke indexes and an 18-hole round length. Net enablement used the live 18-hole rating and slope, so a missing nine-hole rating could be masked by the 18-hole pair.

Those wrong gross totals would then flow into handicap differentials, round history, shared handicap updates, individual payouts, and team payouts, because those steps read `gross_total`. Match points already selected the played side and looked up scores by course hole number, but they still depended on the stored hole scores.

Start Week already locked side-specific ratings when those ratings existed. Handicap processing already used the snapshot and the nine-hole differential method. The scorecard path did not.

## Fix

League scorecard load and save now:

- Use holes 1–9 for a front-nine week and holes 10–18 for a back-nine week.
- Keep course hole numbers so match points can still find the scores.
- Remap stroke indexes to 1–9 for the played nine.
- Use the locked snapshot course rating and slope for net scoring.
- Refuse to substitute the 18-hole rating when the locked nine-hole rating is missing.
- Keep the snapshot playing handicap. Rounded match-play handicaps stay separate from decimal payout handicaps.
- Ignore scores for holes that are not on the played card, so an 18-hole entry cannot inflate a nine-hole total.
- Leave locked scorecards and finalized weeks unchanged.

Finalize preview and net finalization readiness now use the week’s locked side ratings, or the current side-specific layout ratings before Start Week. They do not treat 18-hole ratings as a nine-hole substitute.

Start Week already calculated the played side. The start transaction did not persist `course_side` on the snapshot. Migration `20270105_snapshot_course_side.sql` stores that side on newly locked snapshots. It does not rewrite snapshots that are already locked.

18-hole league scorecards still load holes 1–18. Tournament scoring was not changed.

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
| Nine-hole league scorecards | Scorecard load/save, finalize rating checks, snapshot side | Front and back weeks scored from the played nine and the locked side ratings. |
| Preserve yardages and historical competition data | In-place save; Start Week and tournament snapshots | Other staging leagues’ locked snapshots and finalized weeks stayed unchanged. |

## Migrations, in apply order

1. `supabase/migrations/20270101_enable_rls_tee_locks_and_prize_fund.sql`
2. `supabase/migrations/20270102_revoke_client_table_privileges.sql`
3. `supabase/migrations/20270103_enforce_league_enrollment.sql`
4. `supabase/migrations/20270104_save_course_layout_in_place.sql`
5. `supabase/migrations/20270105_snapshot_course_side.sql`

`20270104` also makes the course-hole unique constraints deferrable so an in-place hole update can swap stroke indexes inside one transaction. It grants the save function to `service_role` only.

`20270105` replaces `faircard_start_league_week_tx` so a newly started week stores the played course side on each handicap snapshot. Execute remains granted to `service_role` only.

## Staging nine-hole league

Isolated league: `[STAGING] Nine-Hole Scorecard`, id `3880e537-5478-4047-804a-ef364a706434`, join code L841586.

Course values used for the two started weeks, then restored afterward:

- 18-hole par 72, Course Rating 71.2, Slope 128
- Front par 36, front CR 35.4, front slope 126
- Back par 36, back CR 35.8, back slope 130
- Handicap allowance 95%
- Week 1 front nine, Week 2 back nine

After the check, staging Settings → Course was restored to front slope 122 and back slope 126. The two started weeks kept the ratings locked at Start Week.

Eight fictional golfers completed both weeks through Start Week, scorecard save and submit, review, Finalize Week, handicap processing, payouts, standings, and the weekly results PDF. `scripts/staging-nine-hole-scorecard-verify.ts` passed 69/69 against the stored results.

### Representative expected versus actual

Course handicap is `index × slope / 113 + (rating − par)`. Decimal payout handicap is that course handicap times 95%, rounded to 2 decimals. Match-play handicap is the decimal payout handicap rounded to a whole number. Nine-hole differential doubles gross and course rating, then uses the locked slope.

**Drew Pell, Week 1, front nine**

| Item | Expected | Actual |
| --- | --- | --- |
| Locked index | 18.1 | 18.1 |
| Locked rating / slope / par | 35.4 / 126 / 36 | 35.4 / 126 / 36 |
| Match-play handicap | 19 | 19 |
| Decimal payout handicap | 18.60 | 18.60 |
| Gross / scorecard net | 47 / 28 | 47 / 28 |
| Payout net | 28.40 | 28.40, first place, $40 |
| Differential | 20.8 | 20.8 |
| Handicap after Week 1 | 20.8 | 20.8 |

**Finley Cho, Week 2, back nine**

| Item | Expected | Actual |
| --- | --- | --- |
| Locked index after Week 1 | 28.0 | 28.0 |
| Locked rating / slope / par / side | 35.8 / 130 / 36 / back nine | 35.8 / 130 / 36 / back nine |
| Match-play handicap | 30 | 30 |
| Decimal payout handicap | 30.41 | 30.41 |
| Gross / scorecard net | 51 / 21 | 51 / 21 |
| Payout net | 20.59 | 20.59, first place, $40 |
| Differential | 26.4 | 26.4 |
| Handicap after both weeks | 27.2 | 27.2 |

**Harper Voss, Week 2, decimal payout versus rounded net**

Voss and Pell both had scorecard nets of 25. Voss’s decimal payout net was 25.42. Pell’s was 25.46. Voss received second place and $30. Pell received third place and $20. The rounded match-play handicaps stayed 21 and 23.

Week 1 match points were 3.5–6.5 and 6.5–3.5. Week 2 match points were 2.5–7.5 and 2–8. An independent recalculation from the stored hole scores and locked match-play handicaps matched all four results. Cumulative Points tab totals were 14, 11.5, 9, and 5.5.

The weekly results PDFs listed the same prize places. The PDF shows gross minus the rounded playing handicap. Payout ranking used the decimal payout handicap.

Browser checks on the staging Hub:

- Week 1 Drew Pell card showed holes 1–9, gross 47, net 28, handicap 19.
- Week 2 Finley Cho card showed holes 10–18, gross 51, net 21, handicap 30.
- Both finalized weeks showed 9/9 holes, Approved groups, and scores locked.
- An 18-hole league card still showed holes 1–18 and par 72.

## How saved course ratings reach competitions

- An unstarted league week does not store course ratings. Start Week reads the current Settings → Course layout and locks the side-specific rating, slope, and par onto `league_event_handicap_snapshots`.
- A tournament created after the course save copies the current side-specific ratings onto the tournament and its rounds, and snapshots the hole card.
- Handicap processing and nine-hole scorecard net scoring for a started week use the snapshot ratings, not a later Settings change.
- Locked scorecards and finalized weeks are not rewritten by a course save.

## `supabase_admin` default privileges

Applying the `supabase_admin` default-privilege revoke requires additional credentials or a manual action. It was not skipped silently.

Read-only production check on project `sbvhjfjrthnopnlagrkf`:

- The connected role is `postgres`.
- `postgres` is not a superuser.
- `postgres` is not a member of `supabase_admin`.
- `supabase_admin` still grants `anon` and `authenticated` full table rights `arwdDxtm`, sequence rights `rwU`, and function execute.
- `postgres` default privileges still grant `anon` and `authenticated` `Dxtm` on new tables.

`ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin` requires membership in `supabase_admin` or a superuser. The production migration role used here cannot make that change. Migration `20270102` catches `insufficient_privilege` and emits a notice. A privileged role must run the revoke during the approved apply, then confirm that new tables, sequences, and functions created by `supabase_admin` no longer grant client privileges.

Staging has no `supabase_admin` role, so that part of the migration is skipped there.

## Test results

| Check | Result |
| --- | --- |
| `npm test` | 285 passed, 0 failed |
| `npx tsc --noEmit` | clean |
| `npm run build` | success, Next.js 16.5.0 |
| `scripts/staging-enrollment-security-verify.ts` | 30/30 |
| `scripts/hub-staging-security-concurrency-smoke.ts` | 11/11 |
| `scripts/test-handicap-security-gate.mjs` | passed, including 24 handicap unit checks and staging RLS/grant checks |
| `scripts/staging-course-layout-save-verify.ts` | 6/6 |
| `scripts/staging-course-rating-competition-verify.ts` | 10/10 |
| `scripts/staging-nine-hole-scorecard-verify.ts` | 69/69 |
| Nine-hole scorecard unit tests | 8/8, included in `npm test` |

## Production status

Production was not modified in this pass.

Still true from the previous read-only production review, and not changed here:

- RLS is still disabled on `league_tee_time_locks` and `league_prize_fund_distributions`
- `anon` still has TRUNCATE on 70 public tables
- None of the five new functions are present
- FCG Test layout `d5a9cba6-89c7-4ee5-b17c-ac57beed192f` is still `is_primary = false`, with 18-hole ratings 71.2 / 128 and empty nine-hole ratings

Rechecked read-only in this pass: production default privileges and the connected role’s inability to alter `supabase_admin` defaults.

## Outstanding issues

1. Production apply still needs a privileged role to revoke `supabase_admin` default privileges. The ordinary `postgres` migration role cannot do that.
2. After apply, publish, Start Week, and regeneration stay blocked for any live schedule whose regular golfers are not actively enrolled. Existing matchups are kept.
3. Saving Settings → Course does not rewrite ratings already stored on an existing tournament. A tournament created before the nine-hole ratings are saved keeps those stored ratings until a manager updates that tournament. The staging seed tournament `[TEST-SEED] FCG Seed Open` currently has null ratings and no rounds.
4. Production nine-hole ratings are still empty. Nine-hole Start Week cannot lock a course handicap until those pairs are saved after the course-save fix is deployed.
5. Week 1 of the staging nine-hole league was started before `20270105`, so those locked snapshots have a blank `course_side`. Their holes, ratings, slope, and par are the front-nine values. Week 2 snapshots store `back_nine`. Already locked snapshots were not rewritten.
6. The general Standings page still says league match-play standings are not implemented. The league Points tab shows the cumulative match points.
7. The staging league badge still reads Upcoming because the season dates are in June 2027. The finalized weeks themselves show scores locked.

## Production pre-apply checklist

- Written approval for this package
- Fresh production backup accepted under the usual release gate
- List scheduled regular golfers who are not actively enrolled, including Test 3, without changing those records during the listing
- Apply the five migrations in order
- Have a privileged role finish the `supabase_admin` default-privilege revoke
- Recheck RLS, client privilege counts, `service_role` grants, and RPC execute grants
- Confirm C0–C8 protections, Owner Portal isolation, and existing RPC restrictions
- Deploy the Hub only after the migration checks
- Save production nine-hole ratings before starting any nine-hole week
- Do not simulate Test 3 scores as part of this release

## Rollback plan

If the Hub deploy must be reversed, redeploy the previously approved production Hub commit. Do not rewrite scores, handicaps, points, or payouts to roll back.

Database rollback is a separate approved change, not an automatic down migration:

- `20270105`: restore the previous `faircard_start_league_week_tx` only with approval. Snapshots already locked with a course side can keep that stored side.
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
