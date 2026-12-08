# Production rollback reference — 2026-12-08 website deploy

Recorded **before** merging PR #1 / deploying this website update.

## Current production (rollback target)

| Item | Value |
|---|---|
| Git commit (main) | `ed4d8b1660f63c45eccc78a5ff24eeea94f7da86` |
| Commit subject | Merge approved homepage redesign into production main |
| Commit time (UTC) | 2026-12-08 01:02:53 +0000 |
| Production site | https://www.faircardgolf.com |
| Branch tip recorded from | `github/main` / `origin/main` |

## What this deploy does / does not do

- Deploys Next.js website code only via Vercel.
- Does **not** run Supabase SQL migrations.
- Does **not** modify database structure, RLS, permissions, env vars, domains, or customer records.
- There is no `migrate` script in `package.json` and no Vercel build hook that applies Supabase migrations.

## Website rollback (if needed)

1. Revert `main` to `ed4d8b1660f63c45eccc78a5ff24eeea94f7da86` (or redeploy that commit in Vercel).
2. Confirm https://www.faircardgolf.com serves the prior homepage.

Do not use database restore for a website-only rollback.
