# League Management Expansion — Production Approval Package

**Branch:** `cursor/league-management-expansion-02a8`  
**Base:** production `main`  
**Status:** Implementation + final preflight complete. See `docs/LEAGUE_MANAGEMENT_EXPANSION_PREFLIGHT.md`. **No production merge / deploy / migration until explicit approval.**

---

## 1. Implementation summary (Phases A–E)

| Phase | Scope | Status |
|---|---|---|
| **A** | Course sides (static + alternating), week overrides, side-specific ratings at Start Week, Schedule UX (Auto Generate, Edit, Add/Insert/Remove tee times, Keep/Shift, DnD, Save/Cancel, protected weeks) | **Production-ready** (code + staging migrations `20261219`) |
| **B** | Optional divisions, league team UUIDs, division-scoped assignments, per-division archive/restore with active-work guards | **Production-ready** (`20261220` + archive guards) |
| **C** | Combined-team match points engine, Mode A/B rules, freeze at Start Week, persist on Finalize Week, standings aggregation | **Production-ready** (`20261221` + `20261222`; wired into finalize) |
| **D** | Prize pot confirmation, weekly individual flights, eligibility defaults + config, whole-dollar floor, calculated/approved/paid statuses, overspend guards | **Production-ready** (engines + Hub panels + finalize payout path; **no payment transfers**) |
| **E** | Full Clone League 5-step wizard (atomic create + cascade rollback), league archive/restore/delete, collapsible Hub sidebar | **Production-ready** (wizard replaces settings-only duplicate) |

**Clear distinction**

| Feature | Classification |
|---|---|
| Points engine + finalize persistence + standings load | Integrated competition workflow |
| Points tab calculation preview | Preview helper (same engine; does not write until finalize) |
| Payout engine + weekly finalize + prize pot | Integrated competition workflow |
| Payout sample placeholder lines before “Preview from scores” | UI placeholder only |
| Clone League wizard | Full workflow (not draft-settings copy) |
| `duplicateLeagueForManager` | Legacy settings copy remains for internal use; Hub menu routes to wizard |

---

## 2. Completed business-rule decisions

### Handicap difference > 9

| Mode | Rule | Default |
|---|---|---|
| **Mode A — Standard Match Points** | All strokes by stroke-index (stacking allowed). Each hole = 1 point (ties 0.5). +1 overall for lowest combined net. Nine-hole match = 10 points. | **Yes (default)** |
| **Mode B — Additional Hole Points** | Same strokes as Mode A, plus N = (diff − 9) hardest holes use a 2-point pool. Opt-in only; never auto-enabled for existing leagues. | No |

Configuration freezes into `league_events.points_settings_snapshot` at **Start Week**. Historical points are never silently recalculated when live settings change.

### Individual flight eligibility (defaults)

- Enrolled league golfers: eligible  
- Enrolled registered substitutes: eligible once per parent league week (actual golfer id)  
- Unenrolled registered substitutes: **excluded** (configurable)  
- Temporary guests: **excluded** (configurable)  
- Substitutes still contribute to original team matchups  
- Flight placement uses actual golfer’s frozen handicap  
- Absent golfer never receives substitute scores or individual payouts  
- Deduped across divisions by actual golfer id  

### Division archive

- Archives one division without archiving parent/siblings  
- Retains teams, assignments, schedules, matchups, scorecards, points, standings, handicaps, payouts  
- Excluded from new schedule generation / new competition assignment  
- Blocked while week(s) in progress or unresolved calculated/approved payouts  
- Restorable when name unique  
- Parent league archive preserves all divisions and history  

### Clone League

- Full 5-step wizard; Draft status; new IDs + permanent join code  
- Never copies scores, locks, points, standings, guests, temps, payouts, finalizations  
- Prize pot must be confirmed for the new season (balances never copied)  
- Atomic: failure deletes the new league cascade; source unchanged  

---

## 3. Worked examples

### Mode A (diff 11)

Combined PH 18 vs 7 → difference 11. Strokes: SI1–SI9 get 1; SI1–SI2 get a second. Point pool every hole = 1. +1 overall. Total available = 10.

### Mode B (diff 11 → N=2)

Same strokes as Mode A. SI1 and SI2 pools = 2 (win 2 / tie 1 each); SI3–SI9 = 1; +1 overall.

### Payout (whole dollars)

Weekly budget $200, two flights, places [$100, $50]. Winner $100, second $50. If only one scorer in a flight, unallocated remainder stays in the pot. Re-finalize uses unique `payout_key` (no duplicate award). Optimistic `awarded_cents` concurrency check blocks overspend races.

---

## 4. Proposed migrations (staging applied; production pending approval)

| Migration | Contents |
|---|---|
| `20261219_league_course_side_alternate.sql` | `course_side_mode`, `alternate_start_side`, event/snapshot side columns |
| `20261220_league_divisions.sql` | Divisions, league_teams, division_id FKs, atomic RPC division scope |
| `20261221_league_points_payouts.sql` | points settings/results, prize pots, payout records, week flights + RLS enable |
| `20261222_league_clone_points_freeze_eligibility.sql` | `points_settings_snapshot`, flight eligibility columns, Mode A default, pot confirmation columns |

**Staging:** all four applied to `faircard_staging_preprod`.  
**Production:** not applied.

---

## 5. Security & transaction posture

Preserved:

- `faircard_apply_*` / publish / start / finalize transactional RPCs  
- `pg_advisory_xact_lock` + `schedule_revision`  
- Same-origin mutation checks on Hub actions  
- Cross-clubhouse scoping via manager clubhouse resolution  
- Idempotent `result_key` / `payout_key`  
- Clone cascade rollback on failure  
- No sequential PostgREST schedule sync reintroduced  

Do **not** modify: production FCG Test records, Player ID conversion, handicap backfill, env/DNS/`ADMIN_DATA_MODE`/Owner Portal.

---

## 6. Deployment sequence (when approved)

1. Backup production DB  
2. Apply migrations in order: 20261219 → 20261220 → 20261221 → 20261222  
3. Deploy Hub build from this branch  
4. Smoke: create league, divisions off (legacy), Schedule Auto Generate, Start/Finalize  
5. Smoke: divisions on + clone wizard  
6. Monitor finalize + payout upserts  

### Backup / recovery

- Pre-migration snapshot of production  
- Migration SQL is additive (nullable columns / new tables); reverse by dropping new objects only after confirming no dependent app deploy  

### Application rollback

- Redeploy previous Hub build  
- New tables unused by old build remain inert  
- Do not drop columns while any Hub build reading them is live  

---

## 7. Remaining limitations

- Combined payouts gate on parent-event finalize (shared week row); per-division competition_phase is not separate rows today  
- Guest individual payouts remain unsupported even when the toggle is on (no guest payout identity)  
- Mode B math is implemented as documented N=(diff−9); change requires explicit product sign-off  
- Historical leagues without points/payouts continue unchanged until configured  
- Sidebar / mobile UX covered by existing Hub chrome; expansion E2E script focuses on competition data path  

---

## 8. Staging E2E / screenshots / CI

### Application E2E (staging `faircard_staging_preprod`)

Script: `scripts/hub-staging-e2e-league-expansion.ts`  
Artifact: `/opt/cursor/artifacts/league-expansion-e2e-results.json`

**Result: 23 / 23 passed** (suffix `d75b2056`)

| Step | Result |
|---|---|
| Create parent league (alternating Front/Back) | Pass |
| Enable + create 3 divisions | Pass |
| Enroll 12 golfers / 6 partnerships / division assign | Pass |
| Points Mode A saved | Pass |
| Prize pot confirmed ($2000 / $200 weekly) | Pass |
| Auto-generate week 1 (3 matchups) + sync/publish | Pass |
| Start Week freeze (12 snaps + points snapshot) | Pass |
| Archive blocked while in progress | Pass |
| Enter/approve scores (12 cards) | Pass |
| Finalize → match points (3 rows) | Pass |
| Division standings load | Pass |
| Payout preview + finalize ($150; pot $1850) | Pass |
| Duplicate payout finalize (no overspend) | Pass |
| Clone league (Draft, new join code; no scores) | Pass |
| Archive + restore division after finalize | Pass |
| Cross-clubhouse isolation | Pass |

Security/concurrency smoke (`scripts/hub-staging-security-concurrency-smoke.ts`): **11 / 11 passed** (RPC presence, RLS, clone rollback, payout gate, schedule_revision).

Staging migrations applied: `20261219`–`20261224` (includes service_role grants + apply-week ambiguity fix).

Unit tests: points / payouts / flights / divisions / course-sides — passing.  
TypeScript: `tsc --noEmit` clean.  
Production build: `npm run build` succeeded on this branch.

### Screenshots (staging Hub UI)

Captured from Manager Hub on staging at `/opt/cursor/artifacts/league-expansion/`:

| File | Content |
|---|---|
| `hub-leagues-list.png` | Leagues list including `[E2E-EXP]` leagues |
| `hub-league-detail.png` | League overview + tabs (Divisions/Schedule/Points/Payouts) |
| `hub-divisions.png` | Three divisions (A/B/C Flights) |
| `hub-schedule.png` | Week 1 Front 9 with Edit Schedule + Auto Generate |
| `hub-points.png` | Mode A/B rules + eligibility + calculation preview |
| `hub-payouts.png` | Prize pot + weekly flights finalize controls |
| `hub-clone-wizard.png` | Clone League wizard Step 1 of 5 |

Core competition data path is also verified by the application-level E2E above (same Hub libraries the UI calls).

---

## 9. Explicit holds

- **No merge**  
- **No production deploy**  
- **No production migration apply**  
until you explicitly approve.
