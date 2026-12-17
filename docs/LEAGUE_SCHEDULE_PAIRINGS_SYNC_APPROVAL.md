# Schedule → Pairings → Scoring Integration — Approval Package

**Branch:** `cursor/league-schedule-teesheet-02a8`  
**Status:** Implemented on development branch. **Do not merge or deploy until separately approved.**  
**Includes:** Tee-sheet redesign + Option A targeted sync.  
**Staging E2E (2026-12-17):** See `docs/LEAGUE_SCHEDULE_PAIRINGS_STAGING_E2E_APPROVAL.md` (initial 42/42) and `docs/LEAGUE_SCHEDULE_PAIRINGS_ATOMIC_APPROVAL.md` (atomic txn + lock fix, failure injection, concurrent tests, fresh prod read-only). **Production merge/deploy/migration still NOT approved.**

## 1. Implementation summary

Schedule is now the authoritative source for weekly golfer assignments. Successful Schedule saves/generates/assigns synchronize draft `league_pairings` / `league_pairing_players` for that week.

- Managers no longer enter the same assignments on Pairings.
- Pairings page shows schedule-derived groups, keeps Publish, blocks conflicting edits, and links to Edit Schedule.
- Changing a published week’s Schedule requires confirmation, updates groups, and returns them to **draft** for review/republication.
- Start Week and Live Scoring refuse to proceed when Schedule participants and published Pairings diverge.
- Weeks with scorecards / started locks / finalized results are not auto-overwritten; audited substitute paths update linked pairing players in place.
- Legacy Pairings-only weeks remain usable (no Schedule matchups → no sync requirement).

## 2. Architecture

```
Schedule (authoritative)
  league_event_matchups + league_event_matchup_participants
        │  syncPairingsFromWeekSchedule()  [after successful Schedule mutations]
        ▼
Pairings (scoring publish surface)
  league_pairings + league_pairing_players
  (linked via matchups.pairing_id + pairing_players.matchup_participant_id)
        │  manager Publish
        ▼
Live Scoring + Start Week handicap locks
  published pairings must match Schedule participant set
```

Unsaved Schedule edits do not sync. Cancel restores local Schedule state only.

## 3. Changed files (integration slice)

| Path | Role |
|------|------|
| `src/lib/schedule/sync-pairings.ts` | Sync engine + consistency check |
| `src/lib/schedule/sync-pairings-hook.ts` | Post-mutation hook |
| `src/lib/schedule/sync-pairings.test.ts` | Consistency key unit tests |
| `src/lib/schedule/week-editor.ts` | Sync after add/remove/assign/generate week |
| `src/lib/schedule/store.ts` | Sync after tee save, season gen, substitutes |
| `src/app/dashboard/(hub)/leagues/schedule-actions.ts` | `confirmPublishedResync` plumbing |
| `src/components/manager-hub/leagues/league-schedule-panel.tsx` | Published-resync confirm on Save |
| `src/components/manager-hub/leagues/pairings-editor.tsx` | Schedule-managed mode + Edit Schedule |
| `src/app/dashboard/(hub)/leagues/[id]/events/[eventId]/pairings/page.tsx` | Detect schedule-managed weeks |
| `src/lib/leagues/pairings.ts` | Block conflicting Pairings mutations |
| `src/lib/handicaps/league-lifecycle.ts` | Start Week consistency gate |
| `src/lib/live-scoring/groups.ts` | Scoring groups consistency gate |
| `supabase/migrations/20261217_schedule_pairings_sync.sql` | Proposed additive migration |
| `scripts/test-schedule-pairings-sync-staging.mjs` | Staging smoke (rolled back) |
| `docs/LEAGUE_SCHEDULE_PAIRINGS_SYNC_APPROVAL.md` | This package |

## 4. Proposed migration (not applied to production)

`supabase/migrations/20261217_schedule_pairings_sync.sql`

- `league_pairing_players.player_id` nullable (guests)
- XOR check for player/guest/placeholder
- Unique index on `matchup_participant_id`
- Unique index on `league_event_matchups.pairing_id`
- `faircard_lock_league_event(uuid)` advisory lock for concurrent sync

**Applied only to `faircard_staging_preprod` for verification.** Production application requires separate approval.

## 5. Read-only existing-data assessment (`faircard_staging_preprod`)

| Category | Count |
|----------|------:|
| Total league events | 6 |
| Schedule assignments only | 0 |
| Pairings assignments only | 2 |
| Both systems | 0 |
| Conflicting golfer sets | 0 |
| Events with scorecards | 4 (FCG Seed League weeks 1–4; no matchups/pairings) |
| Events with handicap locks / started | 0 |

**Reconciliation plan (do not run without approval):**

1. Leave FCG Seed scored weeks untouched (legacy scorecards without schedule/pairings).
2. Leave Gate League pairings-only weeks as legacy Pairings-only until a manager builds a Schedule for that week (first Schedule save becomes authoritative and replaces draft groups).
3. No automatic production backfill.

## 6. Screenshots

Fixture demonstrations remain under `/opt/cursor/artifacts/schedule-teesheet/` from the tee-sheet redesign. Live Manager Hub E2E against staging UI requires Supabase service credentials in the agent environment (shell currently has `DATABASE_URL` only). Staging SQL smoke for sync linkage passed (rolled back).

## 7. Test results

```
npm test
# tests 208  pass 208  fail 0

npx tsc --noEmit   # clean
npm run build      # succeeded

node scripts/test-schedule-pairings-sync-staging.mjs
# OK — rolled back isolated sync smoke (no lasting writes)
```

## 8. Security verification

- Mutations still require same-origin + `leagues.manage`.
- Clubhouse isolation via existing league loaders.
- Sync uses service_role server path only; RLS unchanged.
- Duplicate golfer prevention remains (unique indexes + validators).
- Cross-system consistency enforced before Start Week / Live Scoring groups.
- C0–C8, Player IDs, handicap methodology, ADMIN_DATA_MODE, Owner Portal untouched.

## 9. Known limitations

1. Full browser E2E of Manager Hub on this VM needs `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` in the shell (not present); SQL staging smoke covers linkage.
2. First Schedule save on a legacy Pairings-only week (no scores) replaces those draft/published groups after published-resync confirm.
3. Intentional multi-session break UI remains limited; session_index preserved in cascade/sync.
4. Pairings Publish remains a deliberate manager step (by design for scoring readiness).

## 10. Deployment / rollback (after future approval)

1. Apply `20261217_schedule_pairings_sync.sql` to production Supabase.  
2. Merge branch → `main` → Vercel production.  
3. Smoke: Schedule save → Pairings populated → Publish → Scoring groups → Start Week.  
4. Rollback: redeploy previous SHA; leave additive columns/indexes (safe). Do not drop if rows reference `matchup_participant_id`.

## Explicit non-goals (this release)

Clone/Delete/Archive League, collapsible sidebar, Player ID conversion, historical handicap backfill, production FCG Test writes.
