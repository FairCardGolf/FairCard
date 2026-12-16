# Combined Deployment Approval Package  
## League Scheduling + Central Handicap Engine + Multi-Day Tournaments + Retroactive Corrections

**Branch merged:** `cursor/league-scheduling-substitutes-pdf-02a8` → `main`  
**Production commit:** `f90480cb0c1f32b46a6df63e32bfa6c98b0fb9f9`  
**Vercel deployment:** success — https://vercel.com/fair-card/fair-card/5AfUFds9m3tgBAeQ2yKrUNBjgLLy  
**Historical handicap backfill:** **NOT executed** (awaiting separate written approval)

Supporting docs: `docs/LEAGUE_SCHEDULING_SUBSTITUTES.md`, `docs/CENTRAL_HANDICAP_ENGINE.md`, `docs/examples/two-day-36-hole-tournament.md`

---

## Final production deployment report (2026-12-16)

### Pre-deployment verification
| Check | Result |
|---|---|
| Latest `main` fetched; commits missing from release branch | **0** |
| Merge conflicts | **None** |
| Approved scheduling + handicap features on branch | **Confirmed** |
| Application regression (`npm test`) | **178 pass / 0 fail** |
| DB integration / security gates | **ok** (scheduling, partners, handicap, multi-round) |
| Production env vars modified | **No** (Owner Portal keys unchanged; Hub deploy via existing Git integration) |
| Owner Portal permissions modified | **No** |
| `ADMIN_DATA_MODE` modified | **No** (key present on `faircard-admin`, `updatedAt` unchanged) |
| Supabase project | `sbvhjfjrthnopnlagrkf` **ACTIVE_HEALTHY** |
| Pre-migration production commit | `54ae4ce52ac6da10a6f04537494d4a3fc0fbf675` |

### Pre / post database counts
| Metric | Before | After |
|---|---:|---:|
| Golfers | 40 | 40 |
| League scorecards | 121 | 121 |
| Submitted eligible | 109 | 109 |
| `golf_rounds` | 476 | 476 |
| League-linked `golf_rounds` | 0 (column absent) | **0** |
| Partnerships | 2 | 2 |
| Guest golfers | — | 0 |
| League HCP snapshots | — | 0 |
| `historical_recalculation` history rows | — | **0** |

### Migrations applied (dependency order)
1. `clubhouse_partnerships` — **already present** (`20261216181713`); not reapplied  
2. `league_scheduling_substitutes_guests` — **applied** (`20261216204914`)  
3. `central_handicap_engine` — **applied** (`20261216204915`)  
4. `tournament_round_tee_ratings` — **applied** (`20261216204917`)  
5. `golf_rounds_tournament_scorecard_void_uidx` — **applied** (`20261216204918`)  
6. `schedule_correction_types_hcp` — **applied** (`20261216204921`)  

Backward compatible: additive tables/columns/indexes with defaults; no drops of production data.

### Post-migration schema / security verification
- Required tables present (guests, matchups, participants, snapshots, corrections, etc.)
- `golf_rounds`: `league_scorecard_id`, `voided_at`, `counts_for_handicap`, playing/frozen HCP columns
- Active-only unique indexes present for league + tournament scorecard links
- RLS enabled on new tables; `service_role` select granted; `anon` select denied
- Existing golfers / scorecards / rounds / partnerships / leagues / tournaments preserved
- **No automatic processing of the 109 submitted scorecards**

### Merge + deploy
- Merged to `main` at `d758c74…` then build-fix commit `f90480c…`
- First Git deploy failed on `cacheComponents` incompatible `runtime` export + preview typecheck bleed; fixed and redeployed
- Production Vercel status for `f90480c`: **success**
- Public website, auth redirects, Owner Portal (`admin.faircardgolf.com`) preserved
- DNS / production env vars not modified
- Fixture preview app was **not** published as production Hub

### Production smoke (non-destructive)
| Surface | Result |
|---|---|
| Homepage `/` | 200 |
| Manager login `/login` | 200 |
| Hub routes (`/dashboard/*` including Handicaps, Partners, Live TV, …) | redirect to login (auth gate intact) |
| Handicap export API | **401** unauthenticated |
| Weekly/season PDF API | auth-protected |
| Owner Portal | 200 |
| No week finalize / HCP mutate / FCG Test seed changes | **Confirmed by counts** |

### Security notes
- New Hub tables use RLS + service_role grants (no anon/admin Data API policies) — intentional Hub `service_role` posture, same as prior partners work
- Supabase advisor INFO: many tables have RLS enabled with no policies (including new ones and historical ops backups); WARN: existing mutable `search_path` on older functions (pre-existing)

### Historical backfill — still NOT approved
Do **not** run until separate written approval. Staging dry-run previously projected 109 inserts / 32 golfers / 31 HCP changes. Before requesting approval, deliver the full per-golfer report (name, clubhouse, existing/proposed HCP, Δ, rounds added, eligibility, FCG Test membership, nets unchanged).

### Rollback
**App:** Redeploy prior Hub commit `54ae4ce52ac6da10a6f04537494d4a3fc0fbf675` (or previous successful Vercel deployment).  
**DB:** Prefer forward-fix; do not drop additive tables/columns once live. If a future bad backfill occurs: void new rounds; restore HCP from `handicap_history` / PITR.

### Remaining limitations
- Historical league → `golf_rounds` backfill not run (by design)
- Authenticated Hub UI walkthrough of schedule/handicaps after login was not performed in this agent session (HTTP auth gates verified only)
- Per-golfer production backfill report still required before any backfill approval request

---

**I will not execute the historical handicap backfill or begin additional feature development until you explicitly approve.**
