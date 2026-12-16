# FairCard Manager Hub Preview (isolated)

Private sample-data Manager Hub for personal testing before production approval.

## Isolation guarantees

- This app **does not bind** `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY`.
- Startup refuses production Supabase credentials if they appear in the environment.
- Data lives only in the app’s own Postgres (published) or local PGlite (dev).
- Mutations write to `preview_audit` in that isolated database only.
- Production Vercel env vars, the live FairCard website, and Owner Portal are not modified by this app.

## Safe access

1. Open the private app from the Grok Build app pill.
2. Sign in with your Cursor account (private app gate — no FairCard production password or MFA).
3. Walk Overview → Partners → Schedule → Guests → Start/Finalize → Tournaments → Handicaps → Exports → Isolation.
4. Confirm the Isolation tab shows production Supabase credentials as absent/blocked.

## Seeded fictional data

- Twin Oaks Preview Clubhouse: 40 golfers, 5 pending approvals, 20 partnerships, 16-week men’s league, guests, substitutes, two-day 36-hole + multi-tee tournaments, history, processing issues.
- Cedar Ridge Preview Clubhouse: second isolated clubhouse with its own golfers/guests/league/tournament.
