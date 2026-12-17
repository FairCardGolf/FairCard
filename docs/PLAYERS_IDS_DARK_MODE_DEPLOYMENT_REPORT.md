# Players · Player IDs · Dark Mode — Production Deployment Report

**Date:** 2026-12-17  
**Branch merged:** `cursor/players-ids-dark-mode-02a8` → `main`  
**Production commit:** `aebbd6f363a0f9863f7e169c42a33ec4b9498556`  
**Pre-merge main:** `17a20f40d709b9821368de816050a9921ef9326d`  
**Vercel deployment:** success — https://vercel.com/fair-card/fair-card/AihS8YqT2MRNan8PRVpMZRTTK18b  
**Supabase project:** `sbvhjfjrthnopnlagrkf` (ACTIVE_HEALTHY)

## Pre-deployment verification

| Check | Result |
|---|---|
| Latest `main` fetched; included in release branch | **Yes** (`origin/main` ancestor of feature branch) |
| Regression suite (`npm test`) | **191 pass / 0 fail** |
| Production build (`npm run build`) | **Success** (`cacheComponents: true`; no forbidden `runtime`/`dynamic` segment exports) |
| Scheduling / partners / substitutes / handicaps codepaths | Preserved (no methodology or RLS changes) |

## Migration sequencing note

Initial draft filename `20260424_…` would have sorted **before** already-applied `20261216*` production migrations. Renamed to **`20261217_player_id_prefix_format`** before apply. Production migration history version: `20261217143931` / `player_id_prefix_format`.

## Isolated DB verification (staging `faircard_staging_preprod`)

All checks **PASS**: existing IDs unchanged; `FCC12345` / `FCC00482` insertable; exactly five digits; uppercase CHECK; lower() unique index; duplicates / shared-initials conflicts rejected; multi-clubhouse retention; rename-safe; issued registry blocks reuse after delete; guests have no `faircard_player_id`; legacy FC* rows remain valid (backward compatible with pre-deploy app).

## Production database

| Metric | Before | After |
|---|---:|---:|
| Golfers | 40 | 40 |
| Issued Player ID registry | — | 40 |
| Fingerprint match (ID unchanged) | — | **40 / 40** |
| League scorecards | 121 | 121 |
| Golf rounds | 476 | 476 |
| Partnerships | 2 | 2 |
| `historical_recalculation` history rows | — | **0** |

Applied objects: `clubhouses.player_id_prefix`, `golfers.original_clubhouse_id`, dual-format CHECK, `golfers_faircard_player_id_lower_uidx`, `issued_faircard_player_ids` (+ RLS, service_role select/insert).  
Ops fingerprint: `_ops_backup_20261217_player_id_pre_migrate_fingerprint` (40 rows, RLS forced).

**Existing Player IDs:** **unchanged** (all remain legacy `FC…` FCG Test IDs). **No conversion.**  
**Historical handicap backfill:** **not executed.**

## Production smoke (non-destructive)

| Surface | Result |
|---|---|
| Homepage `www.faircardgolf.com/` | 200 |
| Manager login `/login` | 200 |
| Hub routes (`/dashboard/*` Players, Handicaps, Leagues, Scoring, Settings, Live TV, Partners, …) | 307 → `/login?next=…` (auth gate intact) |
| Handicap export API | **401** unauthenticated |
| Owner Portal `admin.faircardgolf.com` | 200 |
| Production env vars / DNS / `ADMIN_DATA_MODE` | **Not modified** |
| No production test golfers created | **Confirmed** (golfer count 40) |

Authenticated Hub UI walkthrough (Players columns, dark mode toggle, DnD) was not performed in this agent session without manager credentials; HTTP gates and prior fixture QA cover the UI.

## Dark mode / scope confirmations (code + fixtures)

- Hub-only theme via `hub-dark` / `.manager-hub.dark`; marketing login remains light.
- Header + Settings appearance controls share `localStorage` key; bootstrap script prevents FOUC.
- `@media print` forces light tokens; PDF route handlers unchanged.
- Live TV retains intentional `#0b3d2e` brand-green presentation.
- Player IDs are not used in auth routes as credentials.

## Security

- C0–C8 protections unchanged (no RLS policy edits beyond new issued-ID table: RLS on, no anon/authenticated grants).
- Advisor INFO/WARN set matches prior production posture (RLS-enabled Hub tables without anon policies; pre-existing mutable `search_path` functions).

## Remaining limitations

- Authenticated in-browser Players/dark-mode smoke still needs a manager session.
- Existing FCG Test Player IDs await **separate conversion approval**.
- Historical handicap backfill awaits **separate approval**.
- Vercel MCP token cannot inspect the `fair-card` Hub project (GitHub Vercel status used for deploy confirmation).

## Rollback

**App:** Redeploy prior Hub commit `17a20f40d709b9821368de816050a9921ef9326d` (or previous successful Vercel deployment).  
**DB:** Prefer forward-fix. **Do not drop** `issued_faircard_player_ids`, `player_id_prefix`, or `original_clubhouse_id` if any new-format IDs have been issued — preserve identity compatibility. Fingerprint table retains pre-migrate ID mapping. PITR available on Supabase project if a broader restore is required.

---

Waiting for separate approval before converting existing Player IDs or executing the historical handicap backfill.
