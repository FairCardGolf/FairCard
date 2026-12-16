# Recoverability and rollback — approve RPC + ops backup lockdown

## Recoverability (before / after apply)

| Asset | Recovery path |
|---|---|
| Ops fingerprint tables `_ops_backup_*` | Rows are **not** deleted by the lockdown. After apply, read/restore as a **BYPASSRLS operator** (`postgres` / Supabase SQL editor). Hub `service_role`, `faircard_admin`, `anon`, and `authenticated` cannot access them. |
| Project database | Supabase managed backups / PITR for project `sbvhjfjrthnopnlagrkf` (`ACTIVE_HEALTHY`). |
| Seed / TEST 1 data | Untouched by these migrations (DDL/grants/function replace only). |

## Rollback procedures

### A. Approve RPC (`20261216_fix_approve_membership_handicap_clubhouse_id`)

Re-apply the previous function body from `supabase/migrations/20260406_clubhouse_golfers_handicaps.sql` (unqualified `clubhouse_id` in UPDATE WHERE). That restores the pre-fix definition but **reintroduces the ambiguous-column failure**. Prefer keeping the fix.

No data rollback is required: the migration does not mutate golfers, memberships, or history.

### B. Ops backup lockdown (`20261216_lock_ops_backup_tables`)

To undo grants/RLS only (tables and rows remain):

```sql
-- Example for one table; repeat for each public._ops_backup_*
ALTER TABLE public._ops_backup_EXAMPLE DISABLE ROW LEVEL SECURITY;
ALTER TABLE public._ops_backup_EXAMPLE NO FORCE ROW LEVEL SECURITY;
-- Re-grant only if an operator explicitly needs a role to access a fingerprint
-- (not recommended for anon/authenticated/faircard_admin).
```

Do **not** DROP `_ops_backup_*` tables as part of rollback.

## Apply order

1. `fix_approve_membership_handicap_clubhouse_id`
2. `lock_ops_backup_tables`
