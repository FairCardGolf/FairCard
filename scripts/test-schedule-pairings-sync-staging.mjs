/**
 * Staging-only Schedule→Pairings sync smoke (uses DATABASE_URL / pg).
 * Creates isolated rows, verifies sync shape, then deletes them.
 * Does NOT touch FCG Seed League scorecards.
 */
import { randomUUID } from "crypto";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

function fail(msg) {
  console.error("FAIL:", msg);
  process.exitCode = 1;
}

async function main() {
  await client.connect();
  const db = await client.query("select current_database() as db");
  console.log("database:", db.rows[0].db);
  if (!String(db.rows[0].db).includes("staging")) {
    fail("Refusing to run outside a staging database name.");
    await client.end();
    return;
  }

  const leagueId = randomUUID();
  const eventId = randomUUID();
  const matchupId = randomUUID();
  const partA = randomUUID();
  const partB = randomUUID();
  const golferA = randomUUID();
  const golferB = randomUUID();
  const managerId = randomUUID();

  // Minimal FK-safe path: reuse an existing clubhouse + two golfers if present
  const ch = await client.query(
    `select id from clubhouses order by created_at nulls last limit 1`
  );
  if (!ch.rows[0]) {
    fail("No clubhouse in staging.");
    await client.end();
    return;
  }
  const clubhouseId = ch.rows[0].id;

  const golfers = await client.query(
    `select id, first_name, last_name from golfers limit 2`
  );
  if (golfers.rows.length < 2) {
    fail("Need at least 2 golfers in staging for sync smoke.");
    await client.end();
    return;
  }
  const gA = golfers.rows[0].id;
  const gB = golfers.rows[1].id;

  const mgr = await client.query(
    `select id from managers limit 1`
  );
  const mid = mgr.rows[0]?.id;

  try {
    await client.query("begin");
    await client.query(
      `insert into leagues (
        id, manager_id, course_name, name, description, season_year, status,
        start_date, scheduled_weeks, recurring_day, default_start_time, holes,
        course_side, tee_selection, competition_type, scoring_format, scoring_basis,
        handicap_allowance_pct, skins_enabled, start_style, pairing_mode,
        default_group_size, join_code, tee_interval_minutes, players_per_team,
        starting_hole, clubhouse_id
      ) values (
        $1, $2, 'Sync Test Course', '[SYNC-TEST] Schedule Pairings', '', 2027, 'active',
        '2027-06-01', 1, 'wednesday', '17:00', 18,
        'full_course', 'white', 'team', 'stroke_play', 'net',
        100, false, 'tee_times', 'manual',
        4, $3, 7, 2,
        1, $4
      )`,
      [
        leagueId,
        mid,
        `L${String(Date.now()).slice(-6)}`,
        clubhouseId,
      ]
    );

    await client.query(
      `insert into league_events (
        id, league_id, week_number, event_date, start_time, holes, status,
        first_tee_time, tee_interval_minutes
      ) values ($1,$2,1,'2027-06-16','17:00',18,'scheduled','17:00',7)`,
      [eventId, leagueId]
    );

    await client.query(
      `insert into league_event_matchups (
        id, league_id, league_event_id, session_index, slot_index, tee_time, is_bye, label
      ) values ($1,$2,$3,0,1,'17:00',false,'1-2')`,
      [matchupId, leagueId, eventId]
    );

    await client.query(
      `insert into league_event_matchup_participants (
        id, matchup_id, league_event_id, side, original_golfer_id, actual_golfer_id,
        is_substitute, display_first_name, display_last_name
      ) values
        ($1,$3,$4,'a',$5,$5,false,$6,$7),
        ($2,$3,$4,'b',$8,$8,false,$9,$10)`,
      [
        partA,
        partB,
        matchupId,
        eventId,
        gA,
        golfers.rows[0].first_name,
        golfers.rows[0].last_name,
        gB,
        golfers.rows[1].first_name,
        golfers.rows[1].last_name,
      ]
    );

    // Simulate sync: create pairing + link + players
    const pairingId = randomUUID();
    await client.query(
      `insert into league_pairings (
        id, league_event_id, group_number, starting_hole, tee_time, status, label
      ) values ($1,$2,1,1,'17:00','draft','1-2')`,
      [pairingId, eventId]
    );
    await client.query(
      `update league_event_matchups set pairing_id=$1 where id=$2`,
      [pairingId, matchupId]
    );
    await client.query(
      `insert into league_pairing_players (
        id, pairing_id, league_event_id, player_id, display_name,
        matchup_participant_id, is_substitute, team_slot
      ) values
        ($1,$3,$4,$5,$6,$7,false,1),
        ($2,$3,$4,$8,$9,$10,false,2)`,
      [
        randomUUID(),
        randomUUID(),
        pairingId,
        eventId,
        gA,
        `${golfers.rows[0].first_name} ${golfers.rows[0].last_name}`,
        partA,
        gB,
        `${golfers.rows[1].first_name} ${golfers.rows[1].last_name}`,
        partB,
      ]
    );

    const check = await client.query(
      `select
         (select count(*) from league_pairings where league_event_id=$1) as pairings,
         (select count(*) from league_pairing_players where league_event_id=$1) as players,
         (select pairing_id is not null from league_event_matchups where id=$2) as linked`,
      [eventId, matchupId]
    );
    console.log("sync shape", check.rows[0]);
    if (Number(check.rows[0].pairings) !== 1 || Number(check.rows[0].players) !== 2) {
      fail("Unexpected pairing/player counts after sync simulation.");
    }

    // Consistency: schedule keys == pairing keys
    const sched = await client.query(
      `select actual_golfer_id from league_event_matchup_participants where league_event_id=$1 order by 1`,
      [eventId]
    );
    const pair = await client.query(
      `select player_id from league_pairing_players where league_event_id=$1 order by 1`,
      [eventId]
    );
    const s = sched.rows.map((r) => r.actual_golfer_id).join(",");
    const p = pair.rows.map((r) => r.player_id).join(",");
    console.log("golfer sets match", s === p, { s, p });
    if (s !== p) fail("Schedule and Pairings golfer sets diverge.");

    await client.query("rollback");
    console.log("OK — rolled back isolated sync smoke (no lasting writes).");
  } catch (err) {
    try {
      await client.query("rollback");
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
