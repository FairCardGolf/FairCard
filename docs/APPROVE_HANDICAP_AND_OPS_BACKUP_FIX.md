# Approve handicap RPC + ops backup lockdown

**Status:** Applied to production Supabase (`20261216015133`, `20261216015136`) and verified.

## 1. `faircard_approve_membership_handicap` ambiguity

`RETURNS TABLE (... clubhouse_id uuid)` made bare `clubhouse_id` a PL/pgSQL variable, so:

```sql
update public.clubhouse_memberships
...
where ... and clubhouse_id = v_manager_clubhouse
```

failed with `42702: column reference "clubhouse_id" is ambiguous`.

**Fix:** qualify table columns (`cm.clubhouse_id`, `mn.clubhouse_id`, `g.*`). Authorization, clubhouse isolation, append-only `handicap_history`, and `service_role`-only EXECUTE are unchanged.

Migration: `supabase/migrations/20261216_fix_approve_membership_handicap_clubhouse_id.sql`

### Local tests (`scripts/test-approve-handicap-and-ops-backup.mjs`)

| Case | Result |
|---|---|
| Successful approval | Pass — membership + global handicap + history (`clubhouse_provisional`, `global`) |
| Unauthorized manager | Pass — rejected |
| Cross-clubhouse membership | Pass — rejected; target stayed `pending_review` |
| Duplicate approval | Pass — second call rejected |

## 2. `_ops_backup_*` lockdown

### Production audit (read-only, before any prod change)

| Table | Owner | RLS | Forced | Notable exposure |
|---|---|---|---|---|
| `_ops_backup_20260422_managers_pre_pw_reset` | postgres | on | on | Already locked (no SELECT for app roles) |
| `_ops_backup_20260423_managers_pre_email_login` | postgres | off | off | **`service_role` SELECT** |
| `_ops_backup_20261215_*` (8 tables) | postgres | off | off | **`anon`/`authenticated` TRUNCATE** (no SELECT) |

`faircard_admin` had no SELECT on these tables. Tables are not deleted by the fix.

Migration: `supabase/migrations/20261216_lock_ops_backup_tables.sql`

- ENABLE + FORCE RLS, drop any policies
- REVOKE ALL from `public`, `anon`, `authenticated`, `service_role`, `faircard_admin`
- Recoverability: `postgres` / BYPASSRLS operators retain access; row data preserved

### Local verification

Simulated exposed backups → applied lockdown → confirmed RLS forced, app roles denied SELECT/TRUNCATE, operator SELECT still works, row counts preserved.

## Production pending golfers

No production writes in this change. Five seed pending golfers remain for manual Hub approval after the RPC fix is applied.
