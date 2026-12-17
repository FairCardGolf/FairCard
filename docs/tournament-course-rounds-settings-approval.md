# Approval Package — Tournament Course Tab Removal & Course Settings UX

**Branch:** `cursor/tournament-course-rounds-settings-02a8`  
**Status:** Ready for review. **Do not merge, deploy, or apply production migrations until explicitly approved.**

## 1. Implementation summary

- Removed the Manage Tournament **Course** tab from navigation.
- Tournament tabs now: Overview → Players → (Flights if enabled) → Rounds → Pairings → Scoring → (Matches if match play) → Leaderboard → Results → Settings.
- Legacy `?tab=course` links redirect to **Rounds**.
- Settings → Course is the central clubhouse course source. New tournaments seed hole snapshots and round CR/Slope/par from the primary clubhouse layout when available (no invented zeros; generic templates only when clubhouse data is absent).
- **Rounds** tab supports per-round date, start time, side (front/back/full), tee box, with read-only auto ratings and missing-info warnings linking to Settings → Course.
- Existing tournament_holes / round rating snapshots are not rewritten after start; clubhouse edits do not mutate active/completed tournament cards.
- Course Settings: **Edit Course** moved to top-right of Golf Course Configuration; Save/Cancel appear at top and bottom during edit (same session).
- Hub header: sticky positioning hardened (`shrink-0`, `isolate`, main `z-0`). Mid-page header in full-page screenshots is a capture artifact of sticky chrome, not a floating layout bug.

## 2. Changed files

- `src/lib/tournaments/clubhouse-course.ts` (+ test)
- `src/lib/tournaments/course-setup.ts`
- `src/lib/tournaments/store.ts`
- `src/components/manager-hub/tournaments/tournament-detail.tsx`
- `src/components/manager-hub/tournaments/tournament-rounds-panel.tsx` (new)
- `src/components/manager-hub/tournaments/tournament-form.tsx`
- `src/components/manager-hub/clubhouse-settings.tsx`
- `src/components/manager-hub/hub-shell.tsx`
- `src/app/dashboard/(hub)/tournaments/[id]/page.tsx`
- `src/app/dashboard/(hub)/tournaments/actions.ts`
- `src/app/ui-fixtures/course/client.tsx`
- `src/app/ui-fixtures/tournament/*` (fixture demos)
- `docs/tournament-course-rounds-settings-approval.md`

## 3. Database migrations

**None required.** Round side is encoded via existing `holes` + `starting_hole` on `tournament_rounds`. No schema changes.

## 4–9. Screenshots

See artifacts under `/opt/cursor/artifacts/` (and PR/chat attachments). Fixture pages are labeled **Fixture screenshot mode** — distinguish from live clubhouse sessions.

| # | Subject | Source |
|---|---------|--------|
| 5 | Tournament nav (no Course tab) | Fixture `/ui-fixtures/tournament` |
| 6 | Round tee selection + auto ratings | Fixture `/ui-fixtures/tournament?tab=rounds&edit=1` |
| 7 | Course Settings Edit Course top-right | Fixture `/ui-fixtures/course` |
| 8 | Edit mode Save/Cancel top+bottom | Fixture `/ui-fixtures/course?view=edit` |
| 9 | Light / Dark | Same fixtures with appearance toggle |

## 10. Header positioning investigation

- Hub header uses `sticky top-0` inside the main column (sibling of `<main>`).
- Full-page screenshot stitching often places sticky chrome mid-composite; that is not live layout.
- Hardened with `shrink-0 isolate` on header and `relative z-0` on main so content stacks under the bar correctly while scrolling.
- No full chrome redesign.

## 11. Automated test results

```
npm test → 203 pass / 0 fail
```

Includes new `clubhouse-course.test.ts` (front/back rating selection, no 18-hole fallback for 9-hole, missing layout warnings) and existing multi-tee round handicap tests.

## 12. Production build verification

```
npm run build → success (Next.js 16.5, cacheComponents architecture unchanged)
npx tsc --noEmit → success
```

## 13. Security verification

- Round update action uses `requireTournamentManager` + `assertSameOriginMutation` (Sec-Fetch-Site).
- No RLS/policy changes; no ADMIN_DATA_MODE / env / DNS changes.
- No Player ID conversion; no handicap backfill.
- Clubhouse isolation preserved via existing manager clubhouse resolution on round updates.
- C0–C8 protections untouched.

## 14. Historical tournament data

- Existing `tournament_holes` rows remain authoritative when present.
- `getTournamentCourseSetup` only falls back to clubhouse (then template) when holes are empty.
- Round config updates write `tournament_rounds` only — do not rewrite hole snapshots after tournament start.
- Central FairCard Handicap methodology unchanged; PH still from frozen tournament index × per-round tee ratings.

## 15. Known limitations

- Per-round hole cards still share tournament-level `tournament_holes` (pre-existing model). Different tees/sides per round are supported via round ratings + holes/starting_hole; distinct per-round hole tables are out of scope.
- Flights / Matches tabs remain conditionally visible (format features); core required order is preserved.
- Yardage columns remain omitted from the hole table (by design from prior Course Settings work).
- Authorized CR/Slope/par overrides remain available on create/edit form for audited corrections.

## 16. Deployment and rollback plan

**Deploy (after approval only):**
1. Merge `cursor/tournament-course-rounds-settings-02a8` → `main`.
2. Allow Vercel production deploy from `main`.
3. No database migration step.

**Rollback:**
1. Revert the merge commit on `main` (or redeploy previous production SHA).
2. No DB rollback needed (no schema changes).
3. Legacy Course tab returns; existing course/round data unchanged.
