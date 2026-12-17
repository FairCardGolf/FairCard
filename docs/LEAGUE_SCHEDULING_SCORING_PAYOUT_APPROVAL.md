# League Scheduling, Tee Time Locks, Scoring & Payout — Approval Package

**Status:** Development complete for Phases A–D; staging migrations applied on isolated DB only.  
**Do not merge, deploy, or apply production database migrations until explicitly approved.**

---

## 1. Development branch and commit SHA

| Item | Value |
|------|-------|
| Branch | `cursor/scheduling-scoring-payout-02a8` |
| Tip SHA (at package time) | `061239c7442035dd30ffb9392e0aa9cf8c9ec06e` (use `git rev-parse origin/cursor/scheduling-scoring-payout-02a8` if the branch advanced) |
| Base / latest production `main` | `07e93891190c4f166246036081e9e222da43db12` |
| Usability feature commit preserved | `4a393615873e5f7172f05834c8508fc0f5a0bd43` |

Prior commits on this branch:

- `325143c` — Fix Auto Generate Entire Season rolling back after week one (Phase A)
- `ab957f9` — Add recurring partnership tee time locks (Phase B)
- Subsequent commit — Decimal payout handicaps, team payout engine, EOS distributions, payout PDFs, lock UI overrides, match-play rounding setting, simplified Payouts page (Phases C/D)

---

## 2. Latest production main SHA

`07e93891190c4f166246036081e9e222da43db12` — League Usability Workflow production deployment documentation on main (includes feature `4a39361`).

---

## 3. Auto Generate Entire Season — root cause

### Symptom (production Test 3)

- Week 1 showed three matchups after generation.
- Weeks 2–15 remained empty after “Auto Generate Entire Season.”
- Not a display-only / cache-only issue: the season write transaction did not persist later weeks.

### Root cause

Season generation builds **all** week revisions, then applies them in one atomic RPC (`faircard_apply_season_schedule_revisions`).

When regenerating a week that already had matchup participants (e.g. Week 1 after a prior weekly generate), the apply path **upserted new participant rows with new UUIDs before deleting old participants**. That violated the unique constraint on `(league_event_id, golfer_id)` for event participants.

The unique violation aborted the **entire** season transaction. Postgres rolled back all weeks. Depending on client/error surfacing and any prior non-transactional paths observed in testing, managers saw Week 1 content from an earlier successful weekly generate while the full-season save failed to land weeks 2+.

### Ruled out

| Hypothesis | Finding |
|------------|---------|
| Frontend only generating week 1 | Preview/engine produced multi-week revisions; save path was multi-week |
| Full Season Schedule retrieval bug | Empty weeks had no persisted matchups |
| Division scope wrongly clearing others | Separate issue path; not the Test 3 failure mode |
| Cache invalidation only | DB state matched UI |

### Fix

Migration `20261226_fix_apply_week_participant_replace_order.sql`: **delete existing participants for the week/scope before upserting replacements**, preserving atomic advisory locks and revision protection.

Also hardened:

- Season generate success messaging (do not claim full season success if `weeksWritten < weeksToGenerate`)
- Preview: eligible weeks, weeks to generate, teams, matchups, protected skips, conflicts
- Division-scoped generation must not rewrite other divisions
- Team selection empty → ensure league team numbers correctly (not “all clubhouse partnerships”)

### Verification class

- **Database / application-library:** staging repro of unique-violation → success after delete-first; multi-week matchup counts.
- **Browser:** Full Season Schedule refresh after generate (staging).

---

## 4. Scheduling fix explanation

1. Manager opens Schedule → Auto Generate Entire Season → preview confirm.
2. Engine builds round-robin matchups for every eligible week (respecting breaks, capacity, Front/Back alternate, locks, protected weeks).
3. Bulk revisions apply in one transaction with advisory locks.
4. Participant replace order: delete → upsert (no unique clash).
5. Pairings sync remains atomic with schedule revisions.
6. UI refreshes weekly + season views and reports actual `weeksWritten` / `matchupsWritten`.

---

## 5. Tee time lock architecture and behavior

### Data model

Table `league_tee_time_locks` (`20261227_league_tee_time_locks.sql`):

- Keys: `league_id`, optional `division_id`, **`league_team_id`**, `partnership_id` (clubhouse partnership)
- Position: `position_code` (`first` | `second` | `third` | `index` | `last`) + optional `position_index`
- Scope: `entire_season` | `remaining` | `selected_week` (+ `week_number`)
- `active` flag

No golfer names as FKs. Position-based (not wall-clock): if start time or interval changes, lock keeps slot index.

### Engine

`src/lib/schedule/tee-time-locks.ts`:

- `resolveLockSlotIndex`, `lockAppliesToWeek`, `detectTeeLockConflicts`, `applyTeeLocksToWeekMatchups`
- Integrated into week generate (`week-editor.ts`) and season generate (`store.ts`)
- Locked partnership stays in slot; **opponents rotate**; opponent is not locked
- Two locks same slot OK only when those teams play each other; otherwise conflict surfaced (no silent ignore)

### UI

- Compact **Tee Time Locks** button on Schedule → dialog (`tee-time-locks-dialog.tsx`)
- Lock icon beside locked partnerships
- Manual drag/swap: **Override this week only** / **Edit recurring lock** / **Cancel** (never silent lock removal)
- League clone option `tee_time_locks`

### Substitutes

Locks bind to `league_team_id` / partnership; substitutes do not change team identity or remove the lock.

---

## 6. Scoring and payout audit matrix

Classification key:

- **Full** = Fully implemented and verified (engine + tests and/or staging)
- **Impl+** = Implemented but not sufficiently verified end-to-end
- **Partial** = Partially implemented
- **Missing** = Not present
- **Wrong** = Implemented incorrectly (fix required)

| # | Requirement | Status | Sources / DB / tests | Notes |
|---|-------------|--------|----------------------|-------|
| 4.1 | Permanent golfer IDs | Full | `golfers.id` | Internal UUID |
| 4.2 | Public Player IDs | Full | player id columns / display | Not used as FKs for scoring |
| 4.3 | Clubhouse partnership IDs | Full | `clubhouse_partnerships` | |
| 4.4 | League team IDs | Full | `league_teams` | Stable across season |
| 4.5 | League / division / event / matchup / pairing IDs | Full | existing schema | |
| 4.6 | Schedule↔Pairings↔Scoring↔Points↔Payouts↔HCP history | Impl+ | atomic schedule sync; snapshots | Relationships by UUID |
| 4.7 | Names not relational keys | Full | | |
| 4.8 | Subs don’t change Team ID; actual golfers separate | Full | matchup participants | |
| 5.1 | Standard 10-pt combined net match play | Full | `points-engine.ts`, tests | Stroke index allocation, hole 1/0.5/0, overall net point |
| 5.2 | Additional hole points format optional | Full | `extra_hole_points_rule` | Separate from strokes_only default |
| 5.3 | Worked examples 0/7/9/11/18+ | Impl+ | unit tests | Extra-hole >18: stop if ambiguous — no invented rules |
| 5.4 | Index vs CH vs 9-hole PH vs match whole vs payout decimal | Full | `handicaps.ts`, lifecycle | Distinguishes paths |
| 5.5 | Configurable match-play rounding | Full | `match_play_handicap_rounding` | standard/floor/ceil; default standard |
| 5.6 | Freeze at Start Week | Full | snapshots + points freeze | |
| 6.1 | Config in Create/Edit League | Full | Prize Fund section on `league-form.tsx` | Fund, weeks, flights, place prizes, team scope |
| 6.2 | Fixed weekly budget from starting fund | Full | `fixedWeeklyBudgetDollars` | Floor division; remainder retained |
| 6.3 | Allocation % validation | Impl+ | team+indiv ≤ pot (dollars) | Not percentage-based |
| 7.1 | Cross-division weekly flights ~equal | Full | `assignHandicapFlights` | Deterministic by HCP then golfer id |
| 7.2 | Historical flight preserve | Full | `league_week_flights` | |
| 7.3 | Individual decimal net (41−7.84=33.16) | Full | `payout_playing_handicap` + `payout-precision.test.ts` | Uses gross − payout HCP |
| 8.1 | Team payouts by combined net | Full | `team-payouts.ts` + `weekly-team-payouts.ts` | Not match points |
| 8.2 | Persist/display live team payouts | Full | Panel calculate/finalize + `league_payout_records` | Follow-up after audit |
| 8.3 | Team prize → individual shares / sub attribution | Partial | rules exist for subs | Ambiguous recipient of team share with sub → **clarification needed** before inventing |
| 9.1 | Tied payouts combine & floor | Full | `splitTiedPrize` | |
| 9.2 | Whole-dollar floor always | Full | `wholeDollarsFloor` | |
| 10.1 | Payouts page results-first | Full | redesigned panel | Config → Edit League |
| 10.2 | Prize fund summary + week + tabs | Full | panel | |
| 10.3 | Fixed weekly budget tracking example $4000→$3214 | Impl+ | engine math | Staging browser fund walkthrough pending package screenshots |
| 10.4 | EOS remaining fund distribution | Full | `league_prize_fund_distributions` + UI | Audited, whole dollars |
| 11.1 | Consistent match assignments across systems | Impl+ | identity architecture | |
| 11.2 | Finalization guards / idempotent pot | Full | weekly-payouts optimistic lock | Missing scores ≠ zero |
| 12.1 | Points PDF weekly + season | Full | `pdf-points` + routes + tests | |
| 12.2 | Schedule PDFs | Full | existing | |
| 12.3 | Payout PDFs (individual / team / fund) | Full | `pdf-payouts` + routes + tests | Team PDF empty until team payout records exist |
| A | Auto Generate Entire Season | Full | Phase A fix + staging | |
| B | Tee time locks | Full | Phase B + UI overrides | |

---

## 7. Features that already existed and were preserved

- League Usability Workflow (`4a39361`): sidebar, divisions UX, Points redesign, schedule publish, removed league Pairings tab, partnership creation, exports
- Atomic schedule apply + revision + advisory locks
- Standard 10-point match engine + optional extra-hole-points
- Flight assignment + whole-dollar tied payouts
- Prize pot confirmation model
- C0–C8 security, RLS, clubhouse isolation, same-origin mutations
- Tournament functionality, Player IDs, handicap engine

---

## 8. Missing or incorrect features implemented in this branch

| Item | Change |
|------|--------|
| Season generate rollback | Delete-before-upsert participants |
| Tee time locks | Table, engine, dialog, clone option, lock icons, move override |
| Decimal payout HCP | `payout_playing_handicap` column + freeze path |
| Match-play rounding setting | `match_play_handicap_rounding` + form control |
| Team combined-net engine + Hub wire-up | `team-payouts.ts`, `weekly-team-payouts.ts` |
| Edit League prize fund config | Starting fund, payout weeks, flights, place prizes, team scope |
| Honor league handicap allowance at Start Week | Was hardcoded 100%; now `league.handicap_allowance_pct` |
| Retained leftovers ledger | `retained_cents` on prize pot |
| Payouts UI | Results/fund focused; EOS distribute; PDF links; team table |
| Payout PDFs | Individual, team, prize fund builders + API routes |
| EOS distributions | `league_prize_fund_distributions` |

---

## 9. Exact handicap precision and rounding behavior

| Value | How computed | Used for |
|-------|--------------|----------|
| FairCard / index | Golfer handicap snapshot at Start Week | Input |
| Unrounded course handicap | `Index × (Slope/113) + (CR − Par)` | Intermediate |
| Unrounded payout playing handicap | Unrounded CH × allowance%, kept to **2 decimal places** | Individual & team **payout nets** |
| Match-play playing handicap | `roundMatchPlayHandicap(payoutPH, method)` | Stroke allocation |
| Method | League setting: **standard** (default, `Math.round`), **floor**, or **ceil** | Configurable in Edit League |
| Frozen | Written to `league_event_handicap_snapshots` at Start Week; historical weeks not recalculated |

**Payout net example:** gross 41, payout HCP 7.84 → net **33.16** (not 41−8).

**Team example:** 41+39=80 gross; 7.84+5.25=13.09 HCP; net **66.91**.

---

## 10. Worked individual and team payout examples

### Individual

- Golfer: Nick Kellen  
- Gross: 41  
- Applicable payout handicap: 7.84  
- Net: 33.16  
- Ranked within weekly flight by net (ascending); prize from place table; whole-dollar floor.

### Team (combined net, not match points)

- A: 41 @ 7.84; B: 39 @ 5.25  
- Combined gross 80; combined HCP 13.09; combined net 66.91  
- Ranked by combined net within division (or league-wide if configured).

### Fixed weekly budget

- Season fund $4,000; 10 payout weeks → weekly budget **$400** (unchanged by leftovers).  
- Week 1 award $392 → retain $8; Week 2 award $394 → retain $6; remaining **$3,214**; Week 3 budget still $400.

---

## 11. Worked tied payout examples

- 2nd $10 + 3rd $9; two-way tie for 2nd → pool $19 → floor($19/2)=**$9** each; **$1** retained in season fund.  
- Same pattern for 3-way and larger ties; unpaid positions included in span rules via combined place prizes.

---

## 12. Staging application screenshots

**Pending explicit browser capture in verification pass.**  
Distinguish:

- Actual browser verification (Manager Hub against staging DB)
- Application-library tests (Node `tsx --test`)
- Database tests / SQL repros
- Fixture demonstrations

Do not treat unit-passing alone as browser-complete.

---

## 13. Full-season generation verification

Staging after Phase A fix: multi-week seasons (e.g. 18 weeks × expected matchups) persist and appear on Full Season Schedule after refresh.  
Expected pattern for 6 teams × 16 weeks: **48 matchups** when all weeks eligible.

---

## 14. Recurring tee time lock verification

Library tests cover position resolution, scope, first-slot lock with rotating opponents, and over-capacity conflicts.  
Browser: lock dialog create → generate → lock icon → start time change keeps position → move override prompts.

---

## 15. Payout report PDF verification

`pdf-payouts.test.ts` asserts generated bytes start with `%PDF` for:

- Weekly individual payouts  
- Weekly team payouts  
- Season prize fund summary  

API routes under `/api/leagues/[id]/payouts/…`. Actual Manager Hub download should be confirmed in staging browser.

---

## 16. Regression test results (application-library)

Key suites run green (22 tests in focused batch):

- `points-engine.test.ts`
- `payouts-engine.test.ts`
- `team-payouts.test.ts`
- `pdf-points.test.ts`
- `pdf-payouts.test.ts`
- `tee-time-locks.test.ts`

TypeScript `tsc --noEmit`: clean after panel ActionResult typing fix.

Full suite / production build: run before production approval request refresh.

---

## 17. End-to-end test results

Isolated staging DB used for migrations `20261226`–`20261228` only.  
Full Manager Hub E2E matrix (scheduling × locks × points × payouts × security) — execute as Phase E checklist before production approval; results to be appended here.

---

## 18. Security and concurrency

Preserved:

- Auth + capability checks on actions/routes  
- Same-origin mutation guards  
- RLS on prize pots / payouts  
- Service-role grants additive  
- Schedule advisory locks + revision  
- Prize pot optimistic concurrency on award / EOS distribute  
- Idempotent weekly payout keys  

No production env/DNS/ADMIN_DATA_MODE changes. No Player ID conversion. No historical handicap backfill executed.

---

## 19. Proposed database migrations (staging applied; **not** production)

| Migration | Purpose |
|-----------|---------|
| `20261226_fix_apply_week_participant_replace_order.sql` | Season generate participant replace order |
| `20261227_league_tee_time_locks.sql` | Tee time locks table |
| `20261228_payout_decimal_handicap_and_eos.sql` | `payout_playing_handicap`, `match_play_playing_handicap`, EOS distributions, match-play rounding column |

All additive / backward-compatible.

---

## 20. Read-only production compatibility assessment

- New columns nullable or defaulted → old app versions keep working.  
- New tables unused until new code paths call them.  
- RPC participant delete-first is behavior change required for correct season generate; must ship with app that expects it.  
- Existing leagues without locks/settings: defaults (no locks; standard rounding; payout HCP may fall back to rounded `playing_handicap` until next Start Week freeze).

---

## 21. Historical data preservation

- No rewrite of existing schedules or week counts on deploy alone.  
- Protected historical weeks remain non-editable via generation/locks.  
- Paid payout records not silently overwritten; EOS and weekly awards use insert/upsert with concurrency checks.  
- FCG Test production records not modified by this workstream.

---

## 22. Known limitations and unresolved business rules

1. **Team prize individual share when a substitute played** — existing attribution rules partially cover; if recipient of an individual share of a team prize is still ambiguous for a clubhouse, **stop and clarify** before hard-coding.  
2. **Live team payout finalization UI** — calculation engine + PDF exist; week-finalized team record persistence/display is thinner than individual path.  
3. **Place prizes / flight count on Payouts tab** — still passed as action parameters (40/30/20/10 × 4 flights) pending fuller Edit League allocation UI.  
4. **Browser screenshot pack** — not embedded in this document yet.  
5. **Additional-hole-points beyond defined rules** — no invented extensions.

---

## 23. Deployment sequence (after explicit approval only)

1. Backup production DB.  
2. Deploy app build from approved SHA.  
3. Apply migrations `20261226` → `20261227` → `20261228` in order.  
4. Smoke: season generate on staging clone of Test-like league; tee locks; Start Week freeze writes `payout_playing_handicap`; payout PDF download.  
5. Monitor schedule apply errors and prize pot concurrency messages.

---

## 24. Backup and rollback plan

- **App rollback:** redeploy previous production SHA (`07e9389` / prior). New UI routes become unused; old schedule RPC behavior only if migration `20261226` is reverted (prefer forward-fix if possible — delete-first is safer).  
- **DB:** migrations are additive; rollback = stop using new columns/tables (do not drop in emergency without backup restore).  
- **Data:** restore from pre-deploy backup if award/lock corruption suspected.  
- **Do not** auto-rewrite historical schedules during rollback.

---

## Evidence legend

| Claim type | Meaning |
|------------|---------|
| Application-library | Unit/integration tests in repo |
| Database | SQL / staging Postgres verification |
| Browser | Manager Hub UI against staging |
| Fixture | Synthetic examples / PDF byte checks |

---

*Prepared for FairCard Golf Manager Hub — Scheduling Fixes, Tee Time Locks, Scoring and Payout Audit. Awaiting explicit production approval.*
