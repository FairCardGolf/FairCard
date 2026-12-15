# FCG Test seed system (Manager Hub)

Reusable, idempotent seed + cleanup for the **FCG Test** clubhouse  
(`ce70ca28-5ef8-43a4-ade3-6186daa26072`).

**Status (2026-12-15):** Implemented, verified locally, and **applied to production FCG Test**  
(`ce70ca28-5ef8-43a4-ade3-6186daa26072`) after operator approval. Existing **TEST 1** league was preserved.

Preserves C0–C8 posture: does not use Owner Portal / `faircard_admin` writes, does not change `ADMIN_DATA_MODE`, does not send email, and does not create subscriptions or real customer accounts.

---

## What the current architecture can simulate

| Capability | Supported? | How |
|---|---|---|
| 40 fictional golfers + unique `FC…` / 6-char `player_code` | **Yes** | Same alphabet + `issued_join_codes` registry as Hub |
| Handicaps 0–36 | **Yes** | `golfers.faircard_handicap` + membership provisional |
| 35 approved / 5 pending review | **Yes** | `manager_approved` vs `pending_review` on golfer + membership |
| Clubhouse membership restricted to FCG Test | **Yes** | `clubhouse_memberships` for that UUID only |
| League enrollment (32) | **Yes** | Direct `league_memberships` (`player_id` = golfer id). Mobile join path requires `subscriptionEligible`; seed bypasses that gate intentionally for test data |
| Tournament enrollment (24) | **Yes** | `tournament_registrations` (requires active membership) |
| Four weeks of league scores | **Yes** | `league_events` + `league_scorecards` + `league_hole_scores` |
| Net scoring by ability | **Yes** | Hub stroke-play math + course/slope ratings (seed creates `[TEST-SEED]` layout because **FCG Test currently has 0 course layouts in production**) |
| Historical rounds (5–20 / golfer) | **Yes** | `golf_rounds` with gross/net/differential |
| Incomplete / missing scores | **Yes** | Missing week skips; partial hole sets leave `in_progress` cards |
| Standings boards | **Partial** | League week boards read scorecards; season points not implemented in Hub |
| Post-finalize FairCard Handicap recalculation | **Partial** | Engine exists for **finalized tournaments**; seed enrolls a tournament but does **not** auto-finalize or process handicaps (would mutate calculated status). Historical differentials are stored on `golf_rounds` using Hub differential math |
| Manager approval RPC / notifications | **Not used** | Seed sets approved column state without calling `faircard_approve_membership_handicap` (avoids append-only `handicap_history` that blocks cleanup) |
| Emails / subscriptions / real managers | **Out of scope** | Never created |

### Production FCG Test snapshot (read-only, before any seed)

| Entity | Count / value |
|---|---|
| Clubhouse | `FCG Test` / `FTF3327` |
| Memberships | **0** |
| Leagues | **1** (`TEST 1`, active, net stroke play) — left untouched by seed |
| Tournaments | **0** |
| Course layouts | **0** (seed must add a marked test layout for scoring) |

---

## Scripts

| Script | Purpose |
|---|---|
| `scripts/fcg-test-seed/seed.mjs` | Idempotent seed (preferred when `DATABASE_URL` is available) |
| `scripts/fcg-test-seed/cleanup.mjs` | Removes only seed-marked rows |
| `scripts/fcg-test-seed/local-harness.mjs` | Local clubhouse + seed + re-seed + cleanup verification |
| `scripts/fcg-test-seed/scoring.mjs` | Stroke-play / differential helpers aligned with Hub |
| `scripts/fcg-test-seed/emit-sql.mjs` | Emits equivalent SQL for privileged SQL runners (e.g. Supabase MCP) when no Hub `DATABASE_URL` is present |

### Markers (cleanup keys)

- Emails: `golferNN.fcg_test_seed_v1@seed.fcgtest.faircard.local`
- Last name suffix: ` (TEST)`
- League: `[TEST-SEED] FCG Seed League`
- Tournament: `[TEST-SEED] FCG Seed Open`
- Layout: `[TEST-SEED] Primary 18`

### Local test (already run successfully)

```bash
# DB with Hub migrations applied (setup.sql + supabase/migrations)
export DATABASE_URL="postgresql:///fcg_test_seed_local?host=/var/run/postgresql"
node scripts/fcg-test-seed/local-harness.mjs
```

Local result: 40 golfers, 35/5 handicap split, 32 league / 24 tournament enrollments, 4 weeks, 121 scorecards (incl. incomplete/missing edge cases), 476 historical rounds; re-seed stayed at 40 golfers; cleanup removed all seed rows.

### Production (applied 2026-12-15)

Preflight: ops snapshot tables `_ops_backup_20261215_fcg_test_seed_*` plus project `ACTIVE_HEALTHY` managed backups; clubhouse ID/name check; join-code collision check; seed/cleanup scoped to seed markers only.

```bash
export DATABASE_URL="postgres://…service_role_or_superuser…"
export FCG_TEST_CLUBHOUSE_ID=ce70ca28-5ef8-43a4-ade3-6186daa26072
export CONFIRM_FCG_TEST_SEED=1
node scripts/fcg-test-seed/seed.mjs

# Or, without DATABASE_URL:
FCG_TEST_MANAGER_ID=<fcgtest manager uuid> node scripts/fcg-test-seed/emit-sql.mjs > seed.sql
# apply seed.sql via a privileged SQL runner in ordered chunks

# Cleanup later:
export CONFIRM_FCG_TEST_CLEANUP=1
node scripts/fcg-test-seed/cleanup.mjs
```

**Production notes**

1. Prefer a connection that can `DELETE` from `issued_join_codes` and briefly disable the `handicap_history` delete trigger during cleanup (service_role alone cannot delete registry codes or history rows).
2. Seed does **not** modify the existing `TEST 1` league.
3. Do not point Owner Portal / `faircard_admin` at these writes.
4. Post-seed counts (production): 40 golfers (35 approved / 5 pending), 40 memberships, 32 league / 24 tournament enrollments, 4 weeks, 121 scorecards, 476 historical rounds, 1 seed layout, TEST 1 preserved.

---

## Safety checklist

- [x] Test data clearly labeled (`[TEST-SEED]`, ` (TEST)`, seed email domain)
- [x] Restricted to FCG Test UUID + name check
- [x] Idempotent (email / competition name keys)
- [x] Cleanup removes only seed-marked data
- [x] No emails / subscriptions / real customer accounts
- [x] C0–C8 / `ADMIN_DATA_MODE=isolated` untouched
- [x] Local verification before any production insert
