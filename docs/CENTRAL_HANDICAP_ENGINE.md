# Central FairCard Handicap Engine

**Branch:** `cursor/league-scheduling-substitutes-pdf-02a8`  
**Status:** Implemented for development/testing. **Not production-migrated, merged, or deployed.**

## Architecture

One calculation path for all registered-golfer handicap updates:

1. Eligible completed scorecards → `golf_rounds` (unique source id)
2. Differentials via existing `computeFairCardDifferential`
3. Index estimate via existing `computeFairCardHandicapFromDifferentials` (≤8 recent)
4. Append-only `handicap_history` + update `golfers.faircard_handicap`
5. Sync `golfers.rounds_played` from non-voided completed `golf_rounds`

Shared entry: `src/lib/handicaps/engine.ts`  
League processor: `src/lib/handicaps/league-processing.ts`  
Tournament processor: `src/lib/tournaments/handicap-processing.ts` (delegates recalculation to engine)

**Methodology unchanged.** No formula changes without separate approval.

## Competition locks (independent)

| Competition | Freeze scope | When FairCard Handicap updates |
|---|---|---|
| League week | Per week (`league_event_handicap_snapshots`) | After **Finalize Week** only |
| Tournament | Entire tournament (`tournament_handicap_snapshots` on start) | After **entire tournament** finalize only |

Overlapping competitions keep separate frozen indexes. Manual adjustments and other finalizations never rewrite active locks.

## League week lifecycle

`competition_phase`: `upcoming` → `in_progress` → `ready_to_finalize` → `finalized`  
- **Start Week** captures snapshots (or first score atomically starts the week)  
- Scoring uses locked playing handicap only  
- **Finalize Week** processes eligible `league_scorecards` → `golf_rounds` (unique `league_scorecard_id`) → recalculate touched golfers  
- Safe retry via processing status + unique index  

## Manual adjustment policy (proposed & implemented)

- Append-only `handicap_history` with source `manual_adjustment`  
- Updates current FairCard Handicap  
- **Never** changes active competition snapshots  
- **Not** a permanent override: later eligible finalization may write a `league_finalization` / `tournament_finalization` / calculated estimate from differentials (same as today’s post-tournament behavior after manager approval)  
- Official handicap status remains non-overwriteable  

If you want manual adjustments to permanently block automatic recalculation until explicitly cleared, that is a methodology policy change — request approval before implementing.

## Guests

Remain in `clubhouse_guest_golfers` / `guest_golf_rounds`. Never enter `golf_rounds` or FairCard Handicap.

## Production backfill (plan only — not run)

1. Read-only inventory of completed `league_scorecards`  
2. Eligibility + ratings analysis  
3. Dry-run proposed `golf_rounds` + HCP deltas  
4. Backup / PITR check  
5. Insert missing rounds; chronological recompute  
6. **Do not** rewrite historical `playing_handicap` / published nets by default  
7. Separate explicit approval required  

## Known limitations

1. Per-round tournament PH for **different courses/tees** table exists (`tournament_round_handicap_snapshots`); full multi-tee wiring beyond tournament-level tee is partial — frozen **index** is tournament-wide today; round PH currently follows registration lock unless round snapshots are populated.  
2. Individual golfer handicap detail graph UI is scaffolded on the Handicaps page; history table + exports are live. Expand graph filters in a follow-up polish pass if needed.  
3. Chronological retroactive substitute recompute after a **finalized** week should void/recreate `golf_rounds` then call the engine — ownership transfer exists; full re-finalize/retry path is the safe processor.  
