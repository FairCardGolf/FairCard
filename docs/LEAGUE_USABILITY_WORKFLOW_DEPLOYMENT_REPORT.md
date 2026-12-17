# League Usability & Workflow Improvements — Production Deployment Report

**Status:** Deployed to production Hub.  
**Date:** 2026-12-17  

| Field | Value |
| --- | --- |
| Approved branch | `cursor/league-usability-workflow-02a8` |
| Approved / production commit SHA | `4a393615873e5f7172f05834c8508fc0f5a0bd43` |
| Previous production baseline | `660719ae044ef39e246872e747a144091481eeb3` (League Management Expansion) |
| Merge method | Fast-forward `main` ← feature branch |
| Vercel deployment | https://vercel.com/fair-card/fair-card/3QthxF1xkmYED6tojyYGEbi9fEvK |
| Deployment status | **READY / success** (GitHub Vercel status: “Deployment has completed”) |
| Live Hub | https://fair-card.vercel.app/ · https://www.faircardgolf.com/ |
| Database migrations applied this deploy | **None** |

---

## 1. Pre-merge checks (all passed)

| Check | Result |
| --- | --- |
| Branch includes latest production `main` | **Pass** — merge-base = `660719a`; no commits on `main` not in branch |
| Exact approved feature commit SHA | `4a393615873e5f7172f05834c8508fc0f5a0bd43` |
| Unit tests | **248 / 248** (includes new PDF + cross-division tests; prior baseline was 242) |
| Staging usability (`hub-staging-verify-usability.ts`) | **5 / 5** on `faircard_staging_preprod` |
| Security concurrency smoke | **11 / 11** |
| League expansion E2E | **23 / 23** |
| Production build (`npm run build`) | **Pass** |
| Weekly + Full Season Points PDF exports | **Pass** — routes + builders; sample PDFs extracted (see §3) |
| Cross-division partnership conflicts | **Pass** — detected + blocked on assign/schedule (see §4) |
| Expansion migrations already in production | **Pass** — through `fix_apply_week_slot_renumber` / `20261225` equivalent |
| This branch requires additional migrations | **No** — `git diff 660719a..4a39361` contains **no** `.sql` / migration files |

---

## 2. What shipped

- Automatic scheduled weeks from start/end/recurring day (read-only; create/edit/clone)
- Simplified Divisions (Edit dialog; searchable alpha golfer assignment)
- Schedule division landing + division roster isolation; Publish Schedule
- Pairings tab removed from league nav; legacy routes redirect to Schedule
- Continuous Create Partners
- Points view-only (weekly + season); Points Format in Create/Edit; flight eligibility in Payouts
- Weekly / Full Season Points PDF exports
- Cross-division partnership conflict detection and hard blocks

**Preserved:** golfer IDs, partnership IDs, team IDs, division IDs, schedules, scorecards, handicap history, points, payouts, join codes, atomic Schedule→Pairings RPCs, RLS, clubhouse isolation.  
**Not done:** automatic rewrite of existing week counts; FCG Test mutation; handicap backfill; Player ID conversion; env/DNS/Owner Portal changes.

---

## 3. Points PDF verification

Generated and text-extracted samples under `/opt/cursor/artifacts/league-usability/`:

| Artifact | Layout verification |
| --- | --- |
| `weekly-points.pdf` | Title, division, week/date/side/status; Team 1 / Points / Team 2; Final vs Unplayed (`—`); FairCard footer |
| `season-points.pdf` | Landscape season matrix; W1…Wn + Total; unplayed as `—`; actual zero retained as `0`; footer note |

API routes (auth + `leagues.manage`):

- `GET /api/leagues/[id]/points/weekly-pdf?eventId=…&divisionId=…`
- `GET /api/leagues/[id]/points/season-pdf?divisionId=…`

Manager UI: Points → Print / Export.

---

## 4. Cross-division partnership conflicts

- UI warns and **disables** division assignment when partnership members span multiple divisions.
- `assignPartnershipToDivision` throws if members conflict or are ineligible for the target division.
- `assignPartnershipToMatchupSide` refuses scheduling into a division matchup when members belong to a different division.
- Unit tests: `src/lib/leagues/cross-division-partnerships.test.ts`.

---

## 5. Production migrations

| Item | Confirmation |
| --- | --- |
| League Management Expansion migrations in production | Present (list includes course sides, divisions, points/payouts, clone/freeze, service_role grants, division scope fix, slot renumber) |
| Migrations applied during this deploy | **Zero** |
| Historical handicap backfill | **Not executed** |
| Player ID conversion | **Not executed** |

---

## 6. Regression test results (pre-deploy)

| Suite | Result |
| --- | --- |
| `npm test` | 248 / 248 |
| `npx tsc --noEmit` | clean |
| `npm run build` | pass |
| Staging usability | 5 / 5 |
| Security smoke | 11 / 11 |
| League expansion E2E | 23 / 23 |

Artifacts: `/opt/cursor/artifacts/league-usability/` (staging-verify, security-smoke, e2e, PDF samples, prod-smoke-http.json).

---

## 7. Production smoke (non-destructive HTTP)

| Target | Status |
| --- | --- |
| https://www.faircardgolf.com/ | **200** |
| https://fair-card.vercel.app/ | **200** |
| https://fair-card.vercel.app/login | **200** |
| https://fair-card.vercel.app/dashboard | **200** (auth-gated UI shell) |
| https://fair-card.vercel.app/dashboard/leagues | **200** (auth-gated UI shell) |
| https://admin.faircardgolf.com/ | **200** (unchanged Owner Portal) |

No production data writes. No FCG Test records modified.

---

## 8. Outstanding authenticated browser checks

These require a signed-in production manager session (not performed in this smoke):

1. Create League → Scheduled Weeks auto-calc + Points Format section  
2. Divisions → Edit dialog + golfer search/sort  
3. Schedule → division cards → scoped tee sheet → Publish Schedule  
4. Create Partners → consecutive creates without leaving the page  
5. Points → weekly/season views + live PDF download for a real league week  
6. Intentional edit of season dates on a league with protected weeks (preview/confirm)

---

## 9. Known limitations

- Existing leagues with incorrect stored `scheduled_weeks` are **not** auto-corrected; managers must edit dates intentionally.
- Authenticated production UI walkthrough (§8) remains outstanding.
- Vercel MCP token for this agent can list `faircard-admin` but not the Hub project inventory; Hub deploy status was confirmed via GitHub Vercel commit status.

---

## 10. Application rollback

1. In Vercel (project `fair-card` / team `fair-card`), promote or redeploy prior production deployment for commit `660719ae044ef39e246872e747a144091481eeb3`, **or**
2. `git revert` / reset `main` to `660719a` and push (triggers Hub redeploy).

**No database rollback is required** — this deploy applied no migrations and did not rewrite historical rows.

---

## 11. Explicit non-actions

- No production SQL migrations  
- No handicap backfill  
- No Player ID conversion  
- No environment variable, DNS, or Owner Portal permission changes  
- No ADMIN_DATA_MODE changes  
- No C0–C8 security weakening  
