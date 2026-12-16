# Combined Deployment Approval Package  
## League Scheduling + Central Handicap Engine + Handicaps Page

**Branch:** `cursor/league-scheduling-substitutes-pdf-02a8`  
**Status:** Development complete for review. **Not merged. Not production-migrated. No production backfill. Not deployed.**

Supporting docs: `docs/LEAGUE_SCHEDULING_SUBSTITUTES.md`, `docs/CENTRAL_HANDICAP_ENGINE.md`

---

## 1. Implementation summary

### Scheduling (prior + retained)
Create Partners reset · Weekly/Full-season schedule · Generate · PDF/Print · Bulk week settings · Tee cascade · Round-robin · Duplicate prevention · DnD/swap · Substitutes · Guests · League notes

### Handicap integration (this update)
| Area | Status |
|---|---|
| Central engine (`src/lib/handicaps/engine.ts`) | Done — shared recalculation; methodology unchanged |
| League week Start / Finalize + HCP freeze | Done |
| First score atomically starts week | Done |
| League scorecards → `golf_rounds` (unique `league_scorecard_id`) | Done |
| Scoring uses locked playing handicap | Done |
| Tournament finalize still uses shared engine | Done |
| Tournament-wide frozen index (existing) retained | Done |
| `rounds_played` synced from `golf_rounds` | Done |
| Manual adjustment (append-only; locks untouched) | Done |
| Handicaps sidebar + page (tabs, summary, exports) | Done |
| Guest handicaps section (reuses guest tables) | Done |
| Processing issues + PDF/CSV export | Done |
| Season-long team points | Out of scope |

---

## 2. Changed files (high level)

**Migrations**
- `supabase/migrations/20261216_league_scheduling_substitutes_guests.sql`
- `supabase/migrations/20261216_central_handicap_engine.sql`

**Handicap**
- `src/lib/handicaps/{engine,league-lifecycle,league-processing,hub-store}.ts` + tests
- `src/app/dashboard/(hub)/handicaps/{page,actions}.tsx`
- `src/components/manager-hub/handicaps/handicaps-page.tsx`
- `src/app/api/handicaps/export/route.ts`
- `src/components/manager-hub/hub-sidebar.tsx` (Handicaps below Partners)
- League scoring + tournament handicap-processing wired to central engine
- Schedule panel: Start Week / Finalize Week

**Scheduling** (unchanged intent): schedule lib, guests, PDFs, partners reset, etc.

---

## 3. Database migration summary

### Scheduling migration
Guests, matchups, participants, team numbers, corrections, `schedule_notes`, duplicate unique indexes.

### Central handicap migration
- `golf_rounds.league_scorecard_id` (+ unique active), void/supersede fields, frozen/playing HCP columns
- `league_scorecards` eligibility + `handicap_process_status`
- `league_events` competition_phase / started / finalized / process status
- `league_event_handicap_snapshots`
- `tournament_round_handicap_snapshots` (multi-tee ready)
- Extended `handicap_history.source` values + related FKs
- RLS on; `service_role` grants only

**Neither migration applied to production.**

---

## 4–12. Architecture notes

See `docs/CENTRAL_HANDICAP_ENGINE.md` for:
- Central calculation architecture  
- League start/finalize workflow  
- Tournament-wide lock  
- Manual adjustment policy  
- Retry / idempotency  
- Backfill plan (approval required separately)

**Multi-day tournaments:** Frozen **index** is tournament-wide on start (existing). Eligible rounds process only after entire tournament finalize. Per-round different-course PH snapshots table added; full multi-tee population is partial (documented limitation).

---

## 13–27. Visual evidence

| Artifact | Kind |
|---|---|
| `/opt/cursor/artifacts/handicaps-ui-fixture.png` | **Local layout fixture** (sidebar Handicaps + dashboard) |
| `/opt/cursor/artifacts/schedule-ui-sections.png` | Local schedule UI fixture |
| Authenticated Hub screenshots | Require manager login on your env — not claimed as live Hub captures |

---

## 28–32. Downloadable evidence

| File | Kind |
|---|---|
| `/opt/cursor/artifacts/weekly-schedule.pdf` | Real `pdf-lib` weekly layout sample |
| `/opt/cursor/artifacts/full-season-schedule.pdf` | Real `pdf-lib` season layout sample |
| `/opt/cursor/artifacts/handicap-exports/registered-handicaps.pdf` | Fixture export sample |
| `/opt/cursor/artifacts/handicap-exports/registered-handicaps.csv` | Fixture CSV |
| `/opt/cursor/artifacts/handicap-exports/guest-handicaps.csv` | Fixture guest CSV |

Live export routes: `/api/handicaps/export?format=pdf|csv` (+ `&guests=1`) — authorized with `handicaps.approve`.

---

## 33–36. Verification examples (implemented behavior)

- League start freezes snapshots; scoring refuses live HCP after start  
- Finalize inserts `golf_rounds` once per scorecard; retry skips duplicates  
- Tournament finalize still path-compatible via shared engine  
- Manual adjust updates current HCP + history; active locks unchanged  
- Guests never enter `golf_rounds`  

Full chronological substitute recompute after finalize: ownership transfer + void/recreate via processor retry (see known limitations).

---

## 37–40. Tests & security

- `npm test`: **159 pass / 0 fail** (includes central methodology + lifecycle contracts + prior scheduling tests)  
- Local scheduling gate (DB): RLS/grants/duplicate indexes / guest isolation — previously **ok** on `faircard_approve_ops_test`  
- Cross-clubhouse: guests/schedules/handicaps scoped by `clubhouse_id` + capability checks  
- Export routes: session + `handicaps.approve`  
- `ADMIN_DATA_MODE` / Owner Portal / C0–C8 unchanged  

---

## 41. Read-only production backfill assessment

**Not run.** Plan: inventory completed league scorecards → ratings/eligibility → dry-run golf_rounds + HCP deltas → backup → insert missing → chronological recompute → **do not** rewrite historical nets by default. Separate explicit approval required.

---

## 42. Known limitations

1. Tournament multi-tee per-round PH snapshot table ready; population beyond tournament-level tee is partial.  
2. Handicaps page golfer detail graph is summarized (history table + adjust live); expand interactive graph filters as polish if desired.  
3. Post-finalize retroactive sub: ownership transfer + audit done; full HCP rewrite uses void + processor retry — exercise carefully in staging.  
4. Authenticated Hub screenshots need your login environment.  
5. No season-long team points (by design).

---

## 43–46. Production plans (awaiting explicit approval)

1. Confirm backup / PITR  
2. Apply **both** additive migrations (scheduling, then central handicap)  
3. Optional: approved dry-run then backfill  
4. Merge branch → `main`  
5. Deploy Hub  
6. Smoke: Handicaps nav, Start/Finalize Week on a **non-prod** or approved test league, PDF exports, Partners reset — without creating unwanted prod schedules/subs/guests unless asked  

**Rollback:** Redeploy previous Hub build; leave additive tables in place if rows exist; do not drop guest/matchup/snapshot/correction tables once historical.

---

**I will not migrate, backfill, merge, or deploy until you explicitly approve.**
