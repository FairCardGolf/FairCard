# Example: Two-day, 36-hole tournament (different tees)

This example is supported by the Manager Hub tournament form and the
per-round playing-handicap path.

## Settings

| Field | Value |
|---|---|
| Name | Lakeside Two-Day Classic |
| Format | Stroke play (net) |
| Rounds | 2 |
| Allowance | 95% |
| Tournament default tee | White (71.2 / 128 / par 72) |

## Round 1 — Day 1

| Field | Value |
|---|---|
| Date | 2026-07-11 |
| Start | 08:00 |
| Tee | Blue |
| Holes | 18 |
| Course rating | 72.4 |
| Slope | 135 |
| Tee par | 72 |

## Round 2 — Day 2

| Field | Value |
|---|---|
| Date | 2026-07-12 |
| Start | 07:30 |
| Tee | White |
| Holes | 18 |
| Course rating | 70.1 |
| Slope | 122 |
| Tee par | 72 |

## Handicap behavior

1. **Start tournament** freezes each golfer’s FairCard Handicap index once
   (`tournament_handicap_snapshots`). That index does not change mid-event.
2. Per-round playing handicaps are derived from the frozen index + each
   round’s tee ratings (`tournament_round_handicap_snapshots`).
3. Scoring uses the round’s playing handicap for nets.
4. Eligible `golf_rounds` are written **only after the entire tournament is
   finalized** — one row per individual scorecard / round.
5. FairCard Handicap recalculation runs after finalize, not after day 1.

## Same-day multi-round variant

Set both rounds to the same date with different start times (e.g. 07:00 and
13:30). Tee / ratings may still differ per round.
