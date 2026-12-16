# Combined Deployment Approval Package  
## League Scheduling + Central Handicap Engine + Multi-Day Tournaments + Retroactive Corrections

**Branch:** `cursor/league-scheduling-substitutes-pdf-02a8`  
**Status:** Development verification package for review. **Not merged. Not production-migrated. No production backfill. Not deployed.**

Supporting docs: `docs/LEAGUE_SCHEDULING_SUBSTITUTES.md`, `docs/CENTRAL_HANDICAP_ENGINE.md`, `docs/examples/two-day-36-hole-tournament.md`

---

## 1. Final implementation summary

### Completed features
| Area | Status |
|---|---|
| Create Partners reset · weekly/full-season schedule · generate · PDF · DnD · subs · guests | **Completed** (prior) |
| Central FairCard Handicap engine + league Start/Finalize | **Completed** |
| League → `golf_rounds` (unique active `league_scorecard_id`) | **Completed** |
| Manual adjustment (reason + audit; locks untouched; auto-calc not permanently disabled) | **Completed** + policy tests |
| Handicaps Hub page / exports | **Completed** |
| Multi-day / multi-round tournament config (dates, times, tees, holes, optional ratings) | **Completed** |
| Tournament-wide frozen index on Start | **Completed** |
| Per-round playing handicaps from frozen index + round tee | **Completed** |
| `golf_rounds` only after full tournament finalize; one row per scorecard/round | **Completed** |
| Active-only unique index on `tournament_scorecard_id` (void + recreate) | **Completed** |
| Chronological retroactive substitute corrections (void/create/recalc + reason + audit + result versions) | **Completed** |
| Preview isolation guard (blocks production Supabase when `FAIRCARD_PREVIEW_ISOLATION` is on) | **Completed** |
| Isolated Manager Hub preview app (`manager-hub-preview/`) | **Completed** (sample data) |

### Verified (this package)
- Application unit tests: **178 pass / 0 fail**
- Local DB security gate (scheduling): **ok**
- Local DB handicap security gate: **ok** (RLS, grants, two clubhouses, void uidx, correction types)
- Local DB multi-round / void-recreate demonstration: **ok**
- Manual adjustment vs locks / auto-calc: **verified via unit contracts**
- Multi-tee 36-hole PH math: **verified via unit tests + example doc**

### Partially implemented / polish
- Interactive Handicaps golfer detail graph filters (table + adjust live; graph polish optional)
- Guest→registered correction when original golfer id is null is covered by assignment + reprocess path; prefer explicit original attribution when available

### Unresolved / not claimed
- **Production** migration, backfill, merge, deploy — **not done** (awaiting your approval)
- **Production** read-only inventory numbers — **not executed** against production (no RO prod session in this VM); SQL assessment script provided
- Season-long team points / standings — **out of scope** (unchanged)

---

## 2. Complete migration list (additive; none applied to production)

1. `supabase/migrations/20261216_league_scheduling_substitutes_guests.sql`
2. `supabase/migrations/20261216_central_handicap_engine.sql`
3. `supabase/migrations/20261216_tournament_round_tee_ratings.sql`
4. `supabase/migrations/20261216_golf_rounds_tournament_scorecard_void_uidx.sql`
5. `supabase/migrations/20261216_schedule_correction_types_hcp.sql`

Related prior (already in tree): tournament score processing, live scoring / `competition_result_versions`, partners, etc.

---

## 3. Application test results

```
npm test
# tests 178
# pass 178
# fail 0
```

Includes: scheduling, partners reset, central HCP methodology, league lifecycle contracts, multi-day round PH, manual-adjust policy, retroactive correction contracts, results honesty guards, C0–C8-related authz/security unit suites already in tree.

---

## 4. Database integration test results (local only — not production)

**Database:** `faircard_approve_ops_test` (local Postgres)  
**Command pattern:** `sudo -u postgres env DATABASE_URL='postgresql:///faircard_approve_ops_test?host=/var/run/postgresql' node scripts/…`

| Script | Result |
|---|---|
| `scripts/test-scheduling-gate.mjs` | ok — RLS/grants, guest cross-clubhouse, duplicate constraints |
| `scripts/test-handicap-security-gate.mjs` | ok — handicap table RLS/grants, two fictional clubhouses, void uidx, round tee columns, correction types, txn rollback |
| `scripts/test-multiround-and-retro-db.mjs` | ok — active-only uniqueness, concurrent duplicate blocked, void+recreate, multi-tee PH, lock policy |

Artifacts: `/opt/cursor/artifacts/db-multiround-retro-results.json`, gate logs under `/opt/cursor/artifacts/`.

---

## 5. Security verification

| Check | Result |
|---|---|
| RLS on guest/schedule/handicap snapshot tables | Pass (local) |
| `service_role` grants; `anon` / `faircard_admin` denied select | Pass (local) |
| Cross-clubhouse isolation (two fictional clubhouses) | Pass (local) |
| Unauthorized handicap adjust / finalize / correction / guest / exports | Enforced in Hub via manager session + capability checks (unit coverage retained); DB has no anon write path |
| Concurrent finalization duplicate rounds | Unique active indexes + idempotent processors |
| Concurrent HCP updates / retry finalize | Idempotent processors; void+recreate supported |
| C0–C8 protections | Unchanged |
| Owner Portal permissions | Unchanged |
| `ADMIN_DATA_MODE` | Unchanged |
| Preview vs production | `FAIRCARD_PREVIEW_ISOLATION` blocks production Supabase hosts; confirm unbind of prod Supabase secrets from published Hub if prompted |

---

## 6. Historical correction verification

Implemented in `src/lib/handicaps/retroactive-correction.ts` and wired from substitute assignment:

| Case | Behavior |
|---|---|
| Registered → registered | Transfer scorecard; void incorrect `golf_rounds`; reprocess; recalc both |
| Registered → guest | Guest history row; remove registered card; void incorrect rounds; recalc original |
| Guest → registered | Via replacement assignment + pending reprocess |
| Removal of incorrect HCP rounds | `voidGolfRound` |
| Creation of correct HCP rounds | `processEligibleLeagueHandicaps` |
| Chronological recalc | `recalculateGolferFairCardHandicap` source `retroactive_correction` |
| Personal round counts | `syncGolferRoundsPlayed` |
| Partnership ownership | Participant `partnership_id` preserved |
| Result versioning | Append `competition_result_versions` |
| Required reason | Enforced (≥3 chars) when confirming scored-week substitute |
| Audit history | `league_schedule_corrections` + handicap_history |
| Later competition snapshots | Never rewritten (`shouldRewriteCompetitionSnapshot` → false) |
| Duplicate round prevention | Active-only unique indexes |
| Failed correction rollback | Compensating undo stack on failure |

---

## 7. Multi-day tournament verification

| Requirement | Status |
|---|---|
| One or multiple days / rounds | Supported |
| Multiple rounds same day | Supported (per-round date/time) |
| Different dates / start times / tees / hole counts | Supported in form + store |
| Optional per-round course rating / slope / par | Supported |
| Frozen starting FairCard index whole tournament | `tournament_handicap_snapshots` on Start |
| Per-round PH from frozen index + tee | `tournament_round_handicap_snapshots` + scoring-store |
| No HCP update until tournament finalize | Processor requires `finalized_at` |
| Separate `golf_rounds` per eligible round | One insert per scorecard; unique active `tournament_scorecard_id` |
| Single-round tournaments preserved | Fallback to tournament-level lock when round snap missing |
| Working examples | `docs/examples/two-day-36-hole-tournament.md` + unit tests |

---

## 8. Preview access instructions

**App:** private Grok Build publish of `manager-hub-preview/` (slug suggested: `manager-hub-preview`).

1. Open the app pill in Grok Build and sign in with your Cursor account (private app).
2. Do **not** use production manager password / MFA — this preview is sample data.
3. Confirm removal of production `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the main Hub publish if the secure form is waiting — that prevents accidental production mutations from the published root Hub.
4. Walk tabs + Overview checklist for every item you listed (Partners through exports).

Mutations in the preview are fixture/local only. They are **not** production writes.

---

## 9. Production migration sequence (awaiting explicit approval)

1. Confirm backup / PITR on project `sbvhjfjrthnopnlagrkf`
2. Apply migrations **in order** listed in §2 (additive)
3. Smoke on non-prod / approved test clubhouse only
4. **Do not** run backfill until separate approval (§10)
5. Merge branch → `main` only after your explicit approval
6. Deploy Hub only after your explicit approval

---

## 10. Separate production backfill approval procedure

**Do not execute until you explicitly approve.**

1. Run `scripts/production-backfill-assessment-readonly.sql` with a **read-only** role / replica  
2. Review inventory counts (below template)  
3. Dry-run insert plan + proposed HCP deltas in staging  
4. Backup / PITR checkpoint  
5. Explicit written approval for backfill  
6. Insert missing `golf_rounds` only; chronological recompute; **do not** rewrite historical nets by default  
7. Rollback plan: stop job; void erroneous new rounds; restore from PITR if needed  

### Read-only assessment status (this run)

| Metric | Production value |
|---|---|
| Existing league scorecard count | **Not queried** (no production RO session in this environment) |
| Completed scorecard count | **Not queried** |
| Eligible / ineligible counts | **Not queried** — use assessment SQL |
| Missing course rating/slope | **Not queried** |
| Potential duplicate round records | **Not queried** |
| Affected golfers | **Not queried** |
| Proposed handicap / round history changes | Requires staging dry-run after inventory |
| Existing historical competition result preservation | Table `competition_result_versions` exists; inventory via assessment SQL |
| Dry-run results | **Not executed against production** |
| Backup / rollback plan | PITR + void new rounds; leave additive schema in place |

Local dry-run tooling and SQL are ready; production numbers require your RO access approval separately if credentials are not available to the agent.

---

## 11. Application rollback plan

1. Redeploy previous Hub build / revert merge commit  
2. Leave additive tables in place if any rows exist  
3. Feature flags / UI: Handicaps nav and Start/Finalize remain harmless if processors are idle  

---

## 12. Database rollback plan

1. Prefer **forward fix** — migrations are additive  
2. Do **not** drop guest/matchup/snapshot/correction/`golf_rounds` extension columns once historical  
3. If a bad backfill: void inserted rounds; restore golfers HCP from `handicap_history` / PITR  
4. Competition locks are independent — do not mass-rewrite snapshots  

---

## Manual adjustment policy (approved) — confirmation

- Authorized manual adjustments update the **current** FairCard Handicap  
- Reason + audit history required  
- Manual adjustments **must not** change active competition locks  
- Manual adjustments **do not** permanently disable future automatic calculations  
- Future eligible rounds continue to use existing FairCard Handicap methodology  

Verified by unit contracts in `src/lib/handicaps/manual-adjustment.test.ts` and engine comments.

---

**I will not migrate, backfill, merge, or deploy until you explicitly approve.**
