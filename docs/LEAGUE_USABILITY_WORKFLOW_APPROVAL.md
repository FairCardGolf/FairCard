# League Usability & Workflow Improvements — Approval Package

**Status:** Ready for review. **Do not merge, deploy, or apply production migrations until explicitly approved.**

| Field | Value |
| --- | --- |
| Development branch | `cursor/league-usability-workflow-02a8` |
| Base | `main` @ `660719ae044ef39e246872e747a144091481eeb3` (post League Management Expansion deploy) |
| Commit SHA | `0ac8b49` (+ follow-up for list Schedule link) |
| Staging DB | `faircard_staging_preprod` (local isolated) |
| Production | **Not touched** |

---

## 1. Implementation summary

Usability and workflow update only. Existing database architecture, atomic Schedule→Pairings RPCs, scoring math, RLS, clubhouse isolation, and historical records are preserved. **No new production migrations.**

| Part | Change |
| --- | --- |
| **1 — Scheduled weeks** | Managers can no longer edit Scheduled Weeks. Count is derived from start date + end date + recurring weekday (clubhouse-local date-only). End date required on create / when intentionally updating season dates. Edit shows schedule-change preview + protected-week confirmation. Clone uses start/end dates. |
| **2 — Divisions** | Permanent settings box removed. Sidebar shows name, golfer/team counts, Edit. Edit dialog for name / tee settings / archive. Primary content is searchable, alphabetically sorted golfer assignment. |
| **3 — Schedule** | Division landing cards first; division schedule loads only that division’s golfers/teams. Week settings moved into dialog. Unassigned section collapsed with eligible count. Auto Generate / Edit / Publish remain on the division schedule page. |
| **4 — Pairings tab** | Removed from league nav. Legacy Pairings routes/bookmarks redirect to Schedule. Publish Schedule uses existing publish pairings action. DB/RPC architecture unchanged. Tournament Pairings untouched. |
| **5 — Partners** | Create Partners stays open after success: green toast, clear selection/search/preview, Done after first success, session counter. |
| **6–8 — Points** | Points page is view-only (division landing → weekly matchups + expandable details → full-season matrix with null/`—` for unplayed vs `0` for actual zeros). Points Format moved into Create/Edit League. Flight eligibility moved into Payouts. |
| **9–10 — Nav / UI** | Overview → Players → Divisions (when enabled) → Schedule → Scoring → Points → Payouts → Standings → Results → Settings. |
| **11 — Security** | Same-origin mutations, RLS, advisory locks, schedule revision, C0–C8 protections retained. No FCG Test / handicap backfill / Player ID / env / DNS / Owner Portal changes. |

---

## 2. Changed files (primary)

- `src/lib/leagues/schedule.ts` + `schedule.test.ts` — occurrence counting
- `src/lib/leagues/validation.ts`, `store.ts`, `clone-league.ts`
- `src/components/manager-hub/leagues/league-form.tsx`, `clone-league-wizard.tsx`
- `src/components/manager-hub/leagues/league-divisions-panel.tsx`
- `src/components/manager-hub/leagues/league-schedule-panel.tsx`
- `src/components/manager-hub/leagues/league-points-panel.tsx`
- `src/components/manager-hub/leagues/league-payouts-panel.tsx`
- `src/components/manager-hub/leagues/league-detail.tsx`
- `src/components/manager-hub/partners/create-partnership-form.tsx`
- `src/lib/leagues/points-engine.ts` — unplayed weeks as `null`
- `src/lib/leagues/standings.ts`, `players.ts`, `schedule/store.ts`, `schedule/types.ts`
- `src/app/dashboard/(hub)/leagues/actions.ts`, `points-payout-actions.ts`, edit + pairings redirect pages
- Staging scripts updated for required end dates

---

## 3. Proposed database migrations

**None.** No schema changes in this branch. No production migration package.

---

## 4. Automatic scheduled weeks (Test A)

| Case | Result |
| --- | --- |
| May 5 – Aug 18, 2027, Wednesday | **16** |
| Same dates, Thursday | **15** (recalculates) |
| End before first occurrence | **0** (validation blocks save) |
| Cap | **52** (`MAX_SCHEDULED_WEEKS`) |

Unit tests: `src/lib/leagues/schedule.test.ts` — pass.

---

## 5. Staging verification

Database: `faircard_staging_preprod` (refused unless name contains `staging`).

| Suite | Result |
| --- | --- |
| `scripts/hub-staging-verify-usability.ts` | **5 / 5** |
| `scripts/hub-staging-security-concurrency-smoke.ts` | **11 / 11** |
| `scripts/hub-staging-e2e-league-expansion.ts` | **23 / 23** |
| `npm test` | **242 / 242** |
| `npx tsc --noEmit` | **clean** |
| `npm run build` | **pass** |

Artifacts:

- `/opt/cursor/artifacts/league-usability/staging-verify.json`
- `/opt/cursor/artifacts/league-usability/security-smoke.log`
- `/opt/cursor/artifacts/league-usability/e2e-expansion.log`
- Before (prior expansion crowded UI): `/opt/cursor/artifacts/league-expansion/hub-*.png`
- After screenshots: `/opt/cursor/artifacts/league-usability/after-*.png` _(captured from staging Hub UI)_

### Coverage notes

| Area | Status |
| --- | --- |
| Weeks calculation | Verified (unit + staging script) |
| Division roster scoping in schedule UI code | Implemented; E2E creates divisions + schedules |
| Publish Schedule (no Pairings tab) | Code + redirect + E2E publish path |
| Continuous partnership create | Implemented (UI flow) |
| Points view vs config relocation | Implemented; season null/zero distinction unit-verified |
| Full Hub click-through screenshots | Staging Hub UI capture in progress / attached |
| PDF export visual proof | **Incomplete** — export code paths retained; visual PDF capture not claimed complete in this package |
| Cross-division partnership conflict UI | Implemented in schedule panel path; dedicated fixture screenshot may still be needed |

---

## 6. Security verification

- Atomic RPCs still present: `faircard_apply_week_schedule_revision`, `faircard_publish_league_pairings`, `faircard_sync_pairings_from_matchups`, `faircard_apply_season_schedule_revisions`
- Security smoke: RLS on expansion tables, clone rollback, payout gate before finalize, schedule revision preserved
- Same-origin mutation guards unchanged on league actions
- No weakening of C0–C8 controls

---

## 7. Historical data preservation

- No migration rewrites schedules or pairings
- Edit league preserves started / scored / finalized weeks (store logic unchanged in intent; preview confirms before save)
- Legacy Pairings bookmarks redirect without deleting pairing rows
- Tournament Pairings not modified
- Production FCG Test records not modified
- Handicap backfill / Player ID conversion **not** executed

---

## 8. Known limitations / incomplete

1. **PDF export visual verification** — not claimed complete from a generated PDF file in this package.
2. **Production Hub UI** — not deployed; screenshots are staging/local Hub only.
3. **Existing leagues with wrong `scheduled_weeks`** (e.g. Test 2 showing 19) are **not** auto-corrected; managers fix via Edit League dates (protected weeks honored).
4. Division-specific points overrides UI is league-level in Create/Edit; per-division override storage remains available via existing settings APIs but is not a separate Divisions-page editor.

---

## 9. Deployment and rollback plan (after approval only)

**Deploy (when approved):**

1. Merge `cursor/league-usability-workflow-02a8` → `main`.
2. Vercel Hub auto-deploy (or approved promote).
3. Smoke: Create League weeks calc, Divisions Edit dialog, Schedule division landing, Points landing, Partners continuous create, Publish Schedule → Scoring.
4. **No migrations.**

**Rollback:**

1. Revert the merge commit on `main` (or redeploy previous Hub deployment `a664a1c` / prior production SHA).
2. No DB rollback required (no schema change).

---

## 10. Explicit non-claims

This package does **not** claim production deploy readiness beyond code + staging verification. It does **not** authorize merge, Vercel production deploy, or any production database change.
