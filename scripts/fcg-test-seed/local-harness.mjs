#!/usr/bin/env node
/**
 * Local-only harness: assumes Hub migrations already applied to DATABASE_URL,
 * inserts a synthetic FCG Test clubhouse + manager, runs seed, verifies counts,
 * runs cleanup, verifies zero seed leftovers.
 *
 * Does not touch production Supabase.
 *
 *   DATABASE_URL=postgres://postgres@localhost/fcg_test_seed_local \
 *     node scripts/fcg-test-seed/local-harness.mjs
 */
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import {
  APPROVED_COUNT,
  FCG_TEST_CLUBHOUSE_ID,
  FCG_TEST_CLUBHOUSE_NAME,
  GOLFER_COUNT,
  LEAGUE_ENROLL_COUNT,
  LEAGUE_NAME,
  LEAGUE_WEEKS,
  PENDING_COUNT,
  SEED_VERSION,
  TOURNAMENT_ENROLL_COUNT,
  TOURNAMENT_NAME,
  EMAIL_DOMAIN,
} from "./constants.mjs";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "../..");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function ensureLocalClubhouse(client) {
  const hash = await bcrypt.hash("LocalOnlyPass1!", 10);
  await client.query(
    `insert into public.clubhouses (id, name, name_normalized, join_code)
     values ($1::uuid, $2, lower($2), 'FTF3327')
     on conflict (id) do update set name = excluded.name`,
    [FCG_TEST_CLUBHOUSE_ID, FCG_TEST_CLUBHOUSE_NAME]
  ).catch(async (err) => {
    // join_code column may require prefix columns from later migrations
    if (!String(err.message).includes("join_code")) throw err;
    await client.query(
      `insert into public.clubhouses (id, name, name_normalized)
       values ($1::uuid, $2, lower($2))
       on conflict (id) do update set name = excluded.name`,
      [FCG_TEST_CLUBHOUSE_ID, FCG_TEST_CLUBHOUSE_NAME]
    );
  });

  // Ensure join_code if column exists and empty
  await client.query(
    `update public.clubhouses
     set join_code = coalesce(nullif(join_code, ''), 'FTF3327'),
         join_code_prefix = coalesce(join_code_prefix, 'FTF')
     where id = $1::uuid`,
    [FCG_TEST_CLUBHOUSE_ID]
  ).catch(() => {});

  let manager = await client.query(
    `select id from public.managers where username = 'fcgtest_seed_local' limit 1`
  );
  let managerId;
  if (manager.rows.length) {
    managerId = manager.rows[0].id;
    await client.query(
      `update public.managers set clubhouse_id = $1::uuid, course_name = $2 where id = $3::uuid`,
      [FCG_TEST_CLUBHOUSE_ID, FCG_TEST_CLUBHOUSE_NAME, managerId]
    );
  } else {
    const ins = await client.query(
      `insert into public.managers (
         username, email, course_name, password_hash, email_verified_at,
         first_name, last_name, clubhouse_id
       ) values (
         'fcgtest_seed_local', 'seed-manager@seed.fcgtest.faircard.local',
         $2, $3, now(), 'Seed', 'Manager', $1::uuid
       ) returning id`,
      [FCG_TEST_CLUBHOUSE_ID, FCG_TEST_CLUBHOUSE_NAME, hash]
    );
    managerId = ins.rows[0].id;
  }

  await client.query(
    `insert into public.clubhouse_managers (clubhouse_id, manager_id, role)
     values ($1::uuid, $2::uuid, 'owner')
     on conflict (clubhouse_id, manager_id) do nothing`,
    [FCG_TEST_CLUBHOUSE_ID, managerId]
  );

  return managerId;
}

function runNode(script) {
  const env = {
    ...process.env,
    LOCAL_SEED: "1",
    FCG_TEST_CLUBHOUSE_ID,
  };
  const res = spawnSync(process.execPath, [join(root, script)], {
    env,
    encoding: "utf8",
  });
  if (res.status !== 0) {
    console.error(res.stdout);
    console.error(res.stderr);
    throw new Error(`${script} failed with status ${res.status}`);
  }
  return res.stdout;
}

async function main() {
  assert(process.env.DATABASE_URL, "DATABASE_URL required");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await ensureLocalClubhouse(client);
  } finally {
    await client.end();
  }

  console.log("--- seed ---");
  const seedOut = runNode("scripts/fcg-test-seed/seed.mjs");
  console.log(seedOut);

  const verify = new Client({ connectionString: process.env.DATABASE_URL });
  await verify.connect();
  try {
    const q = await verify.query(
      `with ch as (select $1::uuid as id),
            g as (
              select id from public.golfers
              where email ilike $2
            )
       select
         (select count(*) from g) as golfers,
         (select count(*) from public.golfers g2
            where g2.id in (select id from g)
              and handicap_status = 'manager_approved') as approved,
         (select count(*) from public.golfers g2
            where g2.id in (select id from g)
              and handicap_status = 'pending_review') as pending,
         (select count(*) from public.clubhouse_memberships m
            where m.clubhouse_id = (select id from ch)
              and m.golfer_id in (select id from g)) as memberships,
         (select count(*) from public.league_memberships lm
            join public.leagues l on l.id = lm.league_id
            where l.name = $3 and lm.status = 'active') as league_members,
         (select count(*) from public.tournament_registrations tr
            join public.tournaments t on t.id = tr.tournament_id
            where t.name = $4 and tr.status = 'registered') as tournament_regs,
         (select count(*) from public.league_events le
            join public.leagues l on l.id = le.league_id
            where l.name = $3) as league_weeks,
         (select count(*) from public.league_scorecards sc
            join public.leagues l on l.id = sc.league_id
            where l.name = $3) as scorecards,
         (select count(*) from public.golf_rounds gr
            where gr.clubhouse_id = (select id from ch)
              and gr.golfer_id in (select id from g)) as rounds`,
      [
        FCG_TEST_CLUBHOUSE_ID,
        `%.${SEED_VERSION.toLowerCase()}@${EMAIL_DOMAIN}`,
        LEAGUE_NAME,
        TOURNAMENT_NAME,
      ]
    );
    const v = q.rows[0];
    assert(Number(v.golfers) === GOLFER_COUNT, `golfers ${v.golfers}`);
    assert(Number(v.approved) === APPROVED_COUNT, `approved ${v.approved}`);
    assert(Number(v.pending) === PENDING_COUNT, `pending ${v.pending}`);
    assert(Number(v.memberships) === GOLFER_COUNT, `memberships`);
    assert(Number(v.league_members) === LEAGUE_ENROLL_COUNT, `league`);
    assert(
      Number(v.tournament_regs) === TOURNAMENT_ENROLL_COUNT,
      `tournament`
    );
    assert(Number(v.league_weeks) === LEAGUE_WEEKS, `weeks`);
    assert(Number(v.scorecards) > 0, "scorecards");
    assert(Number(v.rounds) > 0, "rounds");
    console.log("--- verify after seed ---");
    console.log(JSON.stringify(v, null, 2));

    // Idempotent re-seed
    console.log("--- re-seed (idempotent) ---");
    runNode("scripts/fcg-test-seed/seed.mjs");
    const q2 = await verify.query(
      `select count(*)::int as golfers from public.golfers
       where email ilike $1`,
      [`%.${SEED_VERSION.toLowerCase()}@${EMAIL_DOMAIN}`]
    );
    assert(q2.rows[0].golfers === GOLFER_COUNT, "duplicate golfers on re-seed");

    console.log("--- cleanup ---");
    runNode("scripts/fcg-test-seed/cleanup.mjs");
    const leftover = await verify.query(
      `select
         (select count(*) from public.golfers where email ilike $1) as golfers,
         (select count(*) from public.leagues where name = $2) as leagues,
         (select count(*) from public.tournaments where name = $3) as tournaments`,
      [
        `%.${SEED_VERSION.toLowerCase()}@${EMAIL_DOMAIN}`,
        LEAGUE_NAME,
        TOURNAMENT_NAME,
      ]
    );
    assert(Number(leftover.rows[0].golfers) === 0, "golfers remain");
    assert(Number(leftover.rows[0].leagues) === 0, "league remains");
    assert(Number(leftover.rows[0].tournaments) === 0, "tournament remains");
    console.log("--- cleanup verified ---");
    console.log(JSON.stringify({ ok: true, leftover: leftover.rows[0] }, null, 2));
  } finally {
    await verify.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
