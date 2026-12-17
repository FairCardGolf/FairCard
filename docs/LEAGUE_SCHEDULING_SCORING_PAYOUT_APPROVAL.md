# League Scheduling, Tee Time Locks, Scoring & Payout — Approval Package

**Status:** Development complete for Phases A–E on staging; awaiting explicit production approval.  
**Do not merge, deploy, or apply production database migrations until explicitly approved.**

---

## 1. Development branch and commit SHA

| Item | Value |
|------|-------|
| Branch | `cursor/scheduling-scoring-payout-02a8` |
| Tip SHA | Resolve with `git rev-parse origin/cursor/scheduling-scoring-payout-02a8` (includes team-prize attribution + weekly results PDF after `594d2af`) |
| Base / latest production `main` | `07e93891190c4f166246036081e9e222da43db12` |
| Usability feature commit preserved | `4a393615873e5f7172f05834c8508fc0f5a0bd43` |

Key commits:

- `325143c` — Auto Generate Entire Season fix (Phase A)
- `ab957f9` — Recurring tee time locks (Phase B)
- `23ebb5e` / `061239c` — Decimal payouts, EOS, Edit League pot, team payouts wire-up
- Follow-up tip — Team prize attribution rule + combined weekly results PDF + no-payment clarification

---

## 2. Latest production main SHA

`07e93891190c4f166246036081e9e222da43db12`

---

## 3. Auto Generate Entire Season — root cause

Regenerating Week 1 **upserted new participant UUIDs before deleting** existing participants → unique `(league_event_id, golfer_id)` violation → **full season transaction rolled back**. Managers saw Week 1 from an earlier weekly generate while Weeks 2+ never persisted.

**Not** a display-only / cache-only bug.

---

## 4. Scheduling fix

Migration `20261226_fix_apply_week_participant_replace_order.sql`: delete in-scope participants **before** upsert. Atomic RPC, advisory locks, and revision protection preserved. Preview + success messaging report actual `weeksWritten` / `matchupsWritten`.

**Library verification:** `generateSeasonMatchups` for 6 partnerships × 16 weeks → **48 matchups** (3 per week).

---

## 5. Tee time lock architecture

- Table `league_tee_time_locks` keyed by `league_team_id` + `partnership_id` (not names)
- Position-based (`first`/`last`/index); survives start-time/interval changes
- Applied on week + season generate; opponents rotate; lock icons + move override dialog
- Clone option for locks
- Substitutes do **not** clear the lock (team identity unchanged)

---

## 6. Scoring and payout audit matrix (updated)

| Requirement | Status | Notes |
|-------------|--------|-------|
| Permanent identities (golfer / player / partnership / team / league / division / event / matchup / pairing) | Full | UUID FKs; names display-only |
| Standard 10-pt match play | Full | Engine + tests + staging preflight |
| Optional additional hole points | Full | Separate opt-in |
| Decimal payout HCP vs match-play whole number | Full | `payout_playing_handicap`; configurable rounding; allowance from league |
| Fixed weekly budget floor($fund/weeks) | Full | Edit League preview |
| Flights ~equal, cross-division individual | Full | |
| Team payouts by combined net | Full | Not match points |
| **Team prize → original partnership only** | Full | Nick/Tony keep $40; Frank sub gets $0; display $20/$20; **not configurable** |
| Ties + whole-dollar floor + retained leftovers | Full | `retained_cents` |
| FairCard does **not** process money | Full | Calculated allocations only; no pay-marking required |
| EOS allocation records | Full | Audited calculations; clubhouse pays |
| Combined weekly results PDF | Full | Flights + all division teams + fund summary |
| Points/schedule PDFs | Full | Preserved |
| Season generate + tee locks | Full | |

**Still open (non-blocking):** Hub paid-reconciliation workflow for correcting already-paid records; browser live-hub screenshot pack against authenticated staging Manager Hub (fixture + PDF artifacts included below).

---

## 7. Features preserved

Usability workflow (`4a39361`), atomic schedule sync, 10-pt + Mode B points, flights, whole-dollar ties, C0–C8 security, tournaments, Player IDs, handicap engine, historical protection, duplicate finalization prevention.

---

## 8. Implemented in this branch (including latest follow-up)

| Item | Detail |
|------|--------|
| Season generate fix | Delete-before-upsert participants |
| Tee time locks | Engine + UI + overrides |
| Decimal payout handicaps | Snapshot + ranking |
| Edit League prize fund | Fund, weeks, flights, places, team scope |
| Team combined-net payouts | Calculate/finalize + Team ID ledger |
| **Team prize attribution** | Always original partnership; display 50/50; subs $0; no double-count |
| Retained ledger | `retained_cents` |
| Simplified Payouts page | Results/reporting; no payment admin |
| **Weekly combined results PDF** | One download for managers to hand out prize money offline |
| No payment rails | Explicit copy; no mark-as-paid gate |

---

## 9. Handicap precision

| Value | Use |
|-------|-----|
| Index (frozen at Start Week) | Input |
| Unrounded CH / payout PH (2 decimals) | Individual & team **payout nets** |
| Match-play PH (`standard`/`floor`/`ceil`) | Stroke allocation |
| Allowance | `league.handicap_allowance_pct` |

Example: 41 − 7.84 = **33.16**. Team: 80 − 13.09 = **66.91**.

---

## 10–11. Worked payout / tie examples

- Individual: Nick 41 @ 7.84 → 33.16  
- Team with sub: Frank plays for Tony; ranking uses Frank’s score/HCP; **$40 team prize → Nick $20 + Tony $20** (display); Frank $0; single Team ID ledger row (no double deduction)  
- Tie: 2nd $10 + 3rd $9 → $19 / 2 → **$9** each, $1 retained  
- Fund: $4000 / 10 weeks → weekly **$400**; awards $392 then $394 → remaining **$3214**; Week 3 still $400

---

## 12. Staging / artifact screenshots

| Artifact | Type | Path |
|----------|------|------|
| Weekly results PDF (sample) | Generated PDF | `/opt/cursor/artifacts/week-1-league-results-sample.pdf` |
| PDF text extract / preview | Visual inspection | `/opt/cursor/artifacts/week-1-league-results-sample.png` |
| PDF plain text | Extract | `/opt/cursor/artifacts/week-1-league-results-sample.txt` |
| Schedule UI fixture | Browser fixture | `/opt/cursor/artifacts/schedule-fixture.png` (when captured) |
| Dashboard / scoring fixtures | Browser fixture | `/opt/cursor/artifacts/dashboard-fixture.png`, `scoring-fixture.png` |

**Evidence classes:** application-library tests; staging DB scripts; generated PDF inspection; UI fixtures (gated `UI_FIXTURES=1`). Live authenticated Manager Hub browser pack may be attached separately if fixture capture completes.

PDF visual inspection confirms: clubhouse/league/week header; flight rows with decimal HCP/net; team row with **Sub: Frank substituted for Tony** and **Attribution: Nick $20; Tony $20**; prize fund summary; footer **Powered by FairCard Golf**; note that FairCard only calculates allocations.

---

## 13. Full-season generation verification

- Engine: 6 teams × 16 weeks → 48 matchups (PASS)  
- Staging: participant replace-order migration applied; security smoke schedule revision preserved  
- Browser Full Season Schedule: use staging Manager Hub after deploy approval

---

## 14. Tee time lock verification

Unit tests: position resolution, scope, first-slot lock with rotating opponents, over-capacity conflicts. Manual override UX: override this week / edit lock / cancel.

---

## 15. Payout PDF verification

- Unit tests assert `%PDF` magic for individual, team, fund, and **combined weekly results** builders  
- Sample combined PDF inspected (text extract above)  
- Route: `GET /api/leagues/[id]/payouts/weekly-results-pdf?eventId=…`

---

## 16. Regression test results

| Check | Result |
|-------|--------|
| `npm test` (full unit suite) | **268/268 pass** |
| `npx tsc --noEmit` | Clean |
| `npm run build` | Success (includes payout PDF routes) |
| Staging security/concurrency smoke | **11/11 pass** (after PostgREST schema reload for new pot columns) |
| Staging points/payouts preflight | Core points/payout/fund cases **PASS** ($4000→$400, leftovers retained, Mode A/B, flights); unrelated clone end-date script error at end |

---

## 17. End-to-end / staging

- Isolated DB: `faircard_staging_preprod` only  
- Migrations `20261226`–`20261228` applied on staging  
- No production FCG Test writes  
- No historical handicap backfill; no Player ID conversion  

---

## 18. Security and concurrency

Auth/capability checks, same-origin mutations, RLS, schedule advisory locks/revisions, optimistic prize-pot updates, idempotent `payout_key`s preserved.

---

## 19. Proposed database migrations (staging only until approved)

| Migration | Purpose |
|-----------|---------|
| `20261226_fix_apply_week_participant_replace_order.sql` | Season generate participant order |
| `20261227_league_tee_time_locks.sql` | Tee locks |
| `20261228_payout_decimal_handicap_and_eos.sql` | Decimal HCP columns, EOS distributions, rounding setting, `retained_cents`, pot config columns |

Additive / backward-compatible. After applying on a Supabase-backed environment, run `NOTIFY pgrst, 'reload schema';` (or dashboard schema reload) so PostgREST sees new columns.

---

## 20. Read-only production compatibility

New columns defaulted/nullable; new tables unused until new code paths run. Season generate fix requires shipping app + `20261226` together. Existing leagues without locks/settings keep defaults. Until next Start Week, payout HCP may fall back to rounded `playing_handicap`.

---

## 21. Historical data preservation

No automatic schedule rewrite; protected weeks respected; paid/calculated records not silently overwritten; FCG Test production untouched.

---

## 22. Known limitations

1. Authenticated live Hub screenshot pack may still be incomplete if only fixtures/PDF artifacts are attached.  
2. Paid-history correction Hub workflow remains documented, not a full manager UI.  
3. Allocations are **dollars**, not percentage validators beyond team+indiv ≤ pot.

---

## 23. Deployment sequence (after explicit approval)

1. Backup production DB.  
2. Deploy approved app SHA.  
3. Apply `20261226` → `20261227` → `20261228`.  
4. Reload PostgREST schema cache.  
5. Smoke: season generate; tee locks; Start Week writes `payout_playing_handicap`; weekly results PDF download; team prize with substitute shows original partnership attribution.

---

## 24. Backup and rollback

- App: redeploy previous production SHA.  
- DB: additive; prefer leave tables/columns in place. Restore from backup if needed.  
- Do not drop migrations casually; do not rewrite historical schedules during rollback.

---

## FairCard money boundary (confirmed)

FairCard calculates and reports prize **allocations**. The golf course collects fees, holds the fund, and pays winners (cash/check/etc.). Managers are **not** required to mark golfers paid to complete a week. Remaining fund in the Hub is **calculated unallocated** money, not a bank balance.

---

*Awaiting explicit production approval before merge/deploy/migrations.*
