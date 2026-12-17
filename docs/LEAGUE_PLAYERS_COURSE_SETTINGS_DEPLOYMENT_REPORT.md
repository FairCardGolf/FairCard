# League Players + Course Settings — Production Deployment Report

**Date:** 2026-12-17  
**Branch merged:** `cursor/league-players-course-settings-02a8` → `main`  
**Production commit:** `cda2ab3fcb5bdfff3f7b068195a4e8203ddb97d2`  
**Feature tip:** `eb0cfc0e8c4808b5063b25ee72f51e3be2128056` (tees restored)  
**Pre-merge main:** `b5d8fc897593a3a49dea402c048bce031925f939`  
**Vercel deployment:** success — https://vercel.com/fair-card/fair-card/9ZXoabY5k7QfjhMKWPoVBsezPA45  
**Supabase project:** `sbvhjfjrthnopnlagrkf` (ACTIVE_HEALTHY)

## Pre-deployment verification

| Check | Result |
|---|---|
| Latest `main` included in release branch | **Yes** (0 commits behind `origin/main`) |
| Regression suite (`npm test`) | **197 pass / 0 fail** |
| Production build (`npm run build`) | **Success** (Next.js 16.5 `cacheComponents`) |
| Database migrations in branch | **None** |
| League Players + Add Players / Add Guest | Verified in code + fixtures |
| Guests temporary weekly only (`assignSubstitute`) | **Confirmed** |
| Duplicate enrollment (`23505` / already enrolled) + clubhouse isolation | **Confirmed** |
| Course hole table columns | Exactly Hole, Name, Par, Stroke Index |
| Tee Boxes and Course Ratings editable | **Restored** under Edit Course |
| Yardages preserved on hole/tee save | **Confirmed** (hidden yardage slots re-saved) |
| C0–C8 security / same-origin + capability gates | **Unchanged / enforced on new actions** |
| Player ID conversion / handicap backfill | **Not run** |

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
| League memberships | 32 | 32 |
| League scorecards | 121 | 121 |

**Tee rating sample (unchanged):** `[TEST-SEED] White` — Course Rating `71.2`, Slope `128`.

**Existing Player IDs:** unchanged. **Historical handicap backfill:** not executed. **FCG Test records:** not modified during smoke testing.

## Production smoke (non-destructive)

| Surface | Result |
|---|---|
| Homepage `www.faircardgolf.com/` | 200 |
| Manager login `/login` | 200 |
| Hub routes (`/dashboard/*` Players, Leagues, Settings, Handicaps, Partners, Scoring, Live TV, …) | 307 → login (auth gate intact) |
| Handicap export API | **401** unauthenticated |
| Owner Portal `admin.faircardgolf.com` | 200 |
| Production env vars / DNS / `ADMIN_DATA_MODE` | **Not modified** |

Authenticated Hub UI walkthrough was not performed in this agent session without manager credentials; code review + fixture QA + prior automated tests cover League Players / Course / appearance.

## Security

- New league enroll/remove/guest-target actions use `assertSameOriginMutation` + `leagues.manage`.
- Course save still uses settings editor / clubhouse access asserts.
- No RLS policy changes in this release.
- Cross-clubhouse enrollment blocked via `getLeagueForManager` + clubhouse membership checks.
- Unique `(league_id, player_id)` prevents concurrent duplicate enrollment.

## Known limitations

1. Per-hole yardages are not editable in the Course hole table UI (accepted); underlying yardage data is preserved for future functionality.
2. Authenticated in-browser League Players / guest assignment smoke still needs a manager session.
3. Player ID conversion and historical handicap backfill remain separately approved work.

## Rollback

1. Revert merge commit `cda2ab3fcb5bdfff3f7b068195a4e8203ddb97d2` on `main` (or redeploy prior SHA `b5d8fc897593a3a49dea402c048bce031925f939`).
2. No database migration rollback required.
3. Soft-left league memberships (if any created after deploy) remain `status=left` and can be re-enrolled via Add Players.
