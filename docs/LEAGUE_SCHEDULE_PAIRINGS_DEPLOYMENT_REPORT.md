# League Schedule Redesign + Atomic Schedule→Pairings — Production Deployment Report

**Date:** 2026-12-17  
**Approved branch:** `cursor/league-schedule-teesheet-02a8` @ `c5f871bbb68b43b56fb742dfb4566f7cbcb6a02e`  
**Merged into:** `main` (fast-forward from `b17d1e8dcc46aa108dc6a381198be198d0b28353`)  
**Production feature commit SHA:** `c5f871bbb68b43b56fb742dfb4566f7cbcb6a02e`  
**Latest `main` (includes this report):** `82dcccc67ee64e05f08d961fbadbb56ffda78276`  
**Vercel deployment (feature):** success — https://vercel.com/fair-card/fair-card/2zKAzKxZSHtYSzV18wdYs7XURLUc  
**Vercel deployment (report docs):** success — https://vercel.com/fair-card/fair-card/HwQvNH8ZoHxfDdewMZcEYxJTEVFF  
**Supabase project:** `sbvhjfjrthnopnlagrkf` (ACTIVE_HEALTHY)

---

## 1. Pre-deployment verification

| Check | Result |
|---|---|
| Branch includes latest production `main` | **Yes** (0 behind / 6 ahead before merge) |
| Approval package reviewed | `docs/LEAGUE_SCHEDULE_PAIRINGS_ATOMIC_APPROVAL.md` |
| Prior blockers (non-atomic sync; early advisory lock release) | **Resolved** |
| Schedule / Pairings / sub / publish / Start / first-score / Finalize paths use in-txn lock strategy | **Confirmed** |
| Stale `schedule_revision` enforced server-side | **Confirmed** |
| `npm test` | **210 / 210 pass** |
| `npm run build` | **Pass** (Next.js 16.5.0) |
| Migration compatibility with previously deployed Hub | **Additive** (safe during migrate→deploy window) |
| Backup / recovery checkpoint | Ops fingerprint table + ACTIVE_HEALTHY project |

---

## 2. Pre-deployment inventory / fingerprints

Ops table: `_ops_backup_20261218_schedule_pairings_pre_migrate_fingerprint`  
(inventory=1, pairing=6, scorecard=121; RLS on; anon/authenticated revoked)

| Metric | Pre | Post | Match |
|---|---:|---:|---|
| Clubhouses | 1 | 1 | Yes |
| Golfers | 40 | 40 | Yes |
| `golfer_player_md5` | `51044a2f…` | `51044a2f…` | Yes |
| League enrollments | 32 | 32 | Yes |
| Partnerships | 2 | 2 | Yes |
| League events | 11 | 11 | Yes |
| `league_event_ids_md5` | `6a70e1b2…` | `6a70e1b2…` | Yes |
| Matchups / participants | 0 / 0 | 0 / 0 | Yes |
| Pairings | 6 | 6 | Yes |
| `pairing_id_status_md5` | `e3451432…` | `e3451432…` | Yes |
| Orphan draft pairings | **6** | **6** | Yes (preserved) |
| Pairing players | 0 | 0 | Yes |
| Scorecards | 121 | 121 | Yes |
| `scorecard_ids_md5` | `d78dda4c…` | `d78dda4c…` | Yes |
| Golf rounds | 476 | 476 | Yes |
| `golf_round_ids_md5` | `5d55601a…` | `5d55601a…` | Yes |
| Handicap snapshots / history | 0 / 0 | 0 / 0 | Yes |

No automatic reconciliation, deletion, Player ID conversion, or FCG Test mutation.

---

## 3. Applied database migrations

| Version | Name |
|---|---|
| `20261217181710` | `schedule_pairings_sync` |
| `20261217181712` | `schedule_pairings_atomic` |

### Database transaction / security verification

| Check | Result |
|---|---|
| `schedule_revision` active (default 1 on 11 events) | Pass |
| Advisory lock inside mutation RPCs (`pg_advisory_xact_lock`) | Pass |
| Revision conflict path present | Pass |
| Guest XOR + nullable `player_id` | Pass |
| Unique participant / pairing indexes | Pass |
| All new RPCs `SECURITY DEFINER`, `search_path=public` | Pass |
| EXECUTE: `service_role` only; `anon`/`authenticated` false | Pass |
| Existing pairing + scorecard identities intact | Pass |
| Orphan drafts untouched | Pass |

---

## 4. Merge and deploy

- Fast-forward merged `c5f871b` into `main` and pushed.
- Production Vercel project `fair-card` deployed successfully (GitHub Vercel status).
- Deployment URL: https://vercel.com/fair-card/fair-card/2zKAzKxZSHtYSzV18wdYs7XURLUc  
- No unrelated features included beyond this approved release branch.

---

## 5. Automated test / build results (pre-merge)

| Check | Result |
|---|---|
| `npm test` | **210 / 210** |
| `npm run build` | **Pass** |
| Staging Hub E2E (prior on branch) | **42 / 42** |
| Atomic failure/concurrent script (prior on branch) | **22 / 22** |

---

## 6. Production smoke (non-destructive HTTP)

| Surface | Result |
|---|---|
| Public website `www.faircardgolf.com/` | **200** |
| Manager login `/login` | **200** |
| Hub routes (`/dashboard`, leagues, scoring, players, handicaps, partners, tournaments, settings, results, standings, live-tv) | Auth gate → `/login?next=…` |
| Handicap export API | **401** unauthenticated |
| Owner Portal `admin.faircardgolf.com` | **200** |
| Production env / DNS / `ADMIN_DATA_MODE` | **Not modified** |
| FCG Test records | **Unchanged** |

**Authenticated browser verification was not performed** (no manager interactive session in this run). Schedule weekly/full-season UI, Pairings publish controls, Start/Finalize, PDF export while logged in, and Light/Dark/System appearance toggles remain **outstanding manual checks**.

---

## 7. Security

- C0–C8 posture preserved.
- New RPCs locked to `service_role`; fixed `search_path`.
- Advisor INFO/WARN set matches prior production pattern (RLS-enabled Hub tables without anon policies; pre-existing mutable `search_path` on older unrelated functions).
- New ops fingerprint table RLS-enabled with no anon/authenticated grants.

---

## 8. Backup / recovery checkpoint

- Pre-migrate fingerprint table: `_ops_backup_20261218_schedule_pairings_pre_migrate_fingerprint` (128 rows).
- Supabase project status: **ACTIVE_HEALTHY**.
- Prefer forward-fix for DB; PITR available on project `sbvhjfjrthnopnlagrkf` for broader restore if required.

---

## 9. Rollback instructions

**Application:** Redeploy prior Hub commit `b17d1e8dcc46aa108dc6a381198be198d0b28353` (or the previous successful Vercel production deployment). New RPCs become unused by the older Hub build.

**Database:** Do **not** automatically reverse additive migrations if any new guest pairing rows or revision-dependent clients exist. Prefer forward-fix. Fingerprint table retains pre-migrate identities. For catastrophic recovery, restore via Supabase PITR to a pre-migrate timestamp.

---

## 10. Known limitations / outstanding manual verification

- Authenticated Hub walkthrough: League Schedule (weekly + full season), Pairings, Start Week, Finalize Week, PDF export, appearance Light/Dark/System.
- Six orphan draft pairings remain until separately approved cleanup.
- Guest scores remain in `guest_golf_rounds`.
- Legacy Pairings-only weeks remain valid when no Schedule participants exist.
- Clone / Delete / Archive League and collapsible sidebar were not implemented (out of scope).
- Historical Player ID conversion and handicap backfill were **not** executed.
- Vercel MCP cannot inspect the Hub `fair-card` project; deploy confirmation used GitHub Vercel status (same as prior Hub deploys).
