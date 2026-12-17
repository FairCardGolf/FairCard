# Schedule → Pairings Atomic Transaction — Approval Package

**Branch:** `cursor/league-schedule-teesheet-02a8`  
**Date:** 2026-12-17  
**Status:** Production migration, merge, and deploy completed 2026-12-17.  
**Report:** `docs/LEAGUE_SCHEDULE_PAIRINGS_DEPLOYMENT_REPORT.md`  
**Production commit:** `c5f871bbb68b43b56fb742dfb4566f7cbcb6a02e`

---

## 1. Architecture (updated)

Schedule remains authoritative for weekly tee sheets (`league_event_matchups` + `league_event_matchup_participants`). Pairings remain the published scoring surface (`league_pairings` + `league_pairing_players`), linked by preserved `pairing_id` and `matchup_participant_id`.

**All durable Schedule↔Pairings mutations for a week now run inside one PostgreSQL transaction** via SECURITY DEFINER RPCs:

| RPC | Purpose |
|---|---|
| `faircard_apply_week_schedule_revision` | Auth → advisory lock → revision check → protect check → upsert/delete matchups & participants → sync pairings (incl. subs) → demote published→draft when confirmed → consistency validation → bump `schedule_revision` |
| `faircard_apply_season_schedule_revisions` | Deterministic multi-week lock order (UUID ascending), then nested week applies in one txn |
| `faircard_publish_league_pairings` | Lock + revision + optional re-sync + publish/draft stamp + revision bump |
| `faircard_start_league_week_tx` | Lock + revision + consistency vs published Pairings + handicap snapshots + start stamp |
| `faircard_finalize_league_week_tx` | Lock + revision + finalize stamp (Hub still runs handicap processing before calling) |

Hub TypeScript still validates manager session/UI rules, then calls these RPCs through the service role. It does **not** claim sequential PostgREST writes are transactional.

Migration file: `supabase/migrations/20261218_schedule_pairings_atomic.sql`  
(Depends on prior additive sync objects in `20261217_schedule_pairings_sync.sql`.)

---

## 2. Exact transaction boundaries

### Single-week Schedule save / assign / tee add-remove / substitute / sync
One PostgREST RPC call = one DB transaction:

1. `faircard_assert_manager_league(manager, league)`
2. `pg_advisory_xact_lock` on event id (**held until commit/rollback**)
3. `SELECT … FOR UPDATE` on `league_events.schedule_revision`
4. Reject on revision mismatch (`schedule_revision_conflict`)
5. Reject protected weeks unless audited `allow_protected`
6. Validate duplicate golfers/guests in payload
7. Upsert matchups + participants; delete removed rows
8. `faircard_sync_pairings_from_matchups` (same txn): preserve pairing IDs, sync players/subs, demote published→draft when confirmed, final key consistency
9. Increment `schedule_revision`
10. Commit (or roll back on any exception / fail point)

### Full-season generation
One RPC: acquire locks for all target event IDs in sorted UUID order, then apply each week payload inside the same outer transaction.

### Publish / Start Week / Finalize stamp
Each is its own RPC transaction with the same lock + revision pattern. First-score auto-start reuses `faircard_start_league_week_tx`.

---

## 3. Protected mutation paths (all participate)

| Path | Wiring |
|---|---|
| Manual schedule save (tee times / reorder) | `saveWeekMatchupTeeTimes` → apply week RPC |
| Add / remove tee times (keep & shift) | `week-editor` → apply week RPC |
| Partnership / individual assignment | `week-editor` → apply week RPC |
| Matchup swap (in-memory then save) | Panel edit + save → apply week RPC |
| Weekly schedule generation | `generateAndSaveWeekSchedule` → apply week RPC |
| Full-season generation | `generateAndSaveSeasonSchedule` → season RPC |
| Registered / guest substitute assign & restore | `assignSubstitute` / `removeSubstitute` → apply week RPC (`allow_protected` only with audited historical confirm) |
| Pairings publication / draft | `setPairingsPublishState` → publish RPC |
| Start Week | `startLeagueWeek` → start RPC |
| Automatic first-score locking | `ensureLeagueWeekStarted` → start RPC |
| Finalize Week stamp | `finalizeLeagueWeek` → finalize RPC after handicap processing |
| Explicit re-sync helper | `syncPairingsFromWeekSchedule` → apply week RPC |

Legacy Pairings-only editors remain gated by `assertNotScheduleManaged` when no Schedule participants exist.

---

## 4. Advisory lock scope verification

- Lock is acquired **inside** the mutating RPC, not as a standalone pre-call.
- Lock type: `pg_advisory_xact_lock` → released only when that RPC transaction commits or rolls back.
- Season path locks all weeks first in deterministic UUID order to avoid deadlocks.
- Concurrent same-revision saves: **one winner, one `schedule_revision_conflict`** (staging tested).

Standalone `faircard_lock_league_event` remains for nested use; it is no longer relied on as a separate Hub pre-step for sync safety.

---

## 5. Stale revision / concurrent editing protection

- Column: `league_events.schedule_revision` (integer, default 1).
- Every apply/publish/start/finalize requires `p_expected_revision`.
- Conflict message to managers: reload the week, then re-apply changes.
- Schedule panel shows a **Reload week** action on conflict; unsaved local edits are not silently discarded (dirty guard + explicit reload).
- Evidence: failure/concurrent script `scripts/test-atomic-schedule-rollback.mjs` — stale revision rejected; two concurrent applies → wins=1 losses=1.

---

## 6. Proposed migration files

1. `supabase/migrations/20261217_schedule_pairings_sync.sql` — nullable `player_id`, XOR guest/registered, link indexes, legacy lock helper (staging applied; **prod not applied**).
2. `supabase/migrations/20261218_schedule_pairings_atomic.sql` — `schedule_revision`, auth/protect helpers, atomic apply/sync/season/publish/start/finalize RPCs, `service_role` EXECUTE only, fixed `search_path=public` (staging applied; **prod not applied**).

Additive / backward compatible with currently deployed Hub: new column defaults; new RPCs unused until Hub deploy.

---

## 7. Failure injection results (staging)

Script: `scripts/test-atomic-schedule-rollback.mjs`  
Artifact: `/opt/cursor/artifacts/schedule-teesheet/atomic-failure-concurrent-results.json`

| Fail point | Result | State after rollback |
|---|---|---|
| A `after_schedule` | Rolled back | Unchanged |
| B `after_pairings` | Rolled back | Unchanged |
| C `after_participants` | Rolled back | Unchanged |
| D `after_publish_status` / `before_commit` | Rolled back | Unchanged (published status restored) |
| E `after_substitute` | Rolled back | Unchanged |
| `before_schedule` | Rolled back | Unchanged |

For every injected failure: matchups, pairings, players, published counts, scorecards, and revision stayed identical to the pre-call snapshot. **No partial writes survived.**

---

## 8. Concurrent request results (staging, independent DB sessions)

| Scenario | Result |
|---|---|
| Two managers same revision | 1 win / 1 conflict |
| Schedule vs publish | Serialized; loser hit revision conflict |
| Schedule vs Start Week | Schedule won; start rejected on revision |
| Cross-clubhouse manager | Auth rejected (`faircard_auth`) |
| Duplicate / partial players | Not observed (`players=1`, single tee time) |

---

## 9. Staging application workflow (42 tests)

Script: `scripts/hub-staging-e2e-schedule-pairings.ts`  
**Result: 42 / 42 passed** (rerun after atomic wiring; league `95c057eb-…`).

Covered: manual weekly scheduling, add/remove tee times (keep+shift), auto week generation, Schedule→Pairings sync, publish, registered+guest substitutes, Start Week, scoring, Finalize Week, handicap processing artifacts, started/finalized protections, Week 2 original golfer return, migration objects, cancel/reload unchanged.

---

## 10. Regression & build

| Check | Result |
|---|---|
| `npm test` | **210 / 210 pass** (includes `atomic-week.test.ts`) |
| `npm run build` | **Pass** (Next.js 16.5.0) |
| Failure/concurrent script | **22 / 22 pass** |

---

## 11. Database security verification (staging)

All new RPCs:

- `SECURITY DEFINER`
- `SET search_path = public`
- Fully qualified `public.*` object references in migration bodies
- `REVOKE ALL … FROM PUBLIC`
- `GRANT EXECUTE … TO service_role` only
- `anon` / `authenticated` EXECUTE = **false** (verified)
- Manager/clubhouse ownership checked via `faircard_assert_manager_league` (client-supplied manager id still verified against clubhouse membership + league clubhouse)

Existing RLS / Hub service-role pattern preserved. C0–C8 posture unchanged.

---

## 12. Historical data preservation

- Pairing IDs reused when linked / parked; scorecard FKs not rewritten.
- Started / scored / finalized weeks blocked without audited correction paths.
- Substitute history + guest scoring paths preserved.
- Original partnership attribution retained on participant/player rows.
- **Six production orphan draft pairings left untouched.**
- No Player ID conversion, no handicap backfill, no FCG Test production writes.

---

## 13. Fresh read-only production assessment

Authorized SELECTs only against FairCard Golf production (`sbvhjfjrthnopnlagrkf`). **No writes. No migrations applied.**

| Metric | Value |
|---|---|
| League events | 11 |
| Schedule matchups | 0 |
| Pairings | 6 |
| Pairing players | 0 |
| Scorecards | 121 |
| Handicap locks | 0 |
| Schedule-only weeks | 0 |
| Pairings-only weeks | 2 |
| Both systems | 0 |
| Neither | 9 |
| Weeks with scorecards | 4 |
| Orphan zero-player pairings | 6 (unchanged; do not auto-reconcile) |
| `schedule_revision` column | **Absent** |
| Atomic apply / lock RPCs | **Absent** |
| `player_id NOT NULL` | Still true |

**Compatibility window:** Applying `20261218` alone is additive (defaults + unused RPCs) and should not break the currently deployed Hub. Hub deploy that *calls* the RPCs requires the migration first. Coordinated sequence below.

---

## 14. Deployment sequence (only after explicit approval)

1. Confirm production PITR / backup healthy; take a named recovery point.
2. Apply `20261217_schedule_pairings_sync.sql` (additive guest/`player_id` objects) if not already applied.
3. Apply `20261218_schedule_pairings_atomic.sql`.
4. Deploy Manager Hub build from this branch.
5. Smoke on a **new** non-production / staging-equivalent league week (create → assign → sync → publish → start → score → finalize).
6. Do **not** rewrite historical FCG Seed weeks or orphan drafts unless separately approved.

**Do not run this sequence now.**

---

## 15. Backup, rollback, and recovery

### Backup
- Rely on Supabase PITR before migration.
- Optionally `pg_dump` schema + critical tables (`league_events`, pairings, scorecards, snapshots, golf_rounds, handicap_history).

### Application rollback
- Redeploy previous Hub build. New RPCs become unused; old code paths that do not call them continue.
- After Hub has written new-format guest/`matchup_participant_id` rows, **do not reverse** nullable/`XOR`/index DDL.

### Database rollback caution
- Reversing `schedule_revision` or dropping RPCs is only safe if no production traffic depended on them.
- Do **not** assume reversing the migration is safe after new guest pairing rows or revision-dependent clients exist.
- Prefer forward fix + Hub rollback over destructive DOWN migrations.

---

## 16. Remaining limitations / non-blockers

- Guest scores remain in `guest_golf_rounds` (schema), not `league_scorecards`.
- Legacy Pairings-only weeks still valid when no Schedule participants exist.
- Six orphan production draft pairings remain until separately approved cleanup.
- Clone / Delete / Archive League and collapsible sidebar intentionally not in this update.
- Handicap processing during Finalize still runs in Hub before the finalize stamp RPC (stamp itself is locked + revisioned).
- Production deploy still requires your explicit approval.

---

## 17. Prior blockers — status

| Prior blocker | Status |
|---|---|
| Sequential PostgREST sync not transactional | **Fixed** — single RPC transaction |
| Advisory lock released before sync | **Fixed** — lock held inside mutating RPC until commit/rollback |

**Still blocked for production:** merge, deploy, migration apply, env/DNS/`ADMIN_DATA_MODE` changes — awaiting your approval.
