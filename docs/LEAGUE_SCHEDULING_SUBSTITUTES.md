# League Scheduling, Substitutes, Guests & PDF Schedules

**Branch:** `cursor/league-scheduling-substitutes-pdf-02a8`  
**Status:** Implemented on a development branch. **Not merged to main. Not applied to production. Not deployed.**

## Implementation summary

1. **Create Partners reset** — Create form clears selections, search, errors, and name preview on open, after success, and on cancel. Search still preserves in-progress selections.
2. **League Schedule page** — Replaces the basic schedule tab with Weekly / Full Season views, Generate Schedule, Download PDF, and Print.
3. **Weekly editing** — Tee times cascade within a session; completed weeks remain editable with confirmation; matchup lines show `A. Last / B. Last VS. …` with `(SUB)` and `BYE`.
4. **Season generation** — Round-robin opponent rotation, tee-slot rotation, BYE handling, overlap detection, scored-week protection.
5. **Duplicate prevention** — App-level validator + DB unique indexes on registered golfers and guests per league week; one substitute per partnership per week.
6. **Drag-and-drop + accessible swap** — Matchups can be swapped via drag handle or select control.
7. **Substitutes** — Week-only replacements for registered clubhouse golfers or guests; restore original; historical confirmation path with audit rows.
8. **Guest golfers** — Clubhouse-scoped guests under Players (no account/email/subscription); manual handicap; archive.
9. **PDFs** — Real `pdf-lib` weekly and full-season downloads via authorized API routes.
10. **League notes** — `leagues.schedule_notes` for full-season footer content.

## Database migration

`supabase/migrations/20261216_league_scheduling_substitutes_guests.sql`

| Object | Purpose |
|---|---|
| `leagues.schedule_notes` | Full-season notes/rules |
| `clubhouse_guest_golfers` | Guest substitutes |
| `league_partnership_team_numbers` | Stable season team #s |
| `league_event_matchups` | Weekly matchup / tee rows |
| `league_event_matchup_participants` | Actual players, subs, guests, HC snapshots |
| `guest_golf_rounds` | Guest score history |
| `league_schedule_corrections` | Correction audit |
| pairing player columns | optional sync fields for sub/guest |

RLS enabled; `service_role` grants only; no `faircard_admin` / Owner Portal grants.

## Security

- Clubhouse isolation via `resolveClubhouseForManager`
- Mutations: `assertSameOriginMutation` + verified manager / `leagues.manage` for schedule PDF routes
- Guest tables scoped by `clubhouse_id`
- PDF routes require authenticated manager + capability
- `ADMIN_DATA_MODE` / Owner Portal / C0–C8 unchanged

## Automated tests

```bash
npm test
# includes schedule display, duplicate prevention, tee cascade, round-robin, partners reset
```

Local migration applied successfully on `faircard_approve_ops_test`.

## Known limitations (pre-production)

1. **Chronological FairCard Handicap rewrite** — Retroactive substitutes transfer `league_scorecards` ownership (or guest history) and write audit rows. League scorecards are not mirrored into `golf_rounds`, so FairCard Handicap is not silently rewritten from league score transfers. Documented before any production claim of full historical recompute.
2. **Tournament partnerships** — Out of scope (as requested).
3. **Season-long team points** — Relationships prepared (stable team numbers + original partnership identity); standings feature not implemented.
4. **Per-event starting hole bulk edit** — Week settings cover date, start time, interval, and holes; starting hole remains league-level for classic pairings.

## Production plan (awaiting explicit approval)

1. Confirm recoverable backup / PITR healthy  
2. Apply `20261216_league_scheduling_substitutes_guests` to production Supabase  
3. Merge branch → `main`  
4. Deploy Manager Hub  
5. Smoke FCG Test: Create Partners reset, Schedule generate preview, PDF download, Guest create — **without** creating production schedules/subs/guests unless you ask  
6. Verify seed golfers/leagues/scores unchanged  

## Rollback

1. Redeploy previous Hub build (hides UI)  
2. Leave additive tables in place if any rows exist  
3. Do not drop guest/matchup tables if historical corrections reference them  
