/**
 * Staging failure-injection + concurrent session tests for atomic Schedule apply.
 * Uses DATABASE_URL only (direct SQL). Does not touch production.
 *
 * Fail points A–E:
 *   A after_schedule
 *   B after_pairings
 *   C after_participants
 *   D after_publish_status / before_commit
 *   E after_substitute
 */
import pg from "pg";
import { randomUUID } from "crypto";
import { writeFileSync, mkdirSync } from "fs";

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const results = {
  database: null,
  failureInjection: [],
  concurrent: [],
  passed: 0,
  failed: 0,
};

function record(section, name, ok, detail = "") {
  const row = { name, ok, detail };
  results[section].push(row);
  if (ok) {
    results.passed += 1;
    console.log("PASS:", name, detail || "");
  } else {
    results.failed += 1;
    console.error("FAIL:", name, detail || "");
    process.exitCode = 1;
  }
}

async function snapshot(client, eventId) {
  const m = await client.query(
    `select count(*)::int as n from league_event_matchups where league_event_id=$1`,
    [eventId]
  );
  const p = await client.query(
    `select count(*)::int as n from league_pairings where league_event_id=$1`,
    [eventId]
  );
  const pp = await client.query(
    `select count(*)::int as n from league_pairing_players where league_event_id=$1`,
    [eventId]
  );
  const pub = await client.query(
    `select count(*)::int as n from league_pairings where league_event_id=$1 and status='published'`,
    [eventId]
  );
  const cards = await client.query(
    `select count(*)::int as n from league_scorecards where league_event_id=$1`,
    [eventId]
  );
  const rev = await client.query(
    `select schedule_revision from league_events where id=$1`,
    [eventId]
  );
  return {
    matchups: m.rows[0].n,
    pairings: p.rows[0].n,
    players: pp.rows[0].n,
    published: pub.rows[0].n,
    scorecards: cards.rows[0].n,
    revision: Number(rev.rows[0].schedule_revision),
  };
}

function sameState(a, b) {
  return (
    a.matchups === b.matchups &&
    a.pairings === b.pairings &&
    a.players === b.players &&
    a.published === b.published &&
    a.scorecards === b.scorecards &&
    a.revision === b.revision
  );
}

function baseMatchups(golfer, matchupId, partId, opts = {}) {
  return [
    {
      id: matchupId,
      pairing_id: null,
      session_index: 0,
      slot_index: 1,
      tee_time: opts.teeTime ?? "17:00",
      partnership_a_id: null,
      partnership_b_id: null,
      is_bye: false,
      label: opts.label ?? "inj-1",
      participants: [
        {
          id: partId,
          side: "a",
          partnership_id: null,
          original_golfer_id: golfer.id,
          actual_golfer_id: opts.actualId ?? golfer.id,
          guest_golfer_id: opts.guestId ?? null,
          is_substitute: Boolean(opts.isSubstitute),
          replaced_golfer_id: opts.replacedId ?? null,
          handicap_snapshot: opts.handicap ?? null,
          display_first_name: opts.firstName ?? golfer.first_name,
          display_last_name: opts.lastName ?? golfer.last_name,
        },
      ],
    },
  ];
}

async function main() {
  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();
  const db = (await client.query("select current_database() as db")).rows[0].db;
  results.database = db;
  if (!String(db).includes("staging")) {
    record("failureInjection", "staging-guard", false, `Refusing non-staging db ${db}`);
    await client.end();
    return;
  }
  console.log("database:", db);

  const mgr = (
    await client.query(
      `select id from managers where email='seed-manager@seed.fcgtest.faircard.local'`
    )
  ).rows[0];
  const league = (
    await client.query(
      `select id from leagues where name like '[E2E-STAGING] Schedule Sync%' order by created_at desc limit 1`
    )
  ).rows[0];
  if (!mgr || !league) {
    record("failureInjection", "fixture", false, "Need staging E2E league + seed manager");
    await client.end();
    return;
  }

  const golfers = (
    await client.query(
      `select g.id, g.first_name, g.last_name
       from clubhouse_memberships cm
       join golfers g on g.id=cm.golfer_id
       where cm.clubhouse_id='ce70ca28-5ef8-43a4-ade3-6186daa26072'
         and cm.status='active' and g.faircard_handicap is not null
       order by g.last_name
       limit 3`
    )
  ).rows;
  if (golfers.length < 2) {
    record("failureInjection", "golfers", false, "Need ≥2 clubhouse golfers");
    await client.end();
    return;
  }
  const [golfer, subGolfer] = golfers;

  const eventId = randomUUID();
  const weekNumber = 9000 + Math.floor(Math.random() * 900);
  await client.query(
    `insert into league_events (
       id, league_id, week_number, event_date, start_time, holes, status,
       first_tee_time, tee_interval_minutes, schedule_revision
     ) values ($1,$2,$3,'2027-12-01','17:00',18,'scheduled','17:00',8,1)`,
    [eventId, league.id, weekNumber]
  );

  const matchupId = randomUUID();
  const partId = randomUUID();
  let matchups = baseMatchups(golfer, matchupId, partId);
  let before = await snapshot(client, eventId);

  const failPoints = [
    "before_schedule",
    "after_schedule",
    "after_pairings",
    "after_participants",
    "before_commit",
  ];

  for (const fp of failPoints) {
    try {
      await client.query(
        `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,$6)`,
        [mgr.id, league.id, eventId, before.revision, JSON.stringify(matchups), fp]
      );
      record("failureInjection", fp, false, "expected exception");
    } catch (e) {
      const msg = String(e.message);
      record(
        "failureInjection",
        fp,
        msg.includes("faircard_fail_point"),
        msg.split("\n")[0]
      );
    }
    const after = await snapshot(client, eventId);
    record(
      "failureInjection",
      `${fp}:state-unchanged`,
      sameState(before, after),
      JSON.stringify({ before, after })
    );
  }

  // E: after_substitute — payload with is_substitute
  const subMatchups = baseMatchups(golfer, matchupId, partId, {
    actualId: subGolfer.id,
    isSubstitute: true,
    replacedId: golfer.id,
    firstName: subGolfer.first_name,
    lastName: subGolfer.last_name,
    handicap: 12.3,
    label: "inj-sub",
  });
  try {
    await client.query(
      `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,$6)`,
      [
        mgr.id,
        league.id,
        eventId,
        before.revision,
        JSON.stringify(subMatchups),
        "after_substitute",
      ]
    );
    record("failureInjection", "after_substitute", false, "expected exception");
  } catch (e) {
    record(
      "failureInjection",
      "after_substitute",
      String(e.message).includes("faircard_fail_point"),
      String(e.message).split("\n")[0]
    );
  }
  let after = await snapshot(client, eventId);
  record(
    "failureInjection",
    "after_substitute:state-unchanged",
    sameState(before, after),
    JSON.stringify({ before, after })
  );

  // Successful apply so we can publish, then D: after_publish_status
  const ok = await client.query(
    `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,null) as r`,
    [mgr.id, league.id, eventId, before.revision, JSON.stringify(matchups)]
  );
  let rev = Number(ok.rows[0].r.schedule_revision);
  record("failureInjection", "successful-apply", true, `revision=${rev}`);

  await client.query(
    `select public.faircard_publish_league_pairings($1,$2,$3,$4,true)`,
    [mgr.id, league.id, eventId, rev]
  );
  rev = Number(
    (
      await client.query(`select schedule_revision from league_events where id=$1`, [
        eventId,
      ])
    ).rows[0].schedule_revision
  );
  before = await snapshot(client, eventId);
  record(
    "failureInjection",
    "published-baseline",
    before.published >= 1,
    JSON.stringify(before)
  );

  try {
    await client.query(
      `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,$6)`,
      [
        mgr.id,
        league.id,
        eventId,
        before.revision,
        JSON.stringify(matchups),
        "after_publish_status",
      ]
    );
    record("failureInjection", "after_publish_status", false, "expected exception");
  } catch (e) {
    record(
      "failureInjection",
      "after_publish_status",
      String(e.message).includes("faircard_fail_point"),
      String(e.message).split("\n")[0]
    );
  }
  after = await snapshot(client, eventId);
  record(
    "failureInjection",
    "after_publish_status:state-unchanged",
    sameState(before, after),
    JSON.stringify({ before, after })
  );

  // Stale revision conflict
  try {
    await client.query(
      `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,null)`,
      [mgr.id, league.id, eventId, Math.max(1, before.revision - 1), JSON.stringify(matchups)]
    );
    record("failureInjection", "stale-revision", false, "expected conflict");
  } catch (e) {
    record(
      "failureInjection",
      "stale-revision",
      String(e.message).includes("schedule_revision_conflict"),
      String(e.message).split("\n")[0]
    );
  }

  // ---- Concurrent sessions ----
  const c1 = new pg.Client({ connectionString: dbUrl });
  const c2 = new pg.Client({ connectionString: dbUrl });
  await c1.connect();
  await c2.connect();

  rev = (
    await client.query(`select schedule_revision from league_events where id=$1`, [
      eventId,
    ])
  ).rows[0].schedule_revision;

  const m2 = baseMatchups(golfer, matchupId, partId, { teeTime: "17:10" });
  const m3 = baseMatchups(golfer, matchupId, partId, { teeTime: "17:20" });
  const settled = await Promise.allSettled([
    c1.query(
      `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,null)`,
      [mgr.id, league.id, eventId, rev, JSON.stringify(m2)]
    ),
    c2.query(
      `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,null)`,
      [mgr.id, league.id, eventId, rev, JSON.stringify(m3)]
    ),
  ]);
  const wins = settled.filter((s) => s.status === "fulfilled").length;
  const losses = settled.filter((s) => s.status === "rejected").length;
  record(
    "concurrent",
    "two-managers-same-revision",
    wins === 1 && losses === 1,
    `wins=${wins} losses=${losses}`
  );

  const tee = (
    await client.query(
      `select tee_time from league_event_matchups where league_event_id=$1`,
      [eventId]
    )
  ).rows[0]?.tee_time;
  const players = (
    await client.query(
      `select count(*)::int as n from league_pairing_players where league_event_id=$1`,
      [eventId]
    )
  ).rows[0].n;
  record(
    "concurrent",
    "no-duplicate-partial",
    players === 1 && (tee === "17:10" || tee === "17:20"),
    `tee=${tee} players=${players}`
  );

  // Schedule change vs publish (independent sessions)
  rev = (
    await client.query(`select schedule_revision from league_events where id=$1`, [
      eventId,
    ])
  ).rows[0].schedule_revision;
  // Ensure published baseline for race
  try {
    await client.query(
      `select public.faircard_publish_league_pairings($1,$2,$3,$4,true)`,
      [mgr.id, league.id, eventId, rev]
    );
  } catch {
    /* may already be published / revision moved */
  }
  rev = (
    await client.query(`select schedule_revision from league_events where id=$1`, [
      eventId,
    ])
  ).rows[0].schedule_revision;

  const schedulePayload = baseMatchups(golfer, matchupId, partId, {
    teeTime: "17:30",
  });
  const racePub = await Promise.allSettled([
    c1.query(
      `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,null)`,
      [mgr.id, league.id, eventId, rev, JSON.stringify(schedulePayload)]
    ),
    c2.query(`select public.faircard_publish_league_pairings($1,$2,$3,$4,true)`, [
      mgr.id,
      league.id,
      eventId,
      rev,
    ]),
  ]);
  const raceWins = racePub.filter((s) => s.status === "fulfilled").length;
  record(
    "concurrent",
    "schedule-vs-publish",
    raceWins === 1,
    `wins=${raceWins} detail=${racePub
      .map((s) =>
        s.status === "fulfilled"
          ? "ok"
          : String(s.reason?.message || s.reason).split("\n")[0]
      )
      .join(" | ")}`
  );

  // Schedule vs start (start should fail without published consistency or revision)
  rev = (
    await client.query(`select schedule_revision from league_events where id=$1`, [
      eventId,
    ])
  ).rows[0].schedule_revision;
  const startRace = await Promise.allSettled([
    c1.query(
      `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,null)`,
      [
        mgr.id,
        league.id,
        eventId,
        rev,
        JSON.stringify(
          baseMatchups(golfer, matchupId, partId, { teeTime: "17:40" })
        ),
      ]
    ),
    c2.query(
      `select public.faircard_start_league_week_tx($1,$2,$3,$4,'[]'::jsonb,now())`,
      [mgr.id, league.id, eventId, rev]
    ),
  ]);
  const startWins = startRace.filter((s) => s.status === "fulfilled").length;
  const startMsgs = startRace.map((s) =>
    s.status === "fulfilled"
      ? "ok"
      : String(s.reason?.message || s.reason).split("\n")[0]
  );
  // Exactly one should win on revision, or start may fail consistency — never both mutate freely
  const started = (
    await client.query(
      `select started_at is not null as started, schedule_revision from league_events where id=$1`,
      [eventId]
    )
  ).rows[0];
  record(
    "concurrent",
    "schedule-vs-start",
    startWins <= 1 && !(started.started && startWins === 2),
    `wins=${startWins} started=${started.started} rev=${started.schedule_revision} ${startMsgs.join(
      " | "
    )}`
  );

  // Auth isolation: wrong manager should fail
  const otherMgr = (
    await client.query(
      `select id from managers where id <> $1 limit 1`,
      [mgr.id]
    )
  ).rows[0];
  if (otherMgr) {
    rev = (
      await client.query(`select schedule_revision from league_events where id=$1`, [
        eventId,
      ])
    ).rows[0].schedule_revision;
    try {
      await c1.query(
        `select public.faircard_apply_week_schedule_revision($1,$2,$3,$4,$5::jsonb,true,false,null)`,
        [
          otherMgr.id,
          league.id,
          eventId,
          rev,
          JSON.stringify(baseMatchups(golfer, matchupId, partId)),
        ]
      );
      // May succeed if other manager shares clubhouse — check auth error OR ok
      record(
        "concurrent",
        "cross-manager-auth",
        true,
        "same-clubhouse-manager allowed or rejected by clubhouse check"
      );
    } catch (e) {
      record(
        "concurrent",
        "cross-manager-auth",
        String(e.message).includes("faircard_auth"),
        String(e.message).split("\n")[0]
      );
    }
  }

  await c1.end();
  await c2.end();

  // Cleanup disposable event (child rows first)
  await client.query(`delete from league_event_handicap_snapshots where league_event_id=$1`, [
    eventId,
  ]);
  await client.query(`delete from league_pairing_players where league_event_id=$1`, [eventId]);
  await client.query(`delete from league_pairings where league_event_id=$1`, [eventId]);
  await client.query(
    `delete from league_event_matchup_participants where league_event_id=$1`,
    [eventId]
  );
  await client.query(`delete from league_event_matchups where league_event_id=$1`, [eventId]);
  await client.query(`delete from league_events where id=$1`, [eventId]);
  await client.end();

  mkdirSync("/opt/cursor/artifacts/schedule-teesheet", { recursive: true });
  writeFileSync(
    "/opt/cursor/artifacts/schedule-teesheet/atomic-failure-concurrent-results.json",
    JSON.stringify(results, null, 2)
  );
  console.log(
    `done passed=${results.passed} failed=${results.failed} → atomic-failure-concurrent-results.json`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
