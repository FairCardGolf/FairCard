# League Scheduling, Scoring & Payout — Production Deployment Report

**Date:** 2026-12-18  
**Status:** **DEPLOYED — production migrations applied; Hub production deployment READY.**

---

## Approved targets

| Item | Value |
|------|-------|
| Branch merged | `cursor/scheduling-scoring-payout-02a8` |
| Approved feature commit | `893cdf0926c2d6060fc67805c2a32ec1c3c62f5c` |
| Verification package | `67c5a1cec2d475c0c8088146712adaa78712c5d0` |
| Backup verification report (pre-merge tip) | `350271480b768ba7838f69f0ff034ef7c51f8d4b` |
| Production `main` before merge | `07e93891190c4f166246036081e9e222da43db12` |
| **Final production `main` SHA** | **`350271480b768ba7838f69f0ff034ef7c51f8d4b`** |
| Supabase project | `sbvhjfjrthnopnlagrkf` (**ACTIVE_HEALTHY**) |
| PITR | **Not enabled** (not purchased) |

Compatibility check before cutover: merge-base with `origin/main` = `07e9389`; **0 commits behind**. Fast-forward merge performed.

---

## 1. Backup gate (accepted for this release)

| Item | Result |
|------|--------|
| Supabase scheduled physical backups | Active (your confirmation) |
| Latest scheduled physical backup | **2026-12-18 05:09:05 UTC** (accepted as primary recovery point) |
| Fresh logical dump | Created **2026-12-18T13:11:57Z**, integrity + isolated restore **PASS** |
| Permanent local retention of logical dump | **Waived** by you for this release |
| Intervening material production writes since dump | **None detected** (fingerprints matched dump counts) |
| PITR purchased/enabled | **No** |

---

## 2. Predeployment checks

| Check | Result |
|-------|--------|
| `npm test` | **270 / 270** |
| `npx tsc --noEmit` | Clean |
| Prior staging Hub predeploy E2E | **46 / 46** (unchanged; not re-run at cutover) |
| Prior staging security smoke | **11 / 11** |
| Production DB health | **ACTIVE_HEALTHY**; primary writable |
| Migration head before apply | `20261217194647` / `fix_apply_week_slot_renumber` |

### Predeployment fingerprints (read-only)

| Table | Count |
|-------|------:|
| leagues | 4 |
| golfers | 40 |
| league_events | 45 |
| league_memberships | 73 |
| league_pairings | 9 |
| league_event_matchups | 3 |
| league_event_matchup_participants | 12 |
| golf_rounds | 476 |
| league_divisions | 3 |
| league_teams | 6 |
| tournaments | 1 |
| managers | 1 |
| clubhouses | 1 |
| admin_users | 1 |
| league_event_handicap_snapshots | 0 |

Matched the verified logical dump fingerprints for core historical tables. Artifact: `/opt/cursor/artifacts/prod-deploy-20261218/predeploy-fingerprints.json`.

---

## 3. Applied production migrations

Applied via Supabase MCP `apply_migration` in order (versions assigned at apply time):

| Order | File | Applied version / name |
|------:|------|------------------------|
| 1 | `20261226_fix_apply_week_participant_replace_order.sql` | `20261218132423` / `fix_apply_week_participant_replace_order` |
| 2 | `20261227_league_tee_time_locks.sql` | `20261218132426` / `league_tee_time_locks` |
| 3 | `20261228_payout_decimal_handicap_and_eos.sql` | `20261218132427` / `payout_decimal_handicap_and_eos` |
| 4 | `20261229_matchup_slot_unique_per_division.sql` | `20261218132429` / `matchup_slot_unique_per_division` |
| 5 | `20261230_start_week_decimal_hcp_and_pairing_div_unique.sql` | `20261218132431` / `start_week_decimal_hcp_and_pairing_div_unique` |
| 6 | `20261231_division_scoped_pairing_sync_and_lock_skips.sql` | `20261218132432` / `division_scoped_pairing_sync_and_lock_skips` |

PostgREST schema reload: `NOTIFY pgrst, 'reload schema'` (also included at end of migration 6).

### Schema / RPC / grant verification after migrations

| Check | Result |
|-------|--------|
| `league_tee_time_locks` + `skipped_weeks` | Present |
| `league_prize_fund_distributions` | Present |
| Matchup per-division slot unique index | Present |
| Pairing per-division group unique index | Present |
| Handicap snapshot `payout_playing_handicap` / `match_play_playing_handicap` | Present |
| Prize pot `retained_cents` | Present |
| Public base tables | 96 → **98** (two additive tables) |
| `faircard_apply_week_schedule_revision` | `service_role` EXECUTE only |
| `faircard_sync_pairings_from_matchups` (5-arg) | `service_role` EXECUTE only |
| `faircard_start_league_week_tx` | `service_role` EXECUTE only |
| New tables: anon/authenticated SELECT | **Denied** |
| New tables: service_role SELECT/INSERT | **Granted** |
| C0–C8 security posture | Preserved (no public/anon widening) |

Note: Migration 28’s one-time `match_play_playing_handicap` copy from `playing_handicap` affected **0** rows (`handicap_snapshots` count remained 0). No historical recalculation, Player ID conversion, or FCG Test mutation.

---

## 4. Application deployment

| Item | Value |
|------|-------|
| Merge method | Fast-forward `main` ← `cursor/scheduling-scoring-payout-02a8` |
| Push | `07e9389` → `3502714` on `origin/main` |
| Vercel project | `fair-card` / team `fair-card` |
| **Deployment URL** | https://vercel.com/fair-card/fair-card/28wcgeDjiD61Sa4GJF9u5uqzizx6 |
| GitHub Vercel status | **success** — “Deployment has completed” |
| Live Hub | https://fair-card.vercel.app/ · https://www.faircardgolf.com/ |

---

## 5. Production smoke (non-destructive HTTP)

Captured `2026-12-18T13:27:26Z`. Artifact: `/opt/cursor/artifacts/prod-deploy-20261218/prod-smoke-http.json`.

| Target | Status |
|--------|--------|
| https://www.faircardgolf.com/ | **200** |
| https://fair-card.vercel.app/ | **200** |
| https://fair-card.vercel.app/login | **200** |
| https://fair-card.vercel.app/dashboard | **200** (redirects to login — auth-gated) |
| https://fair-card.vercel.app/dashboard/leagues | **200** (redirects to login — auth-gated) |
| https://admin.faircardgolf.com/ | **200** (Owner Portal unchanged) |

No production data writes. No FCG Test records modified. No authenticated Manager Hub browser session in this smoke.

---

## 6. Historical data preservation (postdeploy fingerprints)

| Table | Pre | Post | Delta |
|-------|----:|-----:|------:|
| leagues | 4 | 4 | 0 |
| golfers | 40 | 40 | 0 |
| league_events | 45 | 45 | 0 |
| league_memberships | 73 | 73 | 0 |
| league_pairings | 9 | 9 | 0 |
| league_event_matchups | 3 | 3 | 0 |
| league_event_matchup_participants | 12 | 12 | 0 |
| golf_rounds | 476 | 476 | 0 |
| league_divisions | 3 | 3 | 0 |
| league_teams | 6 | 6 | 0 |
| tournaments | 1 | 1 | 0 |
| managers | 1 | 1 | 0 |
| clubhouses | 1 | 1 | 0 |
| admin_users | 1 | 1 | 0 |
| league_event_handicap_snapshots | 0 | 0 | 0 |
| league_tee_time_locks | — | 0 | new empty table |
| league_prize_fund_distributions | — | 0 | new empty table |

**Historical identity and score/round data preserved.** Additive schema only.

---

## 7. Rollback instructions

### Application

1. In Vercel (project `fair-card` / team `fair-card`), promote or redeploy the previous production deployment for commit `07e93891190c4f166246036081e9e222da43db12`:  
   https://vercel.com/fair-card/fair-card/HoggVknxx9fk9nEpaJwd2KrGZggc  
   **or**
2. Reset / revert `main` to `07e9389` and push (triggers Hub redeploy).

Additive DB objects can remain while the prior app runs (backward-compatible by design).

### Database

**Do not automatically restore production.** Any database restore requires **separate explicit approval** (may overwrite newer writes). Preferred recovery sources if separately approved:

1. Supabase scheduled physical backup from **2026-12-18 05:09:05 UTC** (your accepted primary recovery point), or  
2. Logical dump SHA-256 `0e217895e7b207935444d8887b1dd2666fa55f094ec032f24f0fc9d7fe00dc5f` from `2026-12-18T13:11:57Z` (if still retained in verification agent artifacts).

Prefer forward-fix after assessment when possible.

---

## 8. Remaining limitations

- PITR remains **off**; recovery is discrete physical backups (+ optional logical dump if retained).
- Authenticated Manager Hub browser walkthrough on **production** was not performed here (restrictions: no FCG Test mutation; no automated signed-in competition writes).
- Local isolated restore of the logical dump skipped Supabase-only `supabase_vault` and `faircard_admin` role grants; core `public` data was verified.
- Vercel MCP token for this agent lists `faircard-admin` but not Hub project inventory; Hub READY was confirmed via GitHub Vercel commit status.

---

## 9. Manual Manager Hub testing checklist

Do these in production with a real manager session (not automated here):

- [ ] Manager login
- [ ] Existing leagues / tournaments open
- [ ] Auto Generate Entire Season (single division)
- [ ] Multi-division regenerate without pairing detach
- [ ] Recurring tee locks + one-week conflict override modal
- [ ] Full Season grid filtered by division
- [ ] Start Week / score / finalize on a disposable test league (not FCG Test unless you choose)
- [ ] Points + Payouts pages
- [ ] Download weekly results PDF (authorized)
- [ ] Confirm unauthorized / other clubhouse cannot download
- [ ] Owner Portal unchanged

---

## 10. Temporary secret cleanup

**`PRODUCTION_BACKUP_DATABASE_URL` is no longer needed for this release.**  
Migrations, merge, and production deploy are complete. You may remove that temporary Runtime secret when ready.

`DATABASE_URL` was never replaced. No other production secrets or env vars were modified.

---

## 11. Summary

Production Scheduling / Scoring / Payout update is **live**:

- Migrations `20261226`–`20261231` applied  
- `main` @ `3502714`  
- Vercel deployment **READY**: https://vercel.com/fair-card/fair-card/28wcgeDjiD61Sa4GJF9u5uqzizx6  
- Historical fingerprints unchanged  
- Non-destructive smoke **PASS**  
- Temporary backup secret may be removed  
