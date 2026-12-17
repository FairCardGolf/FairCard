# FairCard Player ID Conversion Assessment

**Status:** Draft for approval — no production IDs changed.

## New format

`CLUBHOUSE_INITIALS (2–5 uppercase letters) + 5 digits`  
Examples: `FCC12345`, `ACC83721`, `SFGC72915`, `FCGT58321`, `FCC00482` (leading zeros kept).

Player IDs are public identifiers. Golfer UUID remains the primary key for all foreign keys.

## Generation rules (implemented in code)

- Prefix from clubhouse name (or stored `player_id_prefix` after migration).
- Digits from secure `crypto.randomInt` (0–99999), zero-padded to 5.
- Globally unique; case-insensitive uniqueness index proposed.
- Permanent once assigned; never reused; managers/golfers cannot edit.
- Issued from the golfer’s **original** clubhouse only.
- Guest golfers do not receive registered Player IDs.
- Mobile registration without a clubhouse: **blocked** until a separate format is approved.

## Proposed schema (not applied)

Migration file: `supabase/migrations/20260424_player_id_prefix_format.sql`

- `clubhouses.player_id_prefix` (2–5 letters, optional)
- `golfers.original_clubhouse_id`
- Relaxed CHECK accepting legacy `FC…` **and** new `PREFIX#####`
- Unique index on `lower(faircard_player_id)`

## Existing production IDs

Do **not** convert automatically. Before any conversion, produce a row-level report:

| Current Player ID | Proposed Player ID | Golfer name | Original clubhouse | Internal UUID unchanged | Records intact |
| --- | --- | --- | --- | --- | --- |
| *(query at approval time)* | *(prefix of original clubhouse + new 5 digits, or mapped)* | … | … | Yes | Yes |

### Recommended conversion approach (when approved)

1. Snapshot `golfers (id, faircard_player_id, …)` and related FKs.
2. For each golfer, resolve original clubhouse (earliest membership / stamped `original_clubhouse_id`).
3. Allocate a new-format ID; write `player_id_aliases (golfer_id, previous_id, replaced_at)` so lookup/recovery by old ID still works.
4. Update `golfers.faircard_player_id` only after aliases exist.
5. Never reassign a retired ID to another golfer.
6. Rollback: restore from snapshot / re-apply previous IDs from aliases.

### Login / recovery impact

- Auth uses manager accounts and (future) golfer auth — not Player ID as a password.
- Join/lookup by `player_code` (6-char) and `faircard_player_id` should accept **aliases** during a transition window if IDs are used for support recovery.

## FCG Test fictional golfers

Safe to re-seed with `FCGT#####` in isolated preview/staging. Production FCG Test rows (if any) still require the same approval table before rewrite.

## Capacity

100,000 IDs per prefix. At ≥90,000 used, allocation throws `PlayerIdCapacityError` instead of silently changing format.
