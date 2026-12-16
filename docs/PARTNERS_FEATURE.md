# Partners feature (Manager Hub)

**Branch:** `cursor/partners-feature-02a8`  
**Status:** Implemented locally. **Not applied to production Supabase. Not deployed.**

## Summary

Clubhouse-wide partnerships let managers group golfers once and reuse them across leagues when generating tee times. Names are auto-built from alphabetical last names (`Smith / Johnson`).

## Database migration

File: `supabase/migrations/20261216_clubhouse_partnerships.sql`

| Table | Purpose |
|---|---|
| `clubhouse_partnerships` | Partnership header (name, status active/archived, member_key) |
| `clubhouse_partnership_members` | Current membership |
| `clubhouse_partnership_member_snapshots` | Historical freeze when used in pairings |
| `clubhouse_partnership_snapshot_members` | Snapshot golfer rows |
| `league_partnership_selections` | Which partnerships a league will use |
| `league_pairing_players.partnership_id` / `partnership_snapshot_id` | Optional historical links |

Constraints: unique active `(clubhouse_id, member_key)`; FKs to clubhouses/golfers/leagues; RLS on; `service_role` only grants.

## Security verification (design)

- Clubhouse isolation via `resolveClubhouseForManager` + `clubhouse_id` filters
- Mutations use `assertSameOriginMutation` + verified manager session
- Golfers must be active `clubhouse_memberships` of the manager’s clubhouse
- No Owner Portal / `faircard_admin` grants; `ADMIN_DATA_MODE` unchanged
- No browser Supabase credentials; service_role server-only
- Archived partnerships excluded from new pairing selection

## Local automated tests

- `npm test` — full Hub suite including `src/lib/partners/naming.test.ts` (pass)
- `scripts/test-partners-local.mjs` — create 2/3 golfer sets, multi-membership, duplicate block, delete unused, archive with snapshot (pass on local Postgres)

## Production deployment plan (awaiting approval)

1. Backup / confirm PITR healthy  
2. `apply_migration` `20261216_clubhouse_partnerships`  
3. Deploy Manager Hub app build containing Partners UI  
4. Smoke: create/edit/delete on FCG Test; preview partner pairings on TEST 1 / seed league  
5. Confirm existing pairings/scores unchanged  

## Rollback plan

1. Redeploy previous Hub build (hides UI; tables remain)  
2. Optional: stop using partner pairings generation  
3. Do **not** drop tables if historical snapshots/pairing links exist  
4. If needed, `UPDATE clubhouse_partnerships SET status='archived'` for bad data  

## Limitations

- Tournament pairings UI not yet partner-aware (league nights only)  
- Leftover individual golfers after partner groups are filled into remaining tee slots without display names until manually labeled  
- Partners CRUD is available to any verified clubhouse manager (not a new capability bit); pairings generation still requires `leagues.manage`  
- Production migration / deploy blocked until explicit approval  
