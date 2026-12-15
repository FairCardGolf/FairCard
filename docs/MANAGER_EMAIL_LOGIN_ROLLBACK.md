# Email-only login — production rollback

## Backup

Fingerprint table: `public._ops_backup_20260423_managers_pre_email_login`  
(Prior password-reset backup also retained: `_ops_backup_20260422_managers_pre_pw_reset`)

Compare live hash fingerprints:

```sql
select m.id, m.email, m.session_version,
       encode(digest(m.password_hash, 'sha256'), 'hex') as live_fp,
       b.hash_fp as backup_fp
from public.managers m
join public._ops_backup_20260423_managers_pre_email_login b using (id);
```

## Hub migration rollback (additive)

`20260423_manager_email_login` does **not** drop columns or delete rows.  
Safe app rollback: redeploy the previous Manager Hub build that still accepts username login.

Optional DB rollback (only if needed; does not restore mixed-case emails):

- Keep `managers_email_uidx` (already required before this change).
- Do **not** drop `first_name` / `last_name`.
- Username column remains; no restore needed.

## Owner Portal view rollback

Apply `FairCard-Admin/supabase/migrations/20260423_admin_visible_managers_names_rollback.sql`  
(restores view to `id, created_at, username, email, clubhouse_id`) and redeploy the previous Owner Portal build.

## Deploy order for forward apply

1. Hub SQL migration  
2. Owner Portal view migration  
3. Deploy Manager Hub app  
4. Deploy Owner Portal app  
