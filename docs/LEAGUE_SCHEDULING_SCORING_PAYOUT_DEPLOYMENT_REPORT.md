# League Scheduling, Scoring & Payout — Production Deployment Report

**Date:** 2026-12-18  
**Status:** **STOPPED — production migrations and application deploy were not performed.**  
**Reason:** Mandatory recoverable production database backup could not be created and verified from this environment.

---

## Approved targets (unchanged)

| Item | Value |
|------|-------|
| Approved branch | `cursor/scheduling-scoring-payout-02a8` |
| Approved HEAD | `893cdf0926c2d6060fc67805c2a32ec1c3c62f5c` |
| Verification package | `67c5a1cec2d475c0c8088146712adaa78712c5d0` |
| Expected / observed production `main` | `07e93891190c4f166246036081e9e222da43db12` |
| Supabase project | `sbvhjfjrthnopnlagrkf` (**ACTIVE_HEALTHY**) |
| PITR | **Not enabled** (per your dashboard confirmation; not purchased/enabled here) |

Branch includes latest production `main` (merge-base = `07e9389`; 0 commits behind `origin/main`).

---

## 1. Backup creation — BLOCKER

### Your confirmed dashboard state

- Supabase Pro plan
- Scheduled daily **physical** backups active
- Eight visible daily backups
- Latest: **2026-12-18 05:09:05 UTC**
- Oldest visible: 2026-12-11
- PITR: **not** enabled

### What this agent attempted / could not do

| Requirement | Result |
|-------------|--------|
| Create a **fresh** recoverable backup before migrations | **Failed / not possible here** |
| Verify backup integrity & completeness | **Not done** (no dump artifact) |
| Verify recoverability in an isolated environment | **Not done** |
| Store backup outside the public repository | **Not done** |
| Avoid exposing credentials / backup contents | Observed |

**Root causes:**

1. **No production Postgres credentials** in this agent environment (`DATABASE_URL` points only at isolated staging `faircard_staging_preprod`). Service-role API keys are not a substitute for a database password usable by `pg_dump` / `supabase db dump`.
2. **Direct DB host is IPv6-only** (`db.sbvhjfjrthnopnlagrkf.supabase.co` has AAAA, no A). This VM cannot open IPv6 TCP (`Network is unreachable`), so even with a password, direct `pg_dump` to the DB host would fail from here. The IPv4 pooler could work **if** a password were available.
3. With **physical backups** enabled, Supabase no longer generates downloadable logical `backup.gz` files. Management API “download backup” is not a usable path for a logical dump in this configuration.
4. Creating a paid **database branch** seeded `with_data` from a physical backup would incur compute charges and was treated as out of scope under “do not enable paid add-ons” without separate approval.
5. A fingerprint / row-count ops table alone is **explicitly disallowed** by your approval as a recoverable backup. None was used as a substitute for proceeding.

### What was *not* done (safety stop)

- No production migrations (`20261226`–`20261231`)
- No merge to `main`
- No Vercel production deploy
- No production FCG Test writes
- No PITR purchase/enablement
- No env / DNS / `ADMIN_DATA_MODE` / Owner Portal permission changes

### Secret verification (2026-12-18 follow-up) — still blocked

You added Runtime secret `PRODUCTION_BACKUP_DATABASE_URL` scoped **exclusively** to `FairCardGolf/FairCard`. Verification from this approved deployment agent:

| Check | Result |
|-------|--------|
| Secret value displayed | **No** (never printed) |
| `PRODUCTION_BACKUP_DATABASE_URL` present in this process | **No** (`present=False`, length `0`) |
| `DATABASE_URL` replaced or modified | **No** (still staging-only; untouched) |
| Other secrets modified | **No** |
| Read-only production pooler connect | **Not attempted** (no credential available) |
| Fresh logical dump created | **Not attempted** |
| Isolated restore / recoverability verify | **Not attempted** |
| Production migrations / merge / deploy | **Not performed** (per stop order) |

**Why the secret is not visible here (two independent blockers):**

1. **Injection timing:** Cloud Agent Runtime secrets are injected when an agent **starts**. This agent process started before the secret was saved, so it cannot see the new name even if scope were correct.
2. **Repository scope mismatch:** This agent run is bound to Origin repo `origin.cursor.com/git/nick-kellen/faircard`, **not** GitHub `FairCardGolf/FairCard`. A secret scoped *only* to `FairCardGolf/FairCard` will not inject into agents whose run `repoUrl` is the Origin FairCard repo.

**How to unblock (your action — pick one):**

1. **Preferred for this chat:** Edit the Runtime secret’s repository scope to also include the Origin FairCard repo used by this agent (`nick-kellen/faircard` / `origin.cursor.com/git/nick-kellen/faircard`), **or** temporarily set scope to **All repositories**, then **start a new Cloud Agent** (or restart this one) so the secret is injected at boot.  
2. **Or** start a **new** Cloud Agent from GitHub `FairCardGolf/FairCard` (matching the current exclusive scope), with instructions to continue backup + verify only (still no migrate/merge/deploy until you say).  
3. **Or** provide a logical dump you create yourself, outside the public repo.

After the secret is injected into a fresh agent with matching scope, that agent will (still without showing the value):

1. Confirm `PRODUCTION_BACKUP_DATABASE_URL` is present (length/metadata only).
2. Run read-only pooler identity checks against production (`sbvhjfjrthnopnlagrkf`).
3. Create a fresh `pg_dump` outside git, restore into an isolated DB, verify recoverability.
4. Report results and wait for your explicit go-ahead before migrations / merge / deploy.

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
| Production DB health (read-only MCP) | **ACTIVE_HEALTHY**; not in recovery |
| Production migration head (read-only) | Through `fix_apply_week_slot_renumber` / `20261217194647` — **20261226–20261231 not applied** |

These results are **staging / build readiness**, not production deployment confirmation.

---

## 3. Production migrations — NOT APPLIED

Approved sequence (for when backup gate clears):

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
- **DB:** Do **not** automatically reverse additive migrations or restore production. Any database restore requires **separate explicit approval** (may overwrite newer writes). Prefer forward-fix after assessment.

---

## 5. Postdeployment smoke — NOT PERFORMED

No production Hub cutover occurred. Historical identity fingerprints were not captured as a deploy gate substitute for a recoverable backup.

---

## 6. Recovery limitations (current)

- PITR is **off**; recovery window is discrete daily physical backups only (you confirmed eight days visible).
- Writes between the latest scheduled backup (**2026-12-18 05:09:05 UTC**) and any future migration apply are **not** covered by that backup.
- Without a verified logical dump or a tested restore from physical backup into an isolated environment, this agent cannot certify recoverability.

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

**Production deployment did not proceed.**  
All mandatory automated checks that do not require a production dump **passed**. The Runtime secret `PRODUCTION_BACKUP_DATABASE_URL` was added but is **not injectable into this running agent** (start-time injection + Origin vs GitHub repo scope mismatch). Backup connect/dump/restore verification was therefore not started. Migrations, merge, and deploy remain stopped.

Awaiting a new agent start with a matching secret scope (or an externally provided dump) before continuing.
