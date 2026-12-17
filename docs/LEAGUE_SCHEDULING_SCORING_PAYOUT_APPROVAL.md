# League Scheduling, Tee Time Locks, Scoring & Payout — Final Predeployment Approval Package

**Status:** Staging Hub-module verification **PASS (43/43)**. Actual Manager Hub browser login + Full Season grid + authenticated PDF download verified on isolated staging.  
**Production deployment is NOT authorized.** Do not merge, deploy, or apply production migrations until you explicitly approve.

**Evidence classes (do not conflate):**

| Class | Meaning |
|-------|---------|
| **A. Hub application modules vs staging DB** | Same TypeScript paths the Manager Hub UI calls. Script: `scripts/hub-staging-predeploy-verification.ts` |
| **B. Actual Manager Hub browser** | Logged-in UI on staging-connected Next.js; screenshots under `/opt/cursor/artifacts/predeploy-verification/hub-*.png` |
| **C. Unit / engine tests** | Pure library tests (`npm test`) |
| **D. UI fixtures** | `/ui-fixtures/*` with `UI_FIXTURES=1` — layout only, **not** staging competition data |

This package does **not** claim production readiness: production backup / PITR status could not be verified from this environment.

---

## 1. Exact branch and commit SHA

| Item | Value |
|------|-------|
| Branch | `cursor/scheduling-scoring-payout-02a8` |
| Final verification package | `e16e9da54dce420460bd98a4f4700521357ef940` |
| Branch HEAD when package was pinned | `b28ca0cfc4eca104a27376fd3417b7e36eb02076` |
| Production `main` | `07e93891190c4f166246036081e9e222da43db12` |
| Usability feature preserved | `4a393615873e5f7172f05834c8508fc0f5a0bd43` |

---

## 2. Staging Hub-module verification (Class A) — 43 / 43 PASS

Artifact: `/opt/cursor/artifacts/predeploy-verification/predeploy-results.json`  
DB: `faircard_staging_preprod` only. Disposable `[PREDEPLOY]*` leagues. **No production FCG Test writes.**

### 2.1 Full season scheduling (6 teams × 16 weeks)

| Check | Result |
|-------|--------|
| Create league 16 weeks | PASS |
| Preview 16 weeks / 48 matchups | PASS |
| Save Auto Generate Entire Season | PASS `weeksWritten=16` `matchupsWritten=48` |
| DB: every week has 3 matchups; total 48 | PASS (`season-matchup-counts.txt`) |
| Pairings synchronized | PASS `pairings=48` `players=192` |
| Reload all 16 weeks still visible | PASS |
| Regenerate (participant unique constraint fix) | PASS still 48 matchups |

### 2.2 Multi-division isolation

| Check | Result |
|-------|--------|
| Generate East only | PASS 16 matchups |
| West untouched after East | PASS 0 |
| Generate West | PASS 16 |
| East unchanged after West | PASS still 16 |

Requires migrations **20261229** + **20261230**. Second-division generate currently needs pairings detached first so sync does not assign one `pairing_id` to two matchups (documented limitation).

### 2.3 Tee time locks

| Check | Result |
|-------|--------|
| Lock first tee entire season | PASS |
| First every week; opponents rotate | PASS (5 distinct opponents) |
| Lock last + generate | When first+last play each other in Week 1, engine **rejects with clear message** (expected) |
| Start time → 18:30; ordinal first lock retained | PASS |
| Substitute keeps lock | PASS |
| One-week override | PASS |
| Conflicting same-position locks | PASS clear message |

### 2.4 Scoring & payouts ($4000 / 10 weeks)

| Check | Result |
|-------|--------|
| Confirm pot → weekly **$400** | PASS |
| Multi-division schedule + substitute | PASS |
| Start Week freezes `payout_playing_handicap` | PASS (needs **20261230** RPC) |
| Sub handicap snapshot (actual golfer) | PASS |
| Scorecards + finalize | PASS |
| Individual flights (decimal nets) | PASS |
| Team combined-net payouts | PASS |
| Team prize → original partnership; sub $0 | PASS |
| Weekly budget remains $400 | PASS |
| Retained / remaining ledger | PASS |
| Duplicate finalize does not double-award | PASS |

### 2.5 Weekly combined results PDF (staging records)

| Check | Result |
|-------|--------|
| PDF from staging payout rows | PASS `week-1-staging-results.pdf` |
| Fund reconciles to DB | PASS |
| Decimal HCP / nets + partnership attribution | PASS |
| Unauthenticated download | **401 Unauthorized** |

Visual inspection: header, flights, team attribution, fund summary, footer Powered by FairCard Golf. US Letter 612×792.

---

## 3. Actual Manager Hub browser (Class B)

| Screenshot | Content |
|------------|---------|
| `hub-season-schedule.png` | Schedule tab; Weeks 1–16; Auto Generate / Tee Time Locks |
| `hub-full-season-grid.png` | Full Season Schedule **16 weeks × 3 slots** |
| `hub-tee-locks.png` | Tee Time Locks dialog |
| `hub-points.png` | Points East/West |
| `hub-payouts.png` | Payouts reporting page |
| `hub-weekly-results-downloaded.pdf` | Authenticated PDF download **HTTP 200** |

Class A covers the same `generateAndSaveSeasonSchedule` stack as the Auto Generate button. Browser confirmed the Full Season grid for a Class A–generated 16-week league and live PDF download.

---

## 4. Regression tests

| Suite | Result |
|-------|--------|
| `npm test` | **268 / 268** |
| `npx tsc --noEmit` | Clean |
| `npm run build` | Success |
| Staging security smoke | **11 / 11** |
| Hub predeploy verification | **43 / 43** |

---

## 5. Migration preflight (apply order)

1. `20261226_fix_apply_week_participant_replace_order.sql` — participant delete-before-upsert; division-scoped slot offset  
2. `20261227_league_tee_time_locks.sql` — `league_tee_time_locks`  
3. `20261228_payout_decimal_handicap_and_eos.sql` — decimal HCP columns, EOS distributions, pot config; **one-time copy** `playing_handicap` → `match_play_playing_handicap` (not historical recalculation / Player ID change)  
4. `20261229_matchup_slot_unique_per_division.sql` — slot unique per division  
5. `20261230_start_week_decimal_hcp_and_pairing_div_unique.sql` — pairing group unique per division; Start Week RPC writes payout decimals  

After apply: reload PostgREST schema. New tables: revoke public; service_role grants.

**Compatibility:** Additive vs current production app until new code ships. Ship app with 20261226 together; ship 20261229/30 with multi-div + decimal freeze. Existing IDs and historical scorecards unchanged.

---

## 6. Production backup / PITR

**Not verified in this environment.** No production backup console access from this agent.

Before approving production migrations, confirm recent backup and/or PITR window, restore procedure, and owner. Until then, **do not claim production readiness.**

---

## 7. Deployment sequence (only after explicit approval)

1. Confirm backup / PITR.  
2. Deploy approved app SHA.  
3. Apply 20261226 → 20261230.  
4. Reload PostgREST schema.  
5. Smoke: 6×16 generate; tee lock; Start Week decimals; sub team prize attribution; authenticated PDF; unauth 401.

---

## 8. Rollback

- **App:** Redeploy previous production SHA.  
- **DB:** Prefer leave additive objects; restore from backup/PITR if needed.  
- **Forward-fix:** Fix on staging; re-run `hub-staging-predeploy-verification.ts` + Hub browser smoke.

---

## 9. Remaining limitations

1. Production backup/PITR not confirmed here.  
2. Multi-div second generate may need pairings detached first.  
3. First+last locks conflict on weeks those teams play each other (clear error).  
4. Browser Auto Generate click for a fresh 16-week league not re-driven this session (Class A + Full Season grid cover persistence).  
5. No production FCG Test changes; no historical handicap backfill; no Player ID / DNS / Owner Portal changes.

---

## 10. FairCard money boundary

FairCard calculates and reports allocations only. The clubhouse holds and distributes money. Remaining fund = calculated unallocated, not a bank balance.

---

*Awaiting your explicit approval before any production merge, deploy, or migration.*
