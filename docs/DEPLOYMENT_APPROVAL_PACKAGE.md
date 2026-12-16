# Combined Deployment Approval Package  
## League Scheduling + Central Handicap Engine + Multi-Day Tournaments + Retroactive Corrections

**Branch:** `cursor/league-scheduling-substitutes-pdf-02a8`  
**Status:** Final pre-production verification complete on isolated staging. **Not merged. Not production-migrated. No production backfill. Not deployed.** Awaiting your explicit final approval.

Supporting docs: `docs/LEAGUE_SCHEDULING_SUBSTITUTES.md`, `docs/CENTRAL_HANDICAP_ENGINE.md`, `docs/examples/two-day-36-hole-tournament.md`

---

## 1. Final implementation summary

### Completed features
| Area | Status |
|---|---|
| Create Partners reset · weekly/full-season schedule · generate · PDF · DnD · subs · guests | **Completed** |
| Central FairCard Handicap engine + league Start/Finalize | **Completed** |
| League → `golf_rounds` (unique active `league_scorecard_id`) | **Completed** |
| Finalize eligibility includes production `submitted` status | **Completed** (aligned with prod inventory) |
| Manual adjustment (reason + audit; locks untouched; auto-calc not permanently disabled) | **Completed** + policy tests |
| Handicaps Hub page / exports | **Completed** |
| Multi-day / multi-round tournament config (dates, times, tees, holes, optional ratings) | **Completed** |
| Tournament-wide frozen index on Start | **Completed** |
| Per-round playing handicaps from frozen index + round tee | **Completed** |
| `golf_rounds` only after full tournament finalize; one row per scorecard/round | **Completed** |
| Active-only unique index on `tournament_scorecard_id` (void + recreate) | **Completed** |
| Chronological retroactive substitute corrections | **Completed** |
| Preview isolation guard + isolated Manager Hub preview | **Completed** (private sample app) |

### Verified (this package — isolated staging + unit)
| Check | Result |
|---|---|
| Application unit tests | **178 pass / 0 fail** |
| Scheduling + guest RLS / cross-clubhouse gate | **ok** |
| Partners gate (cross-clubhouse, history immutable) | **ok** |
| Handicap security gate (RLS, grants, void uidx, correction types) | **ok** |
| Multi-round / void-recreate / multi-tee PH DB demo | **ok** |
| Weekly + full-season schedule PDF generation | **ok** (`/opt/cursor/artifacts/schedule-pdfs/`) |
| Staging historical backfill dry-run (109 cards / 32 golfers) | **ok** (transaction rolled back) |
| Branch vs `origin/main` | **0 commits on main missing from branch** |

### Unresolved / not claimed
- **Production** migration, backfill, merge, deploy — **not done** (awaiting your final approval)
- Season-long team points / standings — **out of scope** (unchanged)

---

## 2. Compatibility with current `main`

- `git log HEAD..origin/main` → **empty** (branch contains all current production commits).
- Diff is additive Manager Hub / scheduling / handicap / preview work only.
- Does **not** rewrite marketing site, Owner Portal, pricing, or prior C0–C8 security hardening beyond Hub-side preview isolation hooks.
- Additive schema only; no destructive drops of production tables.

---

## 3. Complete migration sequence (additive; none applied to production)

Apply **in this order** after backup / PITR confirmation on project `sbvhjfjrthnopnlagrkf`:

1. `supabase/migrations/20261216_clubhouse_partnerships.sql` *(if not already on prod)*  
2. `supabase/migrations/20261216_league_scheduling_substitutes_guests.sql`  
3. `supabase/migrations/20261216_central_handicap_engine.sql`  
4. `supabase/migrations/20261216_tournament_round_tee_ratings.sql`  
5. `supabase/migrations/20261216_golf_rounds_tournament_scorecard_void_uidx.sql`  
6. `supabase/migrations/20261216_schedule_correction_types_hcp.sql`  

Related ops/fix migrations already in tree (apply only if not present):  
`20261216_fix_approve_membership_handicap_clubhouse_id.sql`, `20261216_lock_ops_backup_tables.sql`.

**Do not** run the historical backfill in the same step as migrations without a separate written approval.

---

## 4. Isolated staging environment

| Item | Value |
|---|---|
| Database | Local Postgres `faircard_staging_preprod` only |
| Schema | Cloned from Hub test schema + all pending `20261216_*` migrations applied |
| Seed | Protected FCG Test seed (`FCG_TEST_SEED_V1` emails / `[TEST-SEED]` markers) |
| Production touch | **None** (no Supabase writes, no Vercel env changes, no deploy) |

Seed inventory (matches prior production read-only assessment shape):

| Metric | Staging seed |
|---|---|
| League scorecards | **121** |
| Submitted / eligible | **109** |
| In progress | **12** |
| Affected golfers missing `league_scorecard_id` link | **32** |
| Historical `golf_rounds` | **476** |

---

## 5. Feature verification matrix

| Requirement | Evidence |
|---|---|
| League scheduling + partnerships | Unit suites + `test-partners-gate.mjs` + `test-scheduling-gate.mjs` |
| Registered + guest substitutes | Scheduling store/UI + guest store + cross-clubhouse guest gate |
| Weekly + full-season PDFs | `generate-sample-schedule-pdfs.mjs` → artifacts |
| League handicap lock + finalize | `league-lifecycle` + processing (`submitted` included) |
| Multi-day / multi-round tournaments | Unit + `test-multiround-and-retro-db.mjs` |
| Automatic handicap calculations | Engine unit tests + staging dry-run recompute |
| Historical score corrections | `retroactive-correction` tests + DB void/recreate |
| Handicaps management page | Hub page + export route + hub-store |
| Manual handicap adjustments | `manual-adjustment.test.ts` (locks untouched; auto-calc not frozen) |
| Cross-clubhouse security | Scheduling, partners, and handicap gates (two fictional clubhouses) |

---

## 6. Staging dry-run — historical handicap backfill

**Script:** `scripts/staging-historical-backfill-dryrun.mjs`  
**Mode:** plan + apply inside a transaction, then **ROLLBACK** (no lasting staging mutation unless `STAGING_DRY_RUN_COMMIT=1`).  
**Artifact:** `/opt/cursor/artifacts/staging-historical-backfill-dryrun.json`

### Results (protected seed mirroring 109 / 32)

| Metric | Value |
|---|---|
| Eligible cards processed | **109** |
| Golfers touched | **32** |
| Golfers with HCP change | **31** |
| Golfers unchanged | **1** |
| Max \|ΔHCP\| | **2.9** |
| Avg \|ΔHCP\| (changed only) | **1.09** |
| Transaction | **rolled_back** |

Largest proposed deltas (fictional TEST golfers only):

| Golfer | Previous | Next | Δ |
|---|---:|---:|---:|
| Thomas Griffin (TEST) | 6.5 | 9.4 | +2.9 |
| Edward Pratt (TEST) | 23.1 | 20.4 | −2.7 |
| Mark Patterson (TEST) | 12.0 | 14.1 | +2.1 |
| Christopher Sullivan (TEST) | 8.3 | 10.3 | +2.0 |
| Brian Hoffman (TEST) | 19.4 | 17.7 | −1.7 |

Proposed production effect (after migrations + separate backfill approval): up to **109** new active `golf_rounds` linked by `league_scorecard_id`, then chronological FairCard recompute for up to **32** golfers. **Does not** rewrite historical nets / competition locks by default.

### Production read-only assessment (earlier, SELECT-only)

| Metric | Production value |
|---|---|
| League scorecards | 121 |
| Submitted / eligible | 109 |
| Affected golfers | 32 |
| Existing league-linked `golf_rounds` | 0 |
| Central handicap / scheduling tables present? | No |

---

## 7. Application + DB test results

```
npm test
# tests 178
# pass 178
# fail 0
```

| Script | Result |
|---|---|
| `scripts/test-scheduling-gate.mjs` | ok |
| `scripts/test-partners-gate.mjs` | ok |
| `scripts/test-handicap-security-gate.mjs` | ok |
| `scripts/test-multiround-and-retro-db.mjs` | ok |
| `scripts/staging-historical-backfill-dryrun.mjs` | ok (rolled back) |
| `scripts/generate-sample-schedule-pdfs.mjs` | ok |

---

## 8. Security verification

| Check | Result |
|---|---|
| RLS on guest/schedule/handicap snapshot tables | Pass (staging) |
| `service_role` grants; `anon` / `faircard_admin` denied select | Pass (staging) |
| Cross-clubhouse isolation | Pass (staging) |
| Concurrent finalize duplicate rounds | Active-only unique indexes |
| C0–C8 / Owner Portal / `ADMIN_DATA_MODE` | Unchanged |
| Preview vs production | Preview app isolated; no production secret changes in this verification |

---

## 9. Production procedure (awaiting explicit approval)

1. Confirm backup / PITR on `sbvhjfjrthnopnlagrkf`  
2. Apply migrations in §3 order  
3. Smoke on approved test clubhouse only  
4. **Separate** written approval for historical backfill  
5. Merge branch → `main` only after your explicit approval  
6. Deploy Hub only after your explicit approval  

Backfill steps (only after step 4): insert missing `golf_rounds` for eligible submitted cards → chronological recompute → do not rewrite historical nets → monitor HCP deltas.

---

## 10. Rollback procedures

### Application
1. Redeploy previous Hub build / revert merge commit  
2. Leave additive tables in place if any rows exist  
3. Handicaps nav / Start/Finalize remain idle-safe if processors are not invoked  

### Database
1. Prefer **forward fix** — migrations are additive  
2. Do **not** drop guest/matchup/snapshot/correction/`golf_rounds` extension columns once historical  
3. Bad backfill: void newly inserted rounds (`voided_at`); restore golfer HCP from `handicap_history` / PITR  
4. Competition locks are independent — do not mass-rewrite snapshots  

---

## Manual adjustment policy (confirmed)

- Authorized manual adjustments update the **current** FairCard Handicap  
- Reason + audit history required  
- Manual adjustments **must not** change active competition locks  
- Manual adjustments **do not** permanently disable future automatic calculations  

---

**I will not migrate, backfill, merge, or deploy until you explicitly approve.**
