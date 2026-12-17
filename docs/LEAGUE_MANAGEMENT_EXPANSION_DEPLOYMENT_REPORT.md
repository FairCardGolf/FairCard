# League Management Expansion — Production Deployment Report

**Date:** 2026-12-17  
**Approved branch:** `cursor/league-management-expansion-02a8`  
**Approved commit:** `a664a1c02198a42dcdbf55d47591a6e5e20bd701`  
**Production baseline (pre-merge `main`):** `74a62f3b213ac2281e296c2df9538fe956cc83be` (contains Schedule↔Pairings feature commit `c5f871b`)  
**Final `main` SHA (feature merge):** `a664a1c02198a42dcdbf55d47591a6e5e20bd701`  
**Vercel Hub deployment:** success — https://vercel.com/fair-card/fair-card/93ucEkjRQ3o9Rd3wf8QtQ224Vh9F  
**Supabase project:** `sbvhjfjrthnopnlagrkf` (**ACTIVE_HEALTHY**)  
**Status:** Production migration + Hub deploy completed within approved scope.

---

## 1. Pre-deployment checks

| Check | Result |
|---|---|
| Production `main` unchanged since approved preflight | **Yes** — still `74a62f3` before merge |
| Approved commit unchanged | **Yes** — `a664a1c` (working tree SHA256 matched commit contents for all seven migrations) |
| Branch includes latest `main` | **Yes** — merge-base = `74a62f3`; 0 behind / 7 ahead |
| Production DB health | **ACTIVE_HEALTHY**; `pg_is_in_recovery() = false`; health advisors empty |
| Backup / PITR | Ops fingerprint table captured; project on paid Supabase plan with managed backups / PITR; recovery checkpoint timestamp below |
| Pre-migration fingerprints | Captured (see §5) |
| Isolated staging testing of all seven migrations | **Confirmed via approval/preflight artifacts** — staging E2E 23/23, security smoke 11/11, points/payouts 29/29, Keep/Shift slot-renumber retest PASS on `faircard_staging_preprod`. Staging project is no longer listed in live Supabase MCP project list at deploy time; evidence retained under `/opt/cursor/artifacts/league-expansion/` |

No unexpected production blockers found. Player ID fingerprint order-only note: preflight used `order by faircard_player_id` (`2d9d782a…`); `order by id` yields a different MD5 for the same 40 IDs. Pair fingerprint `51044a2f…` matches prior Schedule deploy baseline.

---

## 2. Exact migrations applied

Applied via Supabase MCP `apply_migration` to production `sbvhjfjrthnopnlagrkf` in dependency order, using exact file contents from `a664a1c`:

| File (approved branch) | Applied name / version recorded |
|---|---|
| `20261219_league_course_side_alternate.sql` | `league_course_side_alternate` / `20261217194636` |
| `20261220_league_divisions.sql` | `league_divisions` / `20261217194638` |
| `20261221_league_points_payouts.sql` | `league_points_payouts` / `20261217194640` |
| `20261222_league_clone_points_freeze_eligibility.sql` | `league_clone_points_freeze_eligibility` / `20261217194642` |
| `20261223_league_expansion_service_role_grants.sql` | `league_expansion_service_role_grants` / `20261217194644` |
| `20261224_fix_apply_week_division_scope_ambiguity.sql` | `fix_apply_week_division_scope_ambiguity` / `20261217194646` |
| `20261225_fix_apply_week_slot_renumber.sql` | `fix_apply_week_slot_renumber` / `20261217194647` |

SHA256 of applied files (from `a664a1c`):

| File | sha256 |
|---|---|
| 20261219 | `cd167acd7107c270a9885b99600b29bb8997643c4de8cba17fd410f17accb146` |
| 20261220 | `bec05276199c4d317b2df7c559ad904bcbaa3361924c221b38ff0926901a6988` |
| 20261221 | `0a0b1606e74860a0f7f8dcee3da62d323473c3c64924b38321b23312b7384469` |
| 20261222 | `a6bfc695b5b5180c78a1c27e7d847c7063abdea25da383e9fc59d73250695057` |
| 20261223 | `d0dd42b4b934f647dc861faf992f92ac840aa3d4808aa770c3beeb774a591202` |
| 20261224 | `ba1296c2af46b79b8a5106bb96bd3424dbdbf9b55721516f43cbd821263b37a0` |
| 20261225 | `de1e57df1f8691c331692cbe56fb1f14bfc074951af07a2352cd8c7efbca5ac9` |

### Post-migration DB / security verification

| Check | Result |
|---|---|
| Project health | **ACTIVE_HEALTHY** |
| Expansion schema present | `course_side_mode`, `alternate_start_side`, `divisions_enabled`, event `course_side` / `points_settings_snapshot`, tables `league_divisions`, `league_teams`, points/payout/flight tables |
| Legacy leagues compatible | All 3 leagues `course_side_mode=static`, `divisions_enabled=false` |
| RLS enabled on expansion tables | **Yes** (service_role Hub pattern; no anon policies — same as existing Hub tables) |
| Grants | `service_role` SELECT/INSERT/UPDATE/DELETE = true; `anon`/`authenticated` SELECT/INSERT = false on all seven expansion tables |
| Atomic RPCs | `SECURITY DEFINER`, `search_path=public`; EXECUTE `service_role` only; anon/auth EXECUTE false |
| Transaction / revision protection | Apply path calls `faircard_lock_league_event` (`pg_advisory_xact_lock`); `schedule_revision` still enforced; slot +100000 offset present in apply body |
| Existing golfer / Player IDs | Unchanged (fingerprints match) |
| Partnerships / scorecards / join codes / orphan six | Unchanged |
| Handicap history | Still 0 rows (no backfill executed) |
| Expansion data rows created by migrate | 0 divisions / 0 points settings / 0 match points / 0 payouts (additive only) |
| Currently deployed Hub before app deploy | Compatible — additive schema unused until Hub build that reads it |

---

## 3. Merge and deploy

1. Fast-forward merged `cursor/league-management-expansion-02a8` (`a664a1c`) into `main`.
2. Pushed `main` to GitHub (`74a62f3..a664a1c`).
3. Vercel Hub production deploy completed successfully.

**Production deployment URL:** https://vercel.com/fair-card/fair-card/93ucEkjRQ3o9Rd3wf8QtQ224Vh9F  
**Live app:** https://fair-card.vercel.app/ and https://www.faircardgolf.com/

Admin project `faircard-admin` was **not** deployed for this expansion.

---

## 4. Production smoke (non-destructive)

Artifact: `/opt/cursor/artifacts/league-expansion/prod-smoke-http.json`

| Surface | Result |
|---|---|
| Public website `www.faircardgolf.com/` | **200** — FairCard homepage |
| Public Hub host `fair-card.vercel.app/` | **200** |
| Manager login `/login` | **200** — login form present |
| Hub routes (`/dashboard`, leagues, players, handicaps, tournaments) | Auth gate → `/login?next=…` |
| Owner Portal `admin.faircardgolf.com` (via `faircard-admin.vercel.app`) | **200** — FairCard Golf Owner Admin |
| Production env / DNS / `ADMIN_DATA_MODE` | **Not modified** |
| FCG Test records | **Not modified** |
| Historical handicap backfill | **Not executed** |
| Player ID conversion | **Not executed** |
| Competition create / modify / finalize for testing | **Not executed** |

### Authenticated browser verification

**Not completed in this run** — no production manager interactive session credentials were used.

Outstanding manual authenticated checks:

- Manager login (live credentials)
- Manager Hub home + collapsible sidebar
- Existing league / tournament accessibility
- Players and Handicaps pages
- Alternating course sides controls
- League divisions panel
- Schedule editing + Auto Generate
- Points configuration + Season standings
- Payout configuration
- Clone League wizard
- Delete / Archive controls
- Light and Dark modes

Staging Hub screenshots and App-lib E2E for these surfaces remain under `/opt/cursor/artifacts/league-expansion/`.

---

## 5. Pre- / post-migration data verification

Ops checkpoint table: `public._ops_backup_20261219_league_expansion_pre_migrate_fingerprint`  
Pre-migrate captured_at: `2026-12-17 19:46:32.086888+00`

| Metric | Pre | Post | Match |
|---|---:|---:|---|
| Leagues | 3 | 3 | Yes |
| League events | 27 | 27 | Yes |
| Pairings | 12 | 12 | Yes |
| Scorecards | 121 | 121 | Yes |
| Golfers | 40 | 40 | Yes |
| Golfers with Player ID | 40 | 40 | Yes |
| Partnerships | 4 | 4 | Yes |
| Golf rounds | 476 | 476 | Yes |
| Join codes | L051921,L173966,L847001 | same | Yes |
| Original orphan six | 6 | 6 | Yes |
| `golfer_id_fingerprint` | `a68e0158…` | `a68e0158…` | Yes |
| `player_id_fingerprint` | `2d9d782a…` | `2d9d782a…` | Yes |
| `golfer_player_pairs_md5` | `51044a2f…` | `51044a2f…` | Yes |
| `partnership_id_fingerprint` | `faed0be6…` | `faed0be6…` | Yes |
| `scorecard_id_fingerprint` | `d78dda4c…` | `d78dda4c…` | Yes |

Original six orphan draft pairing IDs preserved:

1. `55a8d355-375c-4c4a-8938-9797e0510965`  
2. `92c019b9-7d1d-4555-9b15-98fc1868bf0c`  
3. `8f377d0b-a366-46d3-860d-3a8dbfb36b60`  
4. `71c22eab-4a0d-4ffa-a605-7b74f55a166f`  
5. `c5939e0e-3446-4a5b-a89f-d79ad3af471b`  
6. `07af1d6f-c622-4c27-944a-5a5273f60558`  

---

## 6. Security verification

- C0–C8 posture preserved (recovery/auth RPC surfaces present; anon DML on auth tables = 0; client EXECUTE on `faircard_apply%` = 0).
- Expansion table grants limited to `service_role`.
- Atomic schedule RPCs remain `SECURITY DEFINER` with fixed `search_path` and service_role-only EXECUTE.
- Advisor INFO “RLS enabled, no policy” matches existing Hub pattern (intentional deny-by-default for anon/authenticated; Hub uses service_role).
- No env var, DNS, Owner Portal permission, or `ADMIN_DATA_MODE` changes.

---

## 7. Backup / recovery checkpoint

- Fingerprint table: `_ops_backup_20261219_league_expansion_pre_migrate_fingerprint`
- PITR / managed backup window: use Supabase recovery to **before** `2026-12-17 19:46:36+00` (first expansion migration apply) if catastrophic restore is required
- Project status after migrate + deploy: **ACTIVE_HEALTHY**

---

## 8. Rollback instructions

**Application:** Redeploy previous Hub baseline `74a62f3` (feature tip `c5f871b` for Schedule↔Pairings). Expansion UI routes become unused by that build; additive DB objects remain inert for the old Hub.

**Database:** Do **not** blindly reverse additive migrations after new production competition rows exist (divisions, points settings, match points, payouts, clones). Prefer forward-fix. If no new expansion rows exist and a schema rollback is separately authorized, drop only new objects after confirming no live Hub build depends on them. For broader recovery, restore via Supabase PITR to the pre-migrate checkpoint above.

---

## 9. Known limitations

- Combined payouts still gate on parent-event finalize (shared week row), not per-division phase rows.
- Guest individual payouts unsupported even if toggle enabled.
- Production has additional orphan drafts beyond the original six — still no auto-reconcile.
- Authenticated production Hub walkthrough of expansion UI remains manual (see §4).
- Historical points/handicaps were not recalculated; no financial history rewritten.

---

## 10. Scope controls honored

Did **not**:

- Modify production FCG Test records  
- Execute historical handicap backfill  
- Convert existing Player IDs  
- Modify production environment variables  
- Modify DNS  
- Change `ADMIN_DATA_MODE`  
- Modify Owner Portal permissions  
- Weaken C0–C8 protections  
- Recalculate historical points or handicaps automatically  
- Modify historical financial records  
- Create / modify / finalize production competition records for testing  
