# League Management Expansion — Architecture Plan

**Branch:** `cursor/league-management-expansion-02a8`  
**Base:** production `main` @ `74a62f3`  
**Status:** Phase A implemented on branch (staging migration applied to `faircard_staging_preprod` only). **No production merge / deploy / migration until explicit approval.**

## Identity inventory (reuse first)

| Concept | Existing identity | Notes |
|---|---|---|
| Golfer | `golfers.id` (UUID) | Immutable |
| Public Player ID | `golfers.faircard_player_id` | Display/registry; never a FK |
| Clubhouse partnership | `clubhouse_partnerships.id` | Immutable; members via join table |
| League team display # | `league_partnership_team_numbers (league_id, partnership_id)` | Stable `#N` per league; not a separate UUID |
| Parent league | `leagues.id` | Immutable |
| League week/event | `league_events.id` | Immutable |
| Matchup | `league_event_matchups.id` | Immutable |
| Pairing | `league_pairings.id` | Preserved across Schedule sync |
| Division | **Not present** | Phase B additive table; optional |
| League-scoped team UUID | **Not present** | Phase B may add `league_teams.id` wrapping partnership for division-scoped team identity without renaming FKs |

**Do not** use names as keys. Display renames must not break scoring history.

## Preserve Schedule → Pairings atomic path

Keep as authoritative:

- `faircard_apply_week_schedule_revision`
- `faircard_apply_season_schedule_revisions`
- `faircard_publish_league_pairings`
- `faircard_start_league_week_tx`
- `faircard_finalize_league_week_tx`
- `schedule_revision` optimistic concurrency
- In-transaction `pg_advisory_xact_lock`

Phase B+ must extend these RPCs (or add sibling RPCs in the **same** transaction style) for `division_id` — never reintroduce sequential PostgREST sync.

## Phase A (this branch slice)

### Schema (additive)

- `leagues.course_side_mode` — `static` \| `alternate` (default `static`)
- `leagues.alternate_start_side` — `front_nine` \| `back_nine` (nullable; required when alternate)
- `league_events.course_side` — `front_nine` \| `back_nine` \| `full_course` (per-week override)
- `league_event_handicap_snapshots.course_side` — optional lock of side used at Start Week

League UI Course Side options map to:

| UI choice | Stored |
|---|---|
| Front 9 | mode=`static`, `course_side=front_nine`, `holes=9` |
| Back 9 | mode=`static`, `course_side=back_nine`, `holes=9` |
| 18 Holes | mode=`static`, `course_side=full_course`, `holes=18` |
| Alternating | mode=`alternate`, `alternate_start_side=…`, events seeded Front/Back |

Week override changes **only** that event’s `course_side` / `holes`; does not rewrite remaining alternate pattern.

### App behavior

- Create/settings preview of alternating pattern
- Schedule toolbar: week / date / side / first tee / interval; **Edit Schedule** + **Auto Generate** above table
- Protected weeks: hide/disable edit controls with clear reason
- Start Week uses clubhouse tee ratings for the event’s course side (no invented ratings)

## Phase B (in progress on this branch)

- `leagues.divisions_enabled` (default false — legacy leagues unchanged)
- `league_divisions` (immutable `id`; display `name` only)
- `league_teams` (immutable league team UUID wrapping `partnership_id`)
- Nullable `division_id` on memberships, matchups, pairings, partnership selections
- Atomic RPCs persist `division_id` / optional `team_*_id`; `p_division_scope` limits deletes to one division
- Hub Divisions tab + Schedule division selector

## Later phases (planned)

- **C:** Points rules + combined team match-play engine + division standings
- **D:** Prize pots, handicap flights, whole-dollar payouts
- **E:** Clone / Archive / Delete league; collapsible Hub sidebar

## Open business-rule questions (stop rather than invent)

1. When combined handicap difference > 9, exact interaction of **extra strokes vs extra hole points** needs confirmation before Phase C ships defaults beyond “configurable”.
2. Whether individual weekly flights must exclude guests / substitutes by default.
3. Whether archiving a division freezes only that division’s weeks or the whole parent season UI.

## Compatibility

- Leagues without divisions continue unchanged.
- Existing static `course_side` leagues get `course_side_mode=static` by default.
- Historical handicap snapshots without `course_side` remain valid; new starts populate the column when present.
