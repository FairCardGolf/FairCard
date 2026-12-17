# Players redesign · Player IDs · Dark Mode — Approval Package

**Branch:** `cursor/players-ids-dark-mode-02a8`  
**Base:** production `main`  
**Do not merge, deploy, apply migrations, convert Player IDs, or run handicap backfill without explicit approval.**

## 1. Implementation summary

### Players page
- Full-width table (no reserved right panel).
- Exactly five columns: Player, Player ID, HCP, Email, Membership Status.
- Compact rows, hover highlight, horizontal scroll on small screens.
- Search (name / Player ID / email), sort, membership filter; default sort last name.
- Shown/total counts preserved.
- On-demand Sheet drawer for details + links to Handicaps / review (no duplicated HCP management UI).

### Player IDs
- New allocator: clubhouse initials (2–5) + five digits (`src/lib/player-ids/*`).
- Permanent ID from original clubhouse; UUID remains PK.
- Guests unchanged; no auto-conversion of existing IDs.
- Proposed migration only (see below).

### Dark mode (Manager Hub only)
- Header sun/moon menu + Settings → Appearance (Light / Dark / System).
- Pref persisted in `localStorage` (`faircard-manager-hub-appearance`).
- Bootstrap script prevents bright flash; tokens scoped via `hub-dark` / `.manager-hub.dark`.
- Print media queries force light tokens; PDF generators untouched.

## 2. Changed areas (high level)

- `src/components/manager-hub/players-page.tsx` — redesign
- `src/components/manager-hub/theme/*`, `hub-shell.tsx`, hub layout — appearance
- `src/app/globals.css` — dark + print tokens
- Hub components — semantic color remaps for dark readability
- `src/lib/player-ids/*`, `src/lib/clubhouse/golfers.ts`, seed helper
- `supabase/migrations/20261217_player_id_prefix_format.sql` — **proposed**
- Docs: this file + `docs/player-id-conversion-assessment.md`

## 3. Proposed database migrations

| File | Apply to prod? |
| --- | --- |
| `20261217_player_id_prefix_format.sql` | **No** until approved |

Adds `player_id_prefix`, `original_clubhouse_id`, dual-format CHECK, case-insensitive unique index. Does **not** rewrite existing IDs.

## 4–12. Screenshots

**Type: fixture screenshots** of the real Manager Hub React components with sample data (`UI_FIXTURES=1` → `/ui-fixtures/*`). Not live production clubhouse sessions. Banner on each page labels fixture mode.

| # | File | Notes |
| --- | --- | --- |
| 4–5 | `players-light-desktop.png` | After redesign, Light Mode |
| 5b | `players-light-details-sheet.png` | On-demand details sheet |
| 6 | `players-dark-desktop.png` | Players Dark Mode |
| 7 | `dashboard-dark.png` | Dashboard Dark Mode |
| 8 | `schedule-dark.png` | League scheduling Dark Mode |
| 9 | `handicaps-dark.png` | Handicaps Dark Mode |
| 10 | `scoring-dark.png` | Scoring Dark Mode |
| 11 | `appearance-settings-dark.png`, `appearance-header-menu.png` | Settings + header menu |
| 12 | `players-light-mobile.png`, `players-dark-mobile.png` | Mobile Players |

Before (split-panel / multi-column) was the prior production Players page; this package focuses on the redesigned after state. Artifacts: `/opt/cursor/artifacts/`.

## 13. Player ID generation examples

| Clubhouse | Prefix | Example ID |
| --- | --- | --- |
| Fair Country Club | FCC | FCC12345 |
| Adrian Country Club | ACC | ACC83721 |
| Worthington Country Club | WCC | WCC48291 |
| Sioux Falls Golf Club | SFGC | SFGC72915 |
| FCG Test | FCGT | FCGT58321 / FCGT00482 |

## 14. Existing ID conversion

See `docs/player-id-conversion-assessment.md`. No production conversion in this change.

## 15–17. Tests / build / security

- Unit tests: player-id prefix/format/allocation + appearance helpers
- Full `npm test` regression suite
- `npm run build` production build
- No RLS/policy edits; C0–C8 preserved; no handicap methodology changes; no backfill

## 18. Known limitations

- New-format IDs that do **not** match legacy `^FC…$` need migration before DB insert succeeds.
- `player_id_prefix` / `original_clubhouse_id` columns absent until migration.
- Dark mode scoped to Manager Hub routes only.
- Graph libraries using hardcoded hex may need follow-up polish if any remain after visual QA.

## 19. Deployment and rollback

1. Approve branch review + screenshot package.
2. (Optional) Apply `20261217_…` on staging, then production — never with ID conversion in the same step unless separately approved.
3. Merge → deploy Manager Hub.
4. Rollback app: redeploy previous main. Rollback migration: drop added columns/indexes/constraint restore (script on request). Player IDs unchanged if conversion was never run.
