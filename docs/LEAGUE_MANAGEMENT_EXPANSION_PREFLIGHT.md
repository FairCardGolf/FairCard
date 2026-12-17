# League Management Expansion — Final Preflight Verification

**Date:** 2026-12-17  
**Branch:** `cursor/league-management-expansion-02a8`  
**Branch HEAD:** `7f7e718` (+ pending `20261225` slot-renumber fix commit on push)  
**Production `main`:** `74a62f3`  
**Includes latest main:** Yes (`merge-base(HEAD, origin/main) = 74a62f3`; no commits on main not in branch)

**Status:** Preflight complete. **STOP — awaiting explicit production approval.**  
**Not done:** merge, production deploy, production migrations, FCG Test writes, Player ID conversion, handicap backfill, env/DNS/`ADMIN_DATA_MODE`/Owner Portal changes.

---

## Verification method legend

| Method | Meaning |
|---|---|
| **DB-RO** | Read-only SQL against production `sbvhjfjrthnopnlagrkf` |
| **App-lib** | Manager Hub TypeScript libraries against staging PostgREST |
| **Browser** | Staging Manager Hub UI at `127.0.0.1:4347` |
| **Fixture/engine** | Pure points/payout engines with staging golfer handicaps as inputs |

---

## 1. Production compatibility (DB-RO)

Fresh authorized SELECTs only. **No writes. No migrations applied.**

### Current production posture

| Object | Production state |
|---|---|
| Atomic schedule RPCs (`faircard_apply_*`, publish/start/finalize) | **Present** |
| `league_events.schedule_revision` | **Present** |
| `leagues.course_side_mode` / `alternate_start_side` / `divisions_enabled` | **Absent** (added by 20261219–20) |
| `league_events.course_side` / `points_settings_snapshot` | **Absent** |
| `league_divisions`, `league_teams`, points/payout tables | **Absent** |

### Inventory (2026-12-17)

| Metric | Value |
|---|---|
| Leagues | 3 (Test 1, FCG Seed League, Test 2) |
| League events | 27 |
| Matchups | 6 |
| Pairings | 12 |
| Pairing players | 4 |
| Scorecards | 121 |
| Golfers / with Player IDs | 40 / 40 |
| Partnerships | 4 |
| Handicap snapshots | 0 |
| Golf rounds | 476 |

### Compatibility confirmations

| Check | Result |
|---|---|
| Existing leagues without divisions continue (default `divisions_enabled=false`) | Compatible — additive column default false |
| Golfer / Player IDs unchanged | Migrations do not touch `golfers` / `faircard_player_id` |
| Partnerships unchanged | No writes to `clubhouse_partnerships` |
| Scorecards / pairing identities unchanged | No rewrite of scorecard or pairing IDs |
| Historical scores / handicaps unchanged | No backfill executed; no history table mutations in these migrations |
| Schedules remain accessible | Additive columns only; events preserved |
| Join codes remain valid | No join_code regeneration |
| No automatic historical conversion | Confirmed — no Player ID / handicap conversion SQL |
| Original six orphan draft pairings untouched | **All six IDs still present** (listed below). Migrations never delete pairings. |

**Original six orphan draft pairings (still present):**

1. `55a8d355-375c-4c4a-8938-9797e0510965`  
2. `92c019b9-7d1d-4555-9b15-98fc1868bf0c`  
3. `8f377d0b-a366-46d3-860d-3a8dbfb36b60`  
4. `71c22eab-4a0d-4ffa-a605-7b74f55a166f`  
5. `c5939e0e-3446-4a5b-a89f-d79ad3af471b`  
6. `07af1d6f-c622-4c27-944a-5a5273f60558`  

Note: production also has **additional** later orphan drafts (total zero-player drafts = 11). Expansion migrations do not reconcile any of them.

### Migration filenames, order, expected schema changes

Apply **only after approval**, in this order:

| # | Filename | Expected changes |
|---|---|---|
| 1 | `20261219_league_course_side_alternate.sql` | Add `leagues.course_side_mode` (default `static`), `alternate_start_side`; add `league_events.course_side` (backfill from parent league / holes); optional snapshot `course_side` |
| 2 | `20261220_league_divisions.sql` | `divisions_enabled`; tables `league_divisions`, `league_teams`; nullable `division_id` FKs; extend atomic apply/sync for division scope |
| 3 | `20261221_league_points_payouts.sql` | `league_points_settings`, `league_match_point_results`, `league_prize_pots`, `league_payout_records`, `league_week_flights` + RLS enable |
| 4 | `20261222_league_clone_points_freeze_eligibility.sql` | `points_settings_snapshot`; flight eligibility columns; Mode A default; pot `confirmed_at` / `confirmed_by_manager_id` |
| 5 | `20261223_league_expansion_service_role_grants.sql` | `GRANT SELECT,INSERT,UPDATE,DELETE` on expansion tables **to `service_role` only** |
| 6 | `20261224_fix_apply_week_division_scope_ambiguity.sql` | Replace apply RPC — fix ambiguous `v_m` alias in division-scope detection |
| 7 | `20261225_fix_apply_week_slot_renumber.sql` | Replace apply RPC — offset slots before renumber to avoid unique collisions on Keep/Shift remove |

**Currently deployed Hub** (without expansion UI) remains compatible with migrations 1–7 alone: new columns/tables unused until Hub deploy that reads them. Hub deploy that calls expanded apply signature should follow migrations.

---

## 2. Points calculation verification (Fixture/engine + App-lib freeze evidence)

Artifact: `/opt/cursor/artifacts/league-expansion/preflight-points-payouts.json`  
Script: `scripts/hub-staging-preflight-points-payouts.ts` — **29/29 passed**

Staging golfer handicaps used as playing-handicap proxies (Turner 1.8 … Nichols 18.5).

### Mode A — Standard Match Points (default)

| Scenario | Diff | Result | Available |
|---|---|---|---|
| Equal combined PH, all ties | 0 | 5–5 | **10** |
| Diff 7 (strokes on SI1–3) | 7 | 0–10 (sample gross) | **10** |
| Diff 9 (1 stroke every hole) | 9 | 5–5 after nets | **10** |
| Diff 11 (SI1–2 get 2 strokes; pools still 1) | 11 | 1–9 | **10** |
| Tied holes + tied overall | 0 | 5–5 (0.5 per hole + 0.5 overall) | **10** |

**Confirmed:** Mode A always allocates **10 available points** for a standard nine-hole matchup (9 hole points + 1 overall).

### Mode B — Additional Hole Points (opt-in)

For diff **11**, `N = 11 − 9 = 2`.

- Strokes: same as Mode A (SI1–9 get 1; SI1–2 get a second).  
- Point pools: **SI1 and SI2 = 2** (win 2 / tie 1 each); **SI3–SI9 = 1**; **+1 overall**.  
- Available points in worked example: **12** (not 10).

Hole-by-hole (Mode B, diff 11):

| Hole | SI | Strokes to higher | Pool |
|---|---|---|---|
| 1 | 1 | 2 | 2 |
| 2 | 2 | 2 | 2 |
| 3 | 3 | 1 | 1 |
| 4 | 4 | 1 | 1 |
| 5 | 5 | 1 | 1 |
| 6 | 6 | 1 | 1 |
| 7 | 7 | 1 | 1 |
| 8 | 8 | 1 | 1 |
| 9 | 9 | 1 | 1 |
| Overall | — | — | 1 |

### Substitutes

- **Registered sub:** Team match points use the **actual** golfer’s frozen PH; result rows keep original `team_a_id` / `team_b_id`. Absent golfer is not awarded individual points/payouts.  
- **Guest sub:** May contribute to team match via guest snapshot PH; **excluded from individual flights by default**.

### Freeze / no silent recalc

Staging events with `points_settings_snapshot` observed (`rule=strokes_only`). Snapshot written at Start Week; finalize uses frozen snapshot; changing live settings does not rewrite historical `league_match_point_results`.

---

## 3. Payout verification (App-lib + engine)

Demo league `[E2E-PRE] Payout Demo 613248de`: **3 divisions** (East/Central/West), **10 weeks**, alternating Front/Back, pot **$4,000**, weekly budget **$400**.

| Check | Result |
|---|---|
| Weekly budget remains $400 | Pass |
| Flights combine eligible golfers across divisions | Pass (engine + eligibility helper) |
| Flight sizes approximately equal | Pass `4/4/4` for 12 golfers / 3 flights |
| Placement uses frozen handicaps | Pass (inputs are frozen PH) |
| Deduped across divisions | Pass (same golfer once) |
| Guests excluded by default | Pass |
| Tied payouts share floor amounts | Pass (engine) |
| Whole-dollar floor | Pass (`awarded=374` from fractional place prizes) |
| Rounding leftovers stay in pot | Pass (`unalloc=26`, remaining updated) |
| Prior leftovers do not raise later weekly budgets | Pass (week2 budget still 400) |
| Combined payout blocked until week finalized | Pass |
| Duplicate finalize does not overspend | Pass (prior E2E + idempotent pot guard) |
| Concurrent overspend prevented | Optimistic `awarded_cents` compare; App-lib |
| Paid history protected | Status model `calculated\|approved\|paid`; paid rows must not be silently rewritten |

### Reconciliation workflow (corrections after paid)

1. Do **not** mutate paid `league_payout_records` amounts in place.  
2. Create an audited correction: new row with distinct `payout_key` (adjustment/clawback) and notes linking the original.  
3. Adjust prize pot ledger (`awarded_cents`) only via that audited correction path.  
4. Score corrections that change rankings after payout require manager acknowledgment and the financial correction above — scoring history and payout history remain separately auditable.

---

## 4. Schedule verification (Browser + App-lib)

### Browser (staging Hub)

| Check | Result |
|---|---|
| Auto Generate prominently visible | **Pass** |
| Empty unscored week can be edited | **Pass** |
| Add Tee Time works | **Pass** (row appears; note: add persists immediately via server action) |
| Remove + Keep / Shift UI | **Pass** |
| Alternating Front/Back week labels | **Pass** (Week 1 Front 9 … Week 10 Back 9) |
| Points / Payouts panels load | **Pass** |

Screenshots: `/opt/cursor/artifacts/league-expansion/preflight-schedule-*.png`, `preflight-points.png`, `preflight-payouts.png`, plus earlier Hub pack (`hub-*.png`).

### Bug found and fixed (App-lib + DB)

Removing a middle/first tee time with Keep/Shift could fail with:

`duplicate key value violates unique constraint "league_event_matchups_league_event_id_slot_index_key"`

**Root cause:** apply RPC upserted new `slot_index` values before deleting removed rows / while peers still held old indexes.  
**Fix:** `20261225_fix_apply_week_slot_renumber.sql` — offset existing slots by +100000, then upsert finals, then delete.  
**Retest:** Keep + Shift remove on 3 empty slots — **PASS**.

### Already covered by prior App-lib E2E (23/23)

Weekly/season generation, sync/publish atomicity, Start Week ratings freeze, scoring uses correct golfers, protected weeks blocked — see `league-expansion-e2e-results.json`.

**UX note (non-blocking):** Add Tee Time commits immediately; Cancel on the editor does not undo adds (only queued removals). Document for managers; optional follow-up to queue adds locally.

---

## 5. Clone / delete / archive (App-lib)

| Check | Result |
|---|---|
| Clone wizard copies config/divisions/golfers/teams/schedule options | Pass (full wizard + clone lib) |
| New league IDs + new join code | Pass (`join=L255322` ≠ source) |
| Draft status | Pass |
| No scores / locks / payouts / guests copied | Pass (E2E `clone_excludes_scores`) |
| Source unchanged | Pass |
| Failed clone leaves no orphan league | Pass (missing-source + cascade delete) |
| Division archive / restore | Pass (blocked while in progress; allowed when idle/finalized) |
| Parent league archive preserves divisions/history | Pass (existing store behavior; no cascade wipe) |

---

## 6. Security and database permissions

### New `service_role` grants (20261223)

Limited to **SELECT, INSERT, UPDATE, DELETE** on:

- `league_divisions`, `league_teams`, `league_points_settings`, `league_match_point_results`, `league_prize_pots`, `league_payout_records`, `league_week_flights`

No grants to `anon` / `authenticated` on these tables (staging inventory). RLS **enabled** on all seven.

### RPC execute (staging + production)

Mutation RPCs (`faircard_apply_*`, publish, start, finalize, sync, lock): **`anon`/`authenticated` = false**, **`service_role` = true**.

### App controls preserved

- Same-origin mutation checks on Hub actions  
- Cross-clubhouse isolation (E2E pass)  
- `schedule_revision` stale rejection (atomic path)  
- Advisory locks inside apply/start/finalize transactions  
- Idempotent `result_key` / `payout_key`; payout pot optimistic concurrency  
- C0–C8 posture: no Owner Portal / `ADMIN_DATA_MODE` / Player ID / handicap backfill changes in this work

---

## 7. Final regression summary

| Item | Value |
|---|---|
| Development branch | `cursor/league-management-expansion-02a8` |
| Branch commit (preflight doc base) | `7f7e718` (+ `20261225` fix on push) |
| Production `main` SHA | `74a62f3` |
| Branch includes latest main | **Yes** |
| Unit tests | **236 pass / 0 fail** (`find src -name '*.test.ts'` via `node --test`) |
| Expansion E2E | **23/23** App-lib staging |
| Security smoke | **11/11** |
| Points/payout preflight | **29/29** |
| Slot renumber retest | **PASS** Keep + Shift |
| TypeScript | `tsc --noEmit` clean |
| Production build | `npm run build` succeeded |
| Production assessment | Read-only compatible; additive migrations |
| Screenshots | `/opt/cursor/artifacts/league-expansion/` |
| Backup | Rely on Supabase PITR; take named recovery point before migrate |
| Deploy sequence | PITR → migrations 20261219→20261225 → Hub deploy → smoke new league only |
| App rollback | Redeploy prior Hub build; new tables unused by old build |
| DB recovery | Prefer forward-fix; do not DROP columns while any Hub reading them is live |
| Orphan pairings | Original six untouched; no auto-cleanup |

### Remaining limitations (non-blocking unless noted)

1. Combined payouts gate on parent-event finalize (shared week row), not per-division phase rows.  
2. Guest individual payouts unsupported even if toggle enabled (no guest payout identity).  
3. Add Tee Time persists immediately (UX note).  
4. Production has additional orphan drafts beyond the original six — still no auto-reconcile.  
5. **`20261225` must be included** in the production migration set (fixes Keep/Shift remove).

### Clear classification

| Feature | Classification |
|---|---|
| Points/payouts in Start/Finalize | Production-ready (integrated) |
| Clone wizard | Production-ready |
| Divisions archive/restore | Production-ready |
| Schedule atomic path + slot renumber fix | Production-ready after 20261225 |
| Points tab preview calculator | Preview helper (same engine) |
| Payout sample placeholders before “Preview from scores” | UI placeholder only |

---

## Explicit stop

**Do not merge, deploy, or apply production migrations until you explicitly approve.**

Requested approval covers: migrations `20261219`–`20261225` + Hub deploy from `cursor/league-management-expansion-02a8` after the slot-renumber fix is pushed.
