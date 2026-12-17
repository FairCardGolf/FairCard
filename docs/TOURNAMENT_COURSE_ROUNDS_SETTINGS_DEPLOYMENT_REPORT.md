# Tournament Course Tab Removal + Course Settings UX — Production Deployment Report

**Date:** 2026-12-17  
**Branch merged:** `cursor/tournament-course-rounds-settings-02a8` → `main`  
**Production commit:** `ae0846dfac9cc20913251ed21443b087f715cc51`  
**Feature tip:** `a98f2b8bdbbef6ef5bd198d08b36db6d5f4e60ac`  
**Pre-merge main:** `51e3effc4a9605e6dcc90a8b65a2bdae6b1e6393`  
**Vercel deployment:** success — https://vercel.com/fair-card/fair-card/5cYknmZ7DKqzJ1L2yRV8uew8TeiN  
**Supabase project:** `sbvhjfjrthnopnlagrkf` (ACTIVE_HEALTHY)

## Pre-deployment verification

| Check | Result |
|---|---|
| Latest `main` included in release branch | **Yes** (0 commits behind `origin/main`) |
| Regression suite (`npm test`) | **203 pass / 0 fail** |
| Focused tournament course/handicap tests | **10 pass / 0 fail** |
| Production build (`npm run build`) | **Success** (Next.js 16.5 `cacheComponents`) |
| Database migrations in branch | **None** |
| Tournament Course tab removed | **Confirmed** (nav: Overview → Players → Rounds → … → Settings; Flights/Matches conditional) |
| `?tab=course` redirects to Rounds | **Confirmed** |
| New tournaments seed clubhouse holes/ratings | **Confirmed** (`createTournamentForManager` + `resolveRatingsFromLayout`) |
| Per-round tee → CR/Slope/par | **Confirmed** (`updateTournamentRoundConfig` + Rounds panel) |
| Nine-hole never uses 18-hole ratings | **Confirmed** (unit tests) |
| Missing ratings warnings + Settings link | **Confirmed** |
| Existing tournament_holes preserved | **Confirmed** (prefer persisted rows; round updates do not rewrite after start) |
| Clubhouse edits do not mutate active/completed snapshots | **Confirmed** (round config writes `tournament_rounds` only; holes source is snapshot) |
| Multi-day handicap lock / finalization | **Unchanged** (`lifecycle` + `round-handicaps` tests) |
| Edit Course top-right; dual Save/Cancel | **Confirmed** |
| Tee/rating/yardage data model intact | **Confirmed** (no schema change; yardages re-saved when editing holes) |
| Header sticky + appearance tokens | **Confirmed** (`hub-shell` harden; semantic theme tokens preserved) |
| C0–C8 / same-origin / capabilities | **Unchanged / enforced** on round update action |
| Player ID conversion / handicap backfill | **Not run** |
| Production env / DNS / `ADMIN_DATA_MODE` | **Not modified** |

## Production database (read-only; no migrations applied)

| Metric | Before deploy | After deploy |
|---|---:|---:|
| Golfers | 40 | 40 |
| Issued Player ID registry | 40 | 40 |
| Course layouts | 1 | 1 |
| Course tees | 1 | 1 |
| Course holes | 18 | 18 |
| Course tee yardages | 0 | 0 |
| Course tee ratings | 1 | 1 |
| Tournaments | 1 | 1 |
| Tournament rounds | 0 | 0 |
| Tournament holes | 0 | 0 |
| Tournament handicap snapshots | 0 | 0 |
| Tournament round handicap snapshots | 0 | 0 |
| League memberships | 32 | 32 |
| League scorecards | 121 | 121 |

**Tee rating sample (unchanged):** `[TEST-SEED] White` — Course Rating `71.2`, Slope `128`.

**Existing Player IDs:** unchanged. **Historical handicap backfill:** not executed. **FCG Test records:** not modified during smoke testing.

## Production smoke (non-destructive)

| Surface | Result |
|---|---|
| Homepage `www.faircardgolf.com/` | 200 |
| Manager login `/login` | 200 |
| Hub routes (`/dashboard`, tournaments, settings, players, handicaps, leagues) | 307 → login (auth gate intact) |
| Handicap export API | **401** unauthenticated |
| Owner Portal `admin.faircardgolf.com` | 200 |
| Production env vars / DNS / `ADMIN_DATA_MODE` | **Not modified** |

Authenticated Hub UI walkthrough was not performed without manager credentials; code review + fixture QA + automated tests cover Course tab removal, Rounds tee ratings, Course Settings Edit controls, and appearance.

## Security

- Round config action uses `requireTournamentManager` (`tournaments.manage`) + `assertSameOriginMutation`.
- No RLS policy changes in this release.
- Clubhouse isolation retained via manager clubhouse resolution.
- C0–C8 protections unchanged.

## Known limitations

1. Per-round hole cards still share tournament-level `tournament_holes` (pre-existing model); different tees/sides per round use round ratings + holes/starting_hole.
2. Per-hole yardages remain non-editable in the Course hole table UI; underlying yardage data is preserved.
3. Authenticated in-browser Manage Tournament / Course Settings smoke still needs a manager session.
4. Player ID conversion and historical handicap backfill remain separately approved work.

## Rollback

1. Revert merge commit `ae0846dfac9cc20913251ed21443b087f715cc51` on `main` (or redeploy prior SHA `51e3effc4a9605e6dcc90a8b65a2bdae6b1e6393`).
2. No database migration rollback required.
3. Tournament Course tab returns; existing course/tournament/golfer/handicap records remain as stored.
