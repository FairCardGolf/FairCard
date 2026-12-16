# Partners feature (Manager Hub)

**Branch:** `cursor/partners-feature-02a8` (merged to `main` at `696e9a2`)  
**Status:** Production migration applied. Manager Hub Git deploy for `696e9a2` completed (Vercel status success).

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

### Production apply

- Project `sbvhjfjrthnopnlagrkf` remained `ACTIVE_HEALTHY`.
- Pre-migrate fingerprint: `_ops_backup_20261216_partners_pre_migrate_fingerprint` (locked like other ops backups).
- Migration name: `clubhouse_partnerships` (`20261216_clubhouse_partnerships.sql`).
- No production partnerships were created by this change.

## Security verification (design)

- Clubhouse isolation via `resolveClubhouseForManager` + `clubhouse_id` filters
- Mutations use `assertSameOriginMutation` + verified manager session
- Golfers must be active `clubhouse_memberships` of the manager’s clubhouse
- No Owner Portal / `faircard_admin` grants; `ADMIN_DATA_MODE` unchanged
- No browser Supabase credentials; service_role server-only
- Archived partnerships excluded from new pairing selection
- C0–C8 protections preserved

## Automated gate tests (required before prod)

```bash
DATABASE_URL=postgresql:///faircard_approve_ops_test?host=/var/run/postgresql \
  node scripts/test-partners-gate.mjs
```

Also covered by unit tests:

- `src/lib/partners/naming.test.ts`
- `src/lib/partners/evaluate-pairings.test.ts`

Gate checks: alphabetical last-name sort, names-only display model, search preserves selection, >4 golfers, overlap blocks duplicate scheduling, capacity warning, unenrolled golfers not scheduled, edit/delete does not mutate historical pairing rows, two-clubhouse isolation, RLS/grants/unique index, classic pairings without partnerships.

## Rollback plan

1. Redeploy previous Hub build (hides UI; tables remain)
2. Optional: stop using partner pairings generation
3. Do **not** drop tables if historical snapshots/pairing links exist
4. If needed, `UPDATE clubhouse_partnerships SET status='archived'` for bad data

## Limitations

- Tournament pairings UI is not partner-aware (league nights only)
- Leftover individual golfers after partner groups are filled into remaining tee slots without display names until manually labeled
- Partners CRUD is available to any verified clubhouse manager (not a new capability bit); pairings generation still requires `leagues.manage`
- Production partnerships are created only by managers in Manager Hub (none created by ops)
