# League Players + Course Settings — Approval Package

**Branch:** `cursor/league-players-course-settings-02a8`  
**Base:** production `main` (`b5d8fc8`)  
**Status:** Ready for review. **Do not merge, deploy, or apply production migrations until you explicitly approve.**

## 1. Implementation summary

### League Players (Leagues → Manage League → Players)
- Removed the “Placeholder — Coming Next” panel.
- Tournament-style registered table: Player, Player ID, Current HCP, Eligibility, Actions.
- Top actions only: **Add Players** and **Add Guest**.
- **Add Players** dialog loads the full clubhouse roster immediately (sorted by last name), with search (name / Player ID / email), multi-select, Select All / Deselect All, selection persistence while searching, already-enrolled and ineligible/pending markers, and Add Selected / Cancel.
- Enrollment creates `league_memberships` only — no new FairCard accounts, Player IDs, or handicap changes.
- **Remove** soft-leaves league enrollment (`status=left`), preserves clubhouse membership and history, and warns when partnerships / schedules / scores exist.
- Guests are temporary weekly substitutes via existing `assignSubstitute` + guest store; they never appear as permanent league members.

### Course Settings (Settings → Course)
- Removed the **Tee Boxes and Course Ratings** UI section and all tee yardage columns (including `[TEST-SEED] White`).
- Table columns are exactly: Hole, Name, Par, Stroke Index.
- **Edit Course** → edit name/par/SI → **Save Changes** / **Cancel Changes**.
- Validation on save (par 3–6, unique SI 1…N); temporary SI duplicates allowed while editing.
- Save still persists existing tee/rating/yardage rows from hidden state so underlying data is not deleted.

## 2. Changed files

| Area | Files |
| --- | --- |
| League players store/API | `src/lib/leagues/players.ts`, `src/lib/leagues/store.ts` (active membership count), `src/app/dashboard/(hub)/leagues/actions.ts` |
| League Players UI | `src/components/manager-hub/leagues/league-players-panel.tsx`, `league-detail.tsx`, `[id]/page.tsx` |
| Guests | Reuses `schedule-actions` / `createGuestGolferAction` (`guest-actions.ts` revalidates leagues) |
| Course UI | `src/components/manager-hub/clubhouse-settings.tsx` (`CourseConfigSection`) |
| Tests | `src/lib/leagues/players-eligibility.test.ts` |
| Fixtures | `src/app/ui-fixtures/league-players/page.tsx`, `src/app/ui-fixtures/course/page.tsx` |
| Docs | this file |

## 3. Proposed database migrations

**None.** Uses existing `league_memberships` soft-leave columns (`status`, `left_at`, `golfer_id`) and existing substitute / guest tables.

## 4–11. Screenshots

**Type: fixture screenshots** (`UI_FIXTURES=1` → `/ui-fixtures/*`). Sample data, not live FCG Test sessions. Banner on each page labels fixture mode.

| # | Artifact | Content |
| --- | --- | --- |
| 4 | `league-players-table-light.png` | League Players table + Add Players / Add Guest |
| 5 | `league-players-add-light.png` | Add Players selection window |
| 6 | `league-players-add-multi-light.png` | Multiple selection |
| 7 | `league-players-guest-light.png` | Add Guest window |
| 8 | `league-players-guest-assign-light.png` | Week + replaced golfer + partnership/tee |
| 9 | `course-settings-light.png` | Four-column Course table (no tee section) |
| 10 | `course-settings-edit-light.png` | Edit Course controls |
| 11a | `league-players-table-dark.png` | Dark Mode Players |
| 11b | `course-settings-dark.png` | Dark Mode Course |

Artifacts under `/opt/cursor/artifacts/`.

## 12. Automated test results

```
npm test → 197 pass / 0 fail (includes new eligibility + course SI tests)
npx tsc --noEmit → clean
```

## 13. Production build verification

```
npm run build → success (Next.js 16.5 cacheComponents architecture)
```

## 14. Security verification

- League enroll/remove/guest-assign actions use `assertSameOriginMutation` + `requireVerifiedManager` + `leagues.manage`.
- Course save still uses `requireSettingsEditor` / clubhouse access asserts; tees/ratings are re-saved from existing clubhouse state (no cross-clubhouse layout writes).
- Unique `(league_id, player_id)` prevents duplicate enrollment under concurrent requests.
- Soft-leave preserves scorecards and schedule rows.

## 15. Course rating data remains intact

- UI-only removal of Tee Boxes / yardage columns.
- `saveCourseConfiguration` still receives existing `tees` (including ratings + hole yardages) when holes are saved.
- No migration deletes `course_tees`, ratings, or yardages.

## 16. How to configure course / slope ratings after this update

| Path | What it configures |
| --- | --- |
| **Tournaments → round / course setup** | Per-round Course Rating and Slope (still editable in tournament create/edit and tournament course setup panels). |
| **Existing DB tee ratings** | Clubhouse primary layout tee ratings remain in the database and continue to feed the handicap engine / defaults that reference tee names. |

**Known limitation (pre-deploy):** Removing Settings → Course “Tee Boxes and Course Ratings” eliminates the **only clubhouse-level Hub UI** for creating/editing tee boxes and clubhouse course/slope ratings. Tournament-level ratings remain. A separate Tee / Ratings settings surface should be approved before managers need to change clubhouse ratings again. **Not reintroduced in this branch.**

## 17. Known limitations

1. Clubhouse-level tee/rating editor removed from Course UI (see §16).
2. Fixture screenshots are not authenticated production walks.
3. Guest assignment requires an existing scheduled week participant; dialog explains when none exist.
4. Soft-leave relies on `league_memberships.status`; if a very old DB lacked the column, remove falls back to delete of the membership row only (not clubhouse/history).

## 18. Deployment and rollback plan

**Deploy (only after your approval):**
1. Merge `cursor/league-players-course-settings-02a8` → `main`.
2. Let existing Vercel production deploy run.
3. No DB migration step.

**Rollback:**
1. Revert the merge commit on `main` (or redeploy prior production SHA).
2. No migration rollback required.
3. Soft-left memberships remain `status=left` (safe); re-enroll via Add Players if needed.

---

**Awaiting your explicit approval before merge or production deploy.**
