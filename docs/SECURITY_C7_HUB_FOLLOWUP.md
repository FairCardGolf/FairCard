# Hub / website C7 security follow-up

Local fixes from the Hub website security review (2026-12-15). **Not deployed to production** until approval.

| ID | Fix |
|---|---|
| H1 | Email change now sends a Resend confirmation link (`/api/auth/confirm-email-change`) |
| H2 | Verification / email-change URLs use `resolveAppOrigin` (production → official origin; no client Origin trust) |
| H3 | Duplicate-email signup returns the same success shape as new signup (no 409 enumeration) |
| M1 | Staff email invites disabled until an accept flow exists (honest error + UI copy) |
| M2 | Missing-user login runs `burnPasswordCheck` (timing equalizer) |
| L1 | Email-change token compare uses `timingSafeEqual` |
| L4 | Logout refuses cross-site mutations via `Sec-Fetch-Site` |

Accepted residuals: Hub `service_role` architecture, CSP unsafe-inline/eval, optional atomic rate-limit RPC (later migration), signup still product-visible if attacker watches mailbox delivery.
