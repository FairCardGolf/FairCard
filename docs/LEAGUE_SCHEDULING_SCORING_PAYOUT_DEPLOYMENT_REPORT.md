# League Scheduling, Scoring & Payout — Production Deployment Report

**Date:** 2026-12-18  
**Status:** **BACKUP VERIFIED — production migrations and application deploy still NOT performed.**  
**Reason:** Awaiting separate explicit approval to apply migrations / merge / deploy after successful backup verification.

---

## Approved targets (unchanged)

| Item | Value |
|------|-------|
| Approved branch | `cursor/scheduling-scoring-payout-02a8` |
| Approved feature HEAD | `893cdf0926c2d6060fc67805c2a32ec1c3c62f5c` |
| Verification package | `67c5a1cec2d475c0c8088146712adaa78712c5d0` |
| Latest report commit (pre-this update) | `f933ddc` |
| Expected / observed production `main` | `07e93891190c4f166246036081e9e222da43db12` |
| Supabase project | `sbvhjfjrthnopnlagrkf` (**ACTIVE_HEALTHY**) |
| PITR | **Not enabled** (not purchased/enabled here) |

Branch includes latest production `main` (merge-base = `07e9389`; 0 commits behind `origin/main`).

---

## 1. Production backup verification — PASSED

Verification ran on a fresh Cloud Agent VM bound to Origin `nick-kellen/faircard` (agent `bc-f86df0dd-0a60-5d2d-a61f-627e1385e57e`) so Runtime secret injection applied at boot. Credentials and row contents were never printed. `DATABASE_URL` was not replaced or modified.

### 1.1 Secret access (no value displayed)

| Check | Result |
|-------|--------|
| `PRODUCTION_BACKUP_DATABASE_URL` present | **Yes** |
| Secret length | `121` |
| Scheme | `postgresql` |
| Hostname | `aws-2-us-east-1.pooler.supabase.com` |
| Port | `5432` (session pooler) |
| Database path | `postgres` |
| Username / password present | Yes / Yes (booleans only) |
| Query keys | `sslmode` |
| Secret value printed | **No** |
| Parent long-running agent still has secret | **No** (expected: secrets inject at process start; parent started earlier) |

### 1.2 Read-only pooler identity

| Check | Result |
|-------|--------|
| Matches project `sbvhjfjrthnopnlagrkf` | **Yes** (pooler role `postgres.sbvhjfjrthnopnlagrkf`) |
| Not staging `faircard_staging_preprod` | **Confirmed** |
| `current_database` | `postgres` |
| `current_user` | `postgres` |
| Server version | `17.12` |
| Public base tables | `96` |
| Migration head | `20261217194647` (still **before** `20261226`–`20261231`) |
| Production mutations | **None** (read-only SQL + `pg_dump` only) |

### 1.3 Fresh logical backup

| Field | Value |
|-------|-------|
| Format | PostgreSQL custom (`pg_dump -Fc`) |
| Started (UTC) | `2026-12-18T13:11:57Z` |
| Finished (UTC) | `2026-12-18T13:11:59Z` |
| Size | `962223` bytes |
| SHA-256 | `0e217895e7b207935444d8887b1dd2666fa55f094ec032f24f0fc9d7fe00dc5f` |
| `pg_dump` exit | `0` (PostgreSQL **17** client; PG 16 client failed version check) |
| Outside GitHub / git tree | **Yes** |
| Committed to git | **No** |

**Storage location (outside GitHub):**

- Directory: `/opt/cursor/artifacts/faircard-prod-backup-20261218T131157Z/`
- Resolves under verification agent store: `/cursor/stores/bc-f86df0dd-0a60-5d2d-a61f-627e1385e57e/artifacts/faircard-prod-backup-20261218T131157Z/`
- Dump file: `faircard_prod_20261218T131157Z.dump`
- Companion files: `VERIFY_RECEIPT.json`, `BACKUP_META.txt`, `toc.list`, dump/restore logs

Reconfirmed present after verification with matching size + SHA-256.

### 1.4 Integrity

| Check | Result |
|-------|--------|
| Integrity | **OK** |
| TOC entries | `1328` |
| TOC tables | `175` |
| TOC table-data entries | `137` |
| TOC schemas | `9` |

### 1.5 Isolated restore recoverability

| Check | Result |
|-------|--------|
| Restore target | Fresh local Postgres 17 DB `faircard_backup_verify_*` (dropped after verify) |
| Restore success | **Yes** (core `public` schema) |
| `pg_restore` notes | Non-fatal: missing local role `faircard_admin` grants; `supabase_vault` extension unavailable locally |
| Public base table count | Prod `96` = restore `96` (no table-set delta) |
| Migration head | Match (`20261217194647`) |

**Matched critical row-count fingerprints:**

| Table | Count |
|-------|------:|
| leagues | 4 |
| golfers | 40 |
| league_pairings | 9 |
| league_event_matchups | 3 |
| managers | 1 |
| clubhouses | 1 |
| tournaments | 1 |
| league_memberships | 73 |
| league_events | 45 |
| admin_users | 1 |

### 1.6 What was *not* done (safety stop still in force)

- No production migrations (`20261226`–`20261231`)
- No merge to `main`
- No Vercel production deploy
- No production record modifications
- No PITR / paid add-on purchases
- No env / DNS / `ADMIN_DATA_MODE` / Owner Portal permission changes
- No credential exposure; no dump committed to GitHub

### 1.7 Remaining backup limitations / follow-ups

1. **Dump durability:** The verified dump lives in the **verification subagent artifact store** (`bc-f86df0dd-…`), not on the parent agent VM and not in long-term object storage you control. Before approving migrations, copy/retain that dump (or recreate one) in your own secure storage.
2. **PITR still off:** Recovery to arbitrary timestamps is unavailable; coverage is this logical dump plus Supabase scheduled physical backups.
3. **Local restore gaps:** Supabase-only `supabase_vault` and `faircard_admin` role grants were skipped locally; they do not affect the verified `public` business data fingerprints.
4. **Post-dump writes:** Any production writes after `2026-12-18T13:11:59Z` are not in this dump.
5. **Parent agent secret:** This long-running parent process still lacks `PRODUCTION_BACKUP_DATABASE_URL`; use a fresh `nick-kellen/faircard` agent if another dump is required.

---

## 2. Final predeployment checks (completed; staging / local only)

| Check | Result |
|-------|--------|
| Production `main` still `07e9389` | **Yes** |
| Approved HEAD still `893cdf0` | **Yes** |
| Branch contains latest `main` | **Yes** (0 behind) |
| `npm test` | **270 / 270** |
| `npx tsc --noEmit` | **Clean** |
| `npm run build` | **Success** |
| Staging security smoke | **11 / 11** |
| Staging Hub predeploy E2E | **46 / 46** |
| Production DB health (read-only) | **ACTIVE_HEALTHY**; not in recovery |
| Production migration head (read-only) | Through `20261217194647` — **20261226–20261231 not applied** |

These results are **staging / build readiness**, not production deployment confirmation.

---

## 3. Production migrations — NOT APPLIED

Approved sequence (for when you give separate explicit deploy approval):

1. `20261226_fix_apply_week_participant_replace_order.sql`
2. `20261227_league_tee_time_locks.sql`
3. `20261228_payout_decimal_handicap_and_eos.sql`
4. `20261229_matchup_slot_unique_per_division.sql`
5. `20261230_start_week_decimal_hcp_and_pairing_div_unique.sql`
6. `20261231_division_scoped_pairing_sync_and_lock_skips.sql`

Then: PostgREST schema reload (`NOTIFY pgrst, 'reload schema'`).

---

## 4. Application deployment — NOT PERFORMED

| Item | Status |
|------|--------|
| Merge to `main` | **Not done** |
| Vercel production deploy | **Not done** |
| Deployment URL / READY status | **N/A** |

### Intended rollback (once a deploy exists)

- **App:** Redeploy previous production deployment for project `fair-card` corresponding to `main` @ `07e93891190c4f166246036081e9e222da43db12` (or the prior READY deployment ID recorded at cutover).
- **DB:** Do **not** automatically reverse additive migrations or restore production. Any database restore requires **separate explicit approval** (may overwrite newer writes). Prefer forward-fix after assessment. Verified logical dump SHA-256 above is the preferred restore source for this cutover window.

---

## 5. Postdeployment smoke — NOT PERFORMED

No production Hub cutover occurred.

---

## 6. Recovery limitations (current)

- PITR is **off**; Supabase recovery window remains discrete daily physical backups plus this verified logical dump.
- Logical dump covers state as of **2026-12-18T13:11:59Z**; later writes are uncovered by that file.
- Isolated restore certified `public` schema table set + critical row counts; Supabase platform extensions/roles may need platform-side restore for a full Supabase project clone.
- Retain a copy of the dump outside ephemeral agent storage before migration approval.

---

## 7. Manual Manager Hub testing checklist (for you, after a future successful deploy)

Do **not** use automated FCG Test mutation; leave authenticated functional checks to you:

- [ ] Manager login
- [ ] Existing leagues / tournaments open
- [ ] Auto Generate Entire Season (single division)
- [ ] Multi-division regenerate without pairing detach
- [ ] Recurring tee locks + one-week conflict override modal
- [ ] Full Season grid filtered by division
- [ ] Start Week / score / finalize on a disposable test league
- [ ] Points + Payouts pages
- [ ] Download weekly results PDF (authorized)
- [ ] Confirm unauthorized / other clubhouse cannot download
- [ ] Owner Portal unchanged

---

## 8. Summary

**Backup gate: PASSED.** Fresh session-pooler dump of production `sbvhjfjrthnopnlagrkf` created, integrity-checked, and restore-verified in an isolated local Postgres. Credentials were not exposed; dump was not committed to GitHub; `DATABASE_URL` was not replaced; no production rows were modified.

**Deploy gate: STILL CLOSED.** Migrations, merge to `main`, and production deploy require your **separate explicit approval**.
