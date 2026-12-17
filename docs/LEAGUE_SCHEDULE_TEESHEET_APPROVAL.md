# League Schedule Tee Sheet Redesign — Approval Package

**Branch:** `cursor/league-schedule-teesheet-02a8`  
**Status:** Awaiting explicit production approval — do not merge or deploy until approved.  
**Base:** `main` @ `b17d1e8`

## 1. Implementation summary

Redesigned **Leagues → Manage League → Schedule** into a clubhouse-style weekly tee sheet:

- Removed the oversized introductory card and crowded toolbar.
- Weekly controls (Week, Date, First tee time, Interval) sit directly under the league tabs; Weekly / Full Season selector and Print / Export menu sit on the right.
- Partnership tee sheet columns: Tee Time | Team 1 | VS. | Team 2 | Actions (Side 1 / Side 2 for individual leagues).
- **Edit Schedule** enables tee-time edits, drag-and-drop swap, partnership/golfer assignment, insert/remove tee times, Save / Cancel, unsaved-change warnings, and Undo for queued removals.
- Collapsible **Unassigned Golfers** and **Advanced Week Settings** (apply scope: this / following / all; default this week only).
- **Generate Schedule** (selected week or full season) lives below the sheet with preview/confirm.
- **Start Week** and **Finalize Week** moved to the **Scoring** tab with competition-week selector and status.
- New server helpers in `week-editor.ts` for add/remove tee slots, partnership/individual assignment, week generation, and protected-score checks.
- No database migrations. C0–C8 posture, RLS, handicaps methodology, Player IDs, Clone/Delete/Archive, and sidebar work are unchanged / out of scope.

## 2. Changed files

| Path | Change |
|------|--------|
| `src/lib/schedule/week-editor.ts` | **New** — tee-sheet mutations |
| `src/lib/schedule/unassigned.ts` | **New** — client-safe unassigned helper |
| `src/lib/schedule/week-editor.test.ts` | **New** — unassigned unit tests |
| `src/app/dashboard/(hub)/leagues/schedule-actions.ts` | Extended server actions |
| `src/components/manager-hub/leagues/league-schedule-panel.tsx` | Tee-sheet UI rewrite |
| `src/components/manager-hub/leagues/league-detail.tsx` | Start/Finalize on Scoring |
| `src/app/ui-fixtures/schedule/page.tsx` | Fixture demos for layout QA |

## 3. Proposed database migrations

**None.** No schema changes.

## 4–15. Screenshots

Capture from the live app after publish, and from `/ui-fixtures/schedule` for layout demos. Label each image as **application** or **fixture**.

Required captures:

1. Redesigned weekly Schedule page  
2. Empty weekly schedule  
3. Manual golfer assignment dialog  
4. Partnership selection dialog  
5. Edit Schedule mode  
6. Add Tee Time  
7. Remove Tee Time confirmation (Keep / Shift)  
8. Unassigned golfers section  
9. Generate Schedule controls  
10. Full Season Schedule  
11. Scoring tab Start Week / Finalize Week  
12. Light mode + Dark mode  

## 16. Automated test results

```
npm test
# tests 205
# pass 205
# fail 0
```

Includes `src/lib/schedule/week-editor.test.ts` (unassigned helpers).

## 17. Production build verification

```
npx tsc --noEmit   # clean
npm run build      # verify on this branch before approval
```

## 18. Security verification

- Schedule mutations continue to use `assertSameOriginMutation` + `requireClubhouseCapability("leagues.manage")`.
- Clubhouse isolation via existing `getLeagueForManager` / store loaders.
- Protected scorecards / guest rounds / pairing links block tee-time deletion.
- Duplicate golfer/partnership assignments rejected (DB unique indexes + `validateWeekSchedule`).
- Individual assignment refuses to silently split an established partnership side.

## 19. Historical data protection

- Generate week/season and multi-week settings require confirmation when scores exist.
- Removals of tee times with protected scorecards are refused with audited-correction guidance.
- Substitutes remain week-scoped; apply-scope never copies temporary substitutes.
- Handicap calculation methodology untouched; Start/Finalize behavior preserved on Scoring.

## 20. Known limitations

- Drag-and-drop swaps tee-time slots locally until Save; partnership/golfer assignment persists immediately via server action.
- Insert-after / Add Tee Time requires saving or canceling in-progress tee-time edits first (server creates the row).
- Undo restores locally queued removals during Edit mode; after Save, re-add and reassign if needed.
- Starting-hole / course-tee advanced fields remain on league Settings / Course Settings (week holes + apply scope are in Advanced Week Settings).

## 21. Deployment and rollback plan

**Deploy (only after explicit approval):**

1. Merge `cursor/league-schedule-teesheet-02a8` → `main`.
2. Confirm Vercel production build succeeds.
3. Smoke Schedule week switch, Edit/Save/Cancel, assign partnership/golfer, add/remove tee time, Generate week, Full Season, PDF export, Scoring Start/Finalize.
4. Confirm no migrations to apply.

**Rollback:**

1. Revert the merge commit on `main` (or redeploy previous production SHA).
2. No DB rollback required (no migrations).
