# League Scheduling, Tee Time Locks, Scoring & Payout — Final Predeployment Approval Package

**Status:** Staging verification **PASS** after multi-division regeneration fix and tee-lock conflict resolution UX.  
**Production deployment is NOT authorized.** Do not merge, deploy, or apply production migrations until you explicitly approve.

**Evidence classes (do not conflate):**

| Class | Meaning |
|-------|---------|
| **A. Hub application modules vs staging DB** | Same TypeScript paths the Manager Hub UI calls. Script: `scripts/hub-staging-predeploy-verification.ts` |
| **B. Actual Manager Hub browser** | Logged-in UI on staging-connected Next.js; screenshots under `/opt/cursor/artifacts/predeploy-verification/hub-*.png` |
| **C. Unit / engine tests** | Pure library tests (`npm test`) |
| **D. UI fixtures** | `/ui-fixtures/*` with `UI_FIXTURES=1` — layout only, **not** staging competition data |

This package does **not** claim production readiness: production backup / PITR status could not be confirmed from this environment (manual dashboard steps below).

---

## 1. Exact branch and commit SHA

| Item | Value |
|------|-------|
| Branch | `cursor/scheduling-scoring-payout-02a8` |
| Final verification package | See Branch HEAD after this document’s commit (`git rev-parse HEAD`) |
| Production `main` | `07e93891190c4f166246036081e9e222da43db12` |

---

## 2. Multi-division regeneration — root cause and correction

### Root cause

`faircard_apply_week_schedule_revision` correctly replaced only the scoped division’s matchups, but then called `faircard_sync_pairings_from_matchups` **without** division scope. Sync rebuilt **all** pairings for the league week and reused parked pairing rows by `group_number` order. When East already held pairings and West (or a second East regenerate) introduced new `pairing_id = null` matchups, sync could claim an East pairing still linked to another matchup, violating `league_event_matchups_pairing_uidx` (one matchup per pairing). That forced the earlier workaround of manually detaching pairings — **not** acceptable manager workflow.

A secondary undivided-regen failure: moving golfers between tee groups mid-sync collided on `league_pairing_players_event_player_uidx` before orphan cleanup.

### Correction (migration `20261231_division_scoped_pairing_sync_and_lock_skips.sql`)

- Pass `v_scope_division` into pairing sync.
- When scoped: only park / reuse / update / orphan-delete pairings for that division; never steal pairings claimed by out-of-scope matchups.
- Before attaching a golfer to a pairing, delete other in-scope `league_pairing_players` rows for the same golfer/guest on the event (prevents mid-loop unique collisions).
- Keep a **single** 5-arg sync signature (defaults) to avoid PostgREST/Postgres overload ambiguity when `p_fail_point` is null.
- Add `skipped_weeks integer[]` on `league_tee_time_locks` for one-week overrides without removing the recurring lock.

Preserved: protected/started/scored/finalized week gates, published confirm + republication, permanent golfer/partnership/team IDs, schedule revision checks, transaction-scoped advisory locks, atomic season apply (no sequential non-atomic client mutations).

### Verification

| Evidence | Result |
|----------|--------|
| Class A: East generate → West generate (no detach) | PASS |
| Class A: East regenerate ×3; West unchanged; no duplicate `pairing_id` | PASS |
| Class B: Manager Hub East regenerate twice + refresh; West unchanged | PASS (`hub-multidiv-east-regen.png`, `hub-multidiv-west-unchanged.png`) |
| Full Season grid filtered by selected division | Fixed so shared clock times no longer overwrite the other division’s cells |

---

## 3. Conflicting recurring tee time locks

Legitimate constraint: Team A locked first + Team B locked last cannot both be honored when they play each other that week.

### Behavior

- Engine emits structured `incompatible_locks` with week number, date, division name, both partnerships, and both position labels.
- Manager Hub modal offers: override A this week only, override B this week only, edit recurring lock, cancel generation.
- Override writes `skipped_weeks` on the lock — recurring preference unchanged for other weeks; opponents still rotate.

### Verification

| Evidence | Result |
|----------|--------|
| Class A: structured conflict + one-week skips → full season completes | PASS (46/46 matrix) |
| Class B: conflict modal + overrides → generation completes | PASS (`hub-tee-lock-conflict-dialog.png`, `hub-tee-lock-conflict-resolved.png`) |

---

## 4. Staging Hub-module matrix (Class A)

Artifact: `/opt/cursor/artifacts/predeploy-verification/predeploy-results.json`  
DB: `faircard_staging_preprod` only. Disposable `[PREDEPLOY]*` leagues. **No production FCG Test writes.**

**Latest run: 46 passed, 0 failed** (includes multi-div regen ×3 and tee-lock conflict override path).

Prior scoring/payout/PDF rules unchanged and still covered (prize attribution to original partnership, sub excluded from team prize, $400 weekly budget, duplicate finalize safe, authenticated PDF fund reconcile).

---

## 5. Actual Manager Hub browser (Class B)

| Screenshot | Content |
|------------|---------|
| `hub-multidiv-east-regen.png` | East after Hub season regenerate |
| `hub-multidiv-west-unchanged.png` | West unchanged after East regenerations |
| `hub-tee-lock-conflict-dialog.png` | In-app conflict modal (week, partnerships, positions) |
| `hub-tee-lock-conflict-resolved.png` | Season grid after one-week overrides |
| `hub-tee-locks-state.png` | Recurring locks panel |
| Prior: `hub-full-season-grid.png`, `hub-points.png`, `hub-payouts.png`, `hub-weekly-results-downloaded.pdf` | Earlier staging browser evidence |

---

## 6. Regression tests

| Suite | Result |
|-------|--------|
| `npm test` | **270 / 270** |
| `npx tsc --noEmit` | Clean |
| `npm run build` | Success |
| Staging security smoke | **11 / 11** |
| Hub predeploy verification | **46 / 46** |
| Browser multi-div regen | PASS |
| Browser tee-lock conflict resolution | PASS |

---

## 7. Migration sequence (execution order)

1. `20261226_fix_apply_week_participant_replace_order.sql`
2. `20261227_league_tee_time_locks.sql`
3. `20261228_payout_decimal_handicap_and_eos.sql` — one-time copy `playing_handicap` → `match_play_playing_handicap` only (not historical recalculation / Player ID change)
4. `20261229_matchup_slot_unique_per_division.sql`
5. `20261230_start_week_decimal_hcp_and_pairing_div_unique.sql`
6. **`20261231_division_scoped_pairing_sync_and_lock_skips.sql`** — division-scoped pairing sync + `skipped_weeks`

After apply: `NOTIFY pgrst, 'reload schema';` (included in 20261231).

**Compatibility:** Additive vs currently deployed production app until new code ships. Existing golfer IDs, team IDs, and historical scorecards unchanged. No automatic historical recalculation or handicap backfill. RLS: new/changed RPCs remain `SECURITY DEFINER` with `service_role` execute; table grants unchanged except additive `skipped_weeks` column.

**App rollback:** Redeploy previous production SHA; additive DB objects can remain.

**DB recovery / forward-fix:** Prefer leave additive objects. If a bad migration must be undone, restore via confirmed backup/PITR to a clone, validate, then cut over — or leave objects and ship a forward-fix migration after staging re-verification.

---

## 8. Production backup / PITR

**Not fully verified from this agent environment.**

| Item | Status |
|------|--------|
| Project `sbvhjfjrthnopnlagrkf` (FairCard Golf Project) | `ACTIVE_HEALTHY` (read-only MCP) |
| Managed backup timestamp / retention | **Unknown here** — Supabase MCP has no Backups API |
| PITR enabled / recovery window | **Unknown here** — do not assume Pro includes PITR on |

Manual steps for you (dashboard): see `/opt/cursor/artifacts/predeploy-verification/backup-pitr-assessment.md`

1. https://supabase.com/dashboard/project/sbvhjfjrthnopnlagrkf  
2. Confirm plan / PITR add-on.  
3. Database → Backups: last successful backup, retention, PITR window.  
4. Confirm restore ownership and a staging clone target.

Until backup/PITR is confirmed by you, **do not claim production readiness.**

---

## 9. Deployment procedure (only after your explicit approval)

1. You confirm backup / PITR.  
2. Deploy approved app SHA.  
3. Apply migrations **20261226 → 20261231** in order.  
4. Reload PostgREST schema (migration notifies; verify).  
5. Smoke: multi-div regenerate without detach; first+last conflict modal + one-week override; Start Week decimals; sub team prize attribution; authenticated PDF; unauth 401.

---

## 10. Remaining blockers / limitations

1. **Production backup/PITR not confirmed by you yet** — blocks production readiness claim.  
2. No production FCG Test changes; no historical handicap backfill; no Player ID / DNS / `ADMIN_DATA_MODE` / Owner Portal permission changes in this work.  
3. Full Season grid previously mixed divisions when tee clocks matched — fixed to filter by selected division; re-check visually after deploy.

---

## 11. FairCard money boundary

FairCard calculates and reports allocations only. The clubhouse holds and distributes money. Remaining fund = calculated unallocated, not a bank balance.

---

*Awaiting your explicit approval before any production merge, deploy, or migration.*
