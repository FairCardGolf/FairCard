# League Scheduling — Deployment Approval Package

**Branch:** `cursor/league-scheduling-substitutes-pdf-02a8`  
**Status:** Ready for your review. **Not merged. Not migrated on production. Not deployed.**

---

## 1. Implementation summary

| Area | Status |
|---|---|
| Create Partners selection reset | Done — clears on open, success, cancel; search preserves mid-create selections |
| League Schedule UI (weekly / season / generate / PDF / print) | Done |
| Editable week settings + bulk apply (this / following / all) with preview | Done |
| Tee-time cascade within session; session breaks preserved | Done |
| Golfer display `A. Last / B. Last VS.` + BYE + (SUB) | Done |
| Round-robin full-season generation + scored-week protection | Done |
| Duplicate golfer prevention (app + DB unique indexes) | Done |
| Drag-and-drop + accessible swap | Done |
| Substitutes (registered / guest) week-scoped | Done |
| Guest Golfers under Players | Done |
| Retroactive substitute + score ownership transfer + audit | Done (see limitations) |
| Weekly + full-season PDF (`pdf-lib`, letter) | Done |
| League notes/rules on season schedule | Done |
| Security: clubhouse isolation, capability checks, service_role RLS | Done |
| Season-long team points | Out of scope (relationships prepared) |

## 2. Changed files (high level)

- `supabase/migrations/20261216_league_scheduling_substitutes_guests.sql`
- `src/lib/schedule/*` (types, store, round-robin, duplicate prevention, tee adjust, PDFs, display names)
- `src/lib/guests/*`
- `src/components/manager-hub/leagues/league-schedule-panel.tsx`
- `src/components/manager-hub/guests/*`
- `src/components/manager-hub/partners/create-partnership-form.tsx`
- `src/app/dashboard/(hub)/leagues/schedule-actions.ts`
- `src/app/dashboard/(hub)/players/guest-actions.ts`
- `src/app/api/leagues/[id]/schedule/{weekly-pdf,season-pdf}/route.ts`
- League detail / players page wiring; `leagues.schedule_notes`
- Tests + `scripts/test-scheduling-gate.mjs` + PDF evidence scripts
- Docs: `docs/LEAGUE_SCHEDULING_SUBSTITUTES.md`, this package

## 3. Database migration summary

Additive only (`20261216_league_scheduling_substitutes_guests.sql`):

- `leagues.schedule_notes`
- `clubhouse_guest_golfers`
- `league_partnership_team_numbers` (stable season team numbers)
- `league_event_matchups` / `league_event_matchup_participants`
- `guest_golf_rounds`
- `league_schedule_corrections`
- Optional columns on `league_pairing_players`
- Unique indexes: one registered golfer / one guest / one sub-per-partnership per week
- RLS on; grants to `service_role` only

**Not applied to production.** Local / test DB only.

## 4. Security & RLS verification

- Mutations: `assertSameOriginMutation` + `leagues.manage` / verified manager
- Clubhouse scoping via `resolveClubhouseForManager`
- PDF routes authenticated + capability-checked
- Guest data clubhouse-scoped; no cross-clubhouse access path
- No Owner Portal / `faircard_admin` grants on new tables
- `ADMIN_DATA_MODE` unchanged; C0–C8 posture preserved
- Two-clubhouse isolation covered in `scripts/test-scheduling-gate.mjs`

## 5. Automated test results

- `npm test`: **152 pass / 0 fail**
- Schedule unit suite via gate: **25 pass / 0 fail**
- `scripts/test-scheduling-gate.mjs` (local `faircard_approve_ops_test`):  
  `guestCrossClubhouse`, `rlsGrants`, `duplicateConstraints` — **ok: true**

## 6. Regression

Gate script exercises Partners reset helpers, scheduling constraints, RLS/grants, and guest cross-clubhouse isolation against the local test DB. No production schedules, substitutes, or guest golfers were created.

## 7–13. Screenshots

| Artifact | Notes |
|---|---|
| `/opt/cursor/artifacts/schedule-ui-sections.html` (+ PNG if captured) | **Local layout fixture** — labeled as such; mirrors Hub controls |
| `/opt/cursor/artifacts/schedule-ui-weekly.png` | Fixture capture of weekly controls |
| Authenticated Hub screenshots | Require manager login on a running Hub against your env; not claimed as live Hub captures here |

## 14–15. Generated PDFs

| File | Purpose |
|---|---|
| `/opt/cursor/artifacts/schedule-pdfs/weekly-schedule.pdf` | Weekly tee sheet (`pdf-lib`) |
| `/opt/cursor/artifacts/schedule-pdfs/full-season-schedule.pdf` | Full-season grid + directory |

## 16. Historical scores / handicaps

- Retroactive substitute **transfers** `league_scorecards.golfer_id` (or moves totals to `guest_golf_rounds` for guests) and writes `league_schedule_corrections`.
- Playing handicap on the transferred card uses the round’s `handicap_snapshot` (not a blind “current handicap”).
- This path is separate from Live Scoring’s `applyScoreCorrection` trail. Finalized-result hole edits remain hard-blocked there until a full competition recalc exists; substitute ownership transfer does not reopen that gate.
- League scoring historically stamps **live** `faircard_handicap` onto `league_scorecards.playing_handicap` at save time (unlike tournaments, which freeze PH at start). Our substitute flow adds an explicit per-round snapshot on the matchup participant for the actual player.
- **Known limitation:** FairCard Handicap recalculation is driven by `golf_rounds` differentials (tournament finalize → `processEligibleTournamentHandicaps`). League scorecards are not mirrored into `golf_rounds`, so this update does **not** silently invent a full chronological handicap rewrite. Ownership and audit are correct; wiring league rounds into that engine is a deliberate follow-up.

## 17. Known limitations

1. Chronological FairCard Handicap recompute from league score transfers (architecture gap above).
2. Starting-hole per-event bulk field is league-level today; week settings cover date/time/interval/holes.
3. Tournament partnership scheduling intentionally out of scope.
4. Season-long team standings intentionally out of scope (stable team numbers ready).
5. Authenticated Manager Hub screenshots still need a signed-in manager session against your env; layout evidence currently includes labeled local fixtures plus generated PDFs.

## 18. Production deployment plan (awaiting your explicit approval)

1. Confirm backup / PITR healthy  
2. Apply migration to production Supabase  
3. Merge branch → `main`  
4. Deploy Manager Hub  
5. Smoke on FCG Test without creating prod schedules/subs/guests unless you ask  
6. Confirm seed golfers / leagues / scores unchanged  

## 19. Rollback plan

1. Redeploy previous Hub build (UI gone)  
2. Leave additive tables in place if any rows exist  
3. Do not drop guest/matchup/correction tables once historical rows exist  

---

**I will not migrate, merge, or deploy until you explicitly approve.**
