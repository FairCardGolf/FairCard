# Schedule → Pairings Sync — Staging E2E & Production Readiness Package

**Branch:** `cursor/league-schedule-teesheet-02a8`  
**Date:** 2026-12-17  
**Status:** Architecture approved in principle. **Production migration / deploy / merge are NOT approved.**  
**Decision:** **STOP before production** — see Blockers.

---

## 1. Staging connectivity (resolved)

Manager Hub was connected to the isolated staging database `faircard_staging_preprod` using an authorized local development configuration:

- Local PostgREST + `/rest/v1` proxy (loopback only)
- Hub `SUPABASE_URL` pointed at the loopback proxy (not production)
- `FAIRCARD_PREVIEW_ISOLATION=1` enabled
- Staging seed manager used for Hub login (password rotated only in staging)
- **No production credentials used for write testing**
- **No credentials written to source, docs, or screenshots**

This is actual Manager Hub application code against staging data — not fixtures.

---

## 2. Application end-to-end results (staging)

Script: `scripts/hub-staging-e2e-schedule-pairings.ts`  
Artifact: `/opt/cursor/artifacts/schedule-teesheet/hub-staging-e2e-results.json`

**Result: 42 / 42 passed** on league `[E2E-STAGING] Schedule Sync f338909b`  
(`league_id=d19d4028-f8db-4b71-b3a0-8fb84468021f`)

| Area | Evidence |
|---|---|
| Create league | Pass |
| Enroll golfers | 9 enrolled |
| Select partnerships | 4 teams |
| Manual tee times add/remove (keep + shift) | Pass |
| Assign partnerships / individuals | Pass |
| Schedule → Pairings sync (names + counts) | Pass |
| Unsaved edits do not change Pairings | Pass |
| Cancel / reload leaves systems unchanged | Pass |
| Publish Pairings | Pass |
| Schedule change demotes published → draft | Pass |
| Scoring blocks divergent published Pairings | Pass |
| Start Week + handicap locks | Pass (registered sub + guest) |
| Enter / submit / approve scores | 7 cards |
| Finalize Week + golf_rounds / handicap_history | Pass |
| Registered + guest substitutes | Pass (nullable `player_id` for guest) |
| Guest does not change absent golfer handicap | Pass |
| Team attribution stays on original partnership | Pass |
| Original golfer returns on subsequent week | Pass |
| Started / finalized week protections | Pass (tee remove + sub restore) |
| Migration objects on staging | Pass |

---

## 3. Actual Hub UI screenshots (staging)

Saved under `/opt/cursor/artifacts/schedule-teesheet/`:

| File | Content |
|---|---|
| `e2e-league-detail.png` | League overview |
| `e2e-schedule-teesheet.png` | Week 1 tee sheet with registered + guest SUB |
| `e2e-pairings.png` | Schedule-managed Pairings (same groups/subs) |
| `e2e-pairings-tab.png` | Pairings week list |
| `e2e-scoring.png` | Scoring tab (Week 1 completed) |
| `e2e-live-scoring.png` | Live Scoring hub |
| `e2e-players-or-partners.png` | Players enrollment |

**UI sync observation:** Schedule and Pairings showed the same eight players including `B. Hoffman (SUB)` and `E2E Guest… (SUB)` at 5:00 PM / 5:08 PM. Pairings banner: “Groups are managed from Schedule.”

---

## 4. Substitute verification

| Check | Result |
|---|---|
| Schedule and Pairings show same substitute | Pass (app + UI) |
| Scoring shows actual playing golfer IDs | Pass (7 scored registered players) |
| Registered sub uses own locked handicap | Pass (frozen index matched sub) |
| Guest uses manually assigned handicap | Pass (18.5 locked) |
| Guest scoring does not affect absent golfer HCP | Pass |
| Guest pairing row uses nullable `player_id` | Pass |
| Guest history in `guest_golf_rounds` | Pass |
| Team results attributed to original partnership | Pass |
| Original golfer returns in later week | Pass (Week 2 generation) |

Note: Hub `saveLeagueHoleScores` still requires a registered `golfer_id`. Guest history is stored in `guest_golf_rounds` (nullable pairing `player_id` path). League scorecards retain `golfer_id NOT NULL` by design.

---

## 5. Migration verification (`20261217_schedule_pairings_sync.sql`)

| Check | Staging | Production (read-only) |
|---|---|---|
| Additive / backward-compatible | Yes (nullable `player_id` + XOR check + indexes + lock fn) | **Not applied** |
| Existing pairing IDs / scorecard FKs | Intact in staging E2E | Prod has 6 draft pairings, **0** pairing players; scorecards reference pairings via `pairing_id` where set |
| Nullable `player_id` + XOR guest/registered | Present + tested | `player_id` still `NOT NULL` on prod |
| Unique participant / pairing links | Indexes present | Columns exist (`matchup_participant_id`); unique index not on prod yet |
| Advisory lock function | Present | Not on prod |
| RLS / service_role posture | Unchanged pattern (service_role grants only) | Unchanged |
| Legacy Pairings-only weeks | Consistency helper treats no-schedule as OK | 2 pairings-only weeks; 3 scorecard weeks with neither system |

**Staging:** migration applied and exercised.  
**Production:** do **not** apply until blockers below are resolved.

---

## 6. Production read-only assessment

Authorized SELECTs only against FairCard production Supabase. **No writes. No FCG Test mutations. No Player ID conversion. No handicap backfill.**

### Classification (11 events)

| Class | Count | Notes |
|---|---|---|
| Schedule-only | 0 | No `league_event_matchups` rows in production |
| Pairings-only | 2 | FCG Seed Week 1 (completed, 30 scorecards); TEST 1 Week 1 (scheduled, 0 scorecards) |
| Both systems | 0 | — |
| Neither | 9 | Includes FCG Seed weeks 2–4 with scorecards (30/31/30) and empty TEST 1 weeks |
| Weeks with scorecards | 4 | All FCG Seed |
| Weeks with handicap locks | 0 | — |
| Conflicting Schedule↔Pairings assignments | 0 | No schedule rows to conflict |
| Duplicate `(event, player_id)` in pairing players | 0 | Table empty |
| Orphan draft pairings (0 players) | 6 | All current prod pairings |

### Migration constraint risk

- Dropping `player_id NOT NULL` is safe today (0 pairing_player rows).
- Unique indexes / XOR check are additive and should not fail on empty player table.
- Existing scorecards (121) and empty draft pairings remain intact under additive DDL.

### Reconciliation plan (do not execute without approval)

1. **Inventory** pairings with zero players; decide delete vs rebuild from historical scorecards (read-only mapping first).
2. **Scorecard-only weeks** (no pairings/matchups): leave as legacy; Live Scoring already falls back when no schedule exists.
3. **Do not** invent Schedule matchups for completed FCG Seed weeks unless product explicitly requests historical rebuild.
4. After deploy of sync code (still pending approval), new weeks use Schedule as source of truth; Pairings publish for scoring.
5. Keep audited correction workflows for any post-start edits.

---

## 7. Regression & build

| Check | Result |
|---|---|
| `npm test` | **208 / 208 pass** |
| `npm run build` | **Pass** (Next.js 16.5.0) |

---

## 8. Blockers (stop before production)

1. **Synchronization is not a single DB transaction.**  
   `syncPairingsFromWeekSchedule` issues sequential PostgREST writes. Mid-flight failure can leave draft Pairings partially updated while Schedule already committed.

2. **`faircard_lock_league_event` uses `pg_advisory_xact_lock`.**  
   Called as a standalone RPC, the lock is released when that RPC’s transaction ends — it does **not** cover subsequent sync statements. Concurrent Schedule saves are therefore **not** fully serialized by this lock today.

3. **Required before production approval:** implement Schedule→Pairings sync as one database transaction (preferred: single `security definer` function performing lock + writes), re-test concurrent saves and failed-sync rollback on staging, then re-issue this package.

Until those are fixed and re-verified, **do not merge, do not deploy Hub sync code to production, and do not apply `20261217_schedule_pairings_sync.sql` to production.**

---

## 9. Known limitations (non-blocking for staging; track for prod)

- Guest scores use `guest_golf_rounds`, not `league_scorecards` (by schema check constraint).
- Live Scoring UI defaults away from finalized weeks (Week 1 completed → Week 2 shown).
- Tee-time-only Pairings drift is not flagged by consistency helper (golfer/guest set comparison only) — assignment divergence is enforced.
- Clone / Delete / Archive League and collapsible sidebar intentionally not implemented.
- Historical Player ID conversion and handicap backfill intentionally not executed.
- C0–C8 protections preserved; no production FCG Test writes in this work.

---

## 10. Backup & deployment sequence (when later approved)

1. Confirm PITR / recoverable backup healthy on production Supabase.  
2. Apply `20261217_schedule_pairings_sync.sql` (additive).  
3. Merge branch → `main` only after explicit approval.  
4. Deploy Manager Hub.  
5. Smoke on a **new** non-production league first; do not rewrite historical FCG Seed weeks.  
6. Verify legacy Pairings-only / scorecard-only weeks still open in Scoring.

**Do not run this sequence now.**

---

## 11. Rollback plan

1. Redeploy previous Hub build (hides Schedule-managed Pairings UX / sync calls).  
2. Leave additive migration objects in place if any rows reference them.  
3. Do not drop nullable/`XOR`/indexes if guest or linked participant rows exist.  
4. Legacy Pairings-only path remains valid when no matchups exist.

---

## 12. Code change from this verification pass

- `src/lib/schedule/store.ts` — block substitute restore on finalized weeks; require audited confirmation to assign substitutes on finalized weeks.
- `scripts/hub-staging-e2e-schedule-pairings.ts` — staging Hub application E2E gate.
- `tsconfig.json` — exclude `scripts/` from Next typecheck (matches `.mjs` scripts pattern).
