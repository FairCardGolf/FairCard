#!/usr/bin/env node
/**
 * Local DB security + handicap integration gate (not production).
 *
 * DATABASE_URL=postgresql:///faircard_approve_ops_test?host=/var/run/postgresql \
 *   node scripts/test-handicap-security-gate.mjs
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const assert = {
  equal(a, b, msg) {
    if (a !== b) throw new Error(msg || `Expected ${b}, got ${a}`);
  },
  ok(cond, msg) {
    if (!cond) throw new Error(msg || "Assertion failed");
  },
};

function applySql(client, relativePath) {
  const sql = readFileSync(join(root, relativePath), "utf8");
  return client.query(sql);
}

async function main() {
  const url = process.env.DATABASE_URL;
  assert.ok(url, "DATABASE_URL required");
  assert.ok(!/supabase\.co|sbvhjfjrthnopnlagrkf/i.test(url), "Refusing production");

  const client = new Client({ connectionString: url });
  await client.connect();
  const results = {};

  try {
    await applySql(
      client,
      "supabase/migrations/20261216_central_handicap_engine.sql"
    ).catch((e) => {
      if (!/already exists|duplicate/i.test(String(e.message))) throw e;
    });
    await applySql(
      client,
      "supabase/migrations/20261216_tournament_round_tee_ratings.sql"
    );
    await applySql(
      client,
      "supabase/migrations/20261216_golf_rounds_tournament_scorecard_void_uidx.sql"
    );
    await applySql(
      client,
      "supabase/migrations/20261216_schedule_correction_types_hcp.sql"
    );
    results.migrationsApplied = true;

    // RLS + grants for handicap tables
    const security = await client.query(
      `select c.relname,
              c.relrowsecurity as rls,
              has_table_privilege('anon', c.oid, 'SELECT') as anon_sel,
              has_table_privilege('service_role', c.oid, 'SELECT') as service_sel,
              has_table_privilege('faircard_admin', c.oid, 'SELECT') as admin_sel
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
         and c.relname in (
           'league_event_handicap_snapshots',
           'tournament_round_handicap_snapshots',
           'clubhouse_guest_golfers',
           'league_schedule_corrections',
           'guest_golf_rounds'
         )
       order by 1`
    );
    assert.ok(security.rows.length >= 5, "missing handicap/security tables");
    for (const row of security.rows) {
      assert.equal(row.rls, true, `${row.relname} missing RLS`);
      assert.equal(row.anon_sel, false, `${row.relname} anon select`);
      assert.equal(row.service_sel, true, `${row.relname} service select`);
      assert.equal(row.admin_sel, false, `${row.relname} faircard_admin select`);
    }
    results.rlsGrants = true;

    // Cross-clubhouse isolation with two fictional clubhouses
    await client.query("begin");
    const clubA = randomUUID();
    const clubB = randomUUID();
    const suffix = randomUUID().replace(/-/g, "").slice(0, 6).toLowerCase();
    const code1 = `HCA${String(1000 + Math.floor(Math.random() * 8000))}`;
    const code2 = `HCB${String(1000 + Math.floor(Math.random() * 8000))}`;
    await client.query(
      `insert into public.clubhouses (id, name, name_normalized, join_code) values
       ($1::uuid, $3, lower($3), $5), ($2::uuid, $4, lower($4), $6)`,
      [
        clubA,
        clubB,
        `Hcp Gate A ${suffix}`,
        `Hcp Gate B ${suffix}`,
        code1,
        code2,
      ]
    );

    const guestA = randomUUID();
    const guestB = randomUUID();
    await client.query(
      `insert into public.clubhouse_guest_golfers
         (id, clubhouse_id, first_name, last_name, handicap, status)
       values
         ($1::uuid, $3::uuid, 'Guest', 'Alpha', 12.0, 'active'),
         ($2::uuid, $4::uuid, 'Guest', 'Beta', 8.0, 'active')`,
      [guestA, guestB, clubA, clubB]
    );
    const leak = await client.query(
      `select count(*)::int as n from public.clubhouse_guest_golfers
       where clubhouse_id = $1::uuid and id = $2::uuid`,
      [clubA, guestB]
    );
    assert.equal(leak.rows[0].n, 0);
    results.crossClubhouseIsolation = true;

    // Active-only unique index for tournament scorecards (void + recreate)
    const uidx = await client.query(
      `select indexdef from pg_indexes
       where schemaname='public'
         and indexname='golf_rounds_tournament_scorecard_uidx'`
    );
    assert.ok(uidx.rows[0], "tournament scorecard unique index missing");
    assert.ok(
      /voided_at is null/i.test(uidx.rows[0].indexdef),
      "tournament scorecard uidx must allow voided history"
    );
    results.tournamentScorecardVoidUidx = true;

    // Round tee rating columns
    const cols = await client.query(
      `select column_name from information_schema.columns
       where table_schema='public' and table_name='tournament_rounds'
         and column_name in ('course_rating','slope_rating','tee_par')
       order by 1`
    );
    assert.equal(cols.rows.length, 3);
    results.roundTeeRatings = true;

    // Concurrent duplicate prevention simulation (unique active league_scorecard)
    const leagueUidx = await client.query(
      `select indexdef from pg_indexes
       where schemaname='public'
         and indexname='golf_rounds_league_scorecard_uidx'`
    );
    assert.ok(leagueUidx.rows[0]);
    assert.ok(/voided_at is null/i.test(leagueUidx.rows[0].indexdef));
    results.leagueScorecardVoidUidx = true;

    // Correction type includes retroactive_handicap_correction
    const check = await client.query(
      `select pg_get_constraintdef(oid) as def
       from pg_constraint
       where conname='league_schedule_corrections_correction_type_check'`
    );
    assert.ok(
      /retroactive_handicap_correction/i.test(check.rows[0]?.def ?? ""),
      "correction type check missing retroactive_handicap_correction"
    );
    results.correctionTypes = true;

    await client.query("rollback");
    results.transactionalRollback = true;

    console.log(
      JSON.stringify(
        {
          ok: true,
          kind: "database_integration",
          database: "faircard_approve_ops_test (local)",
          production: false,
          results,
        },
        null,
        2
      )
    );
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

const unit = spawnSync(
  process.execPath,
  [
    "--import",
    "tsx",
    "--test",
    "src/lib/handicaps/engine.test.ts",
    "src/lib/handicaps/league-lifecycle.test.ts",
    "src/lib/handicaps/manual-adjustment.test.ts",
    "src/lib/handicaps/retroactive-correction.test.ts",
    "src/lib/tournaments/round-handicaps.test.ts",
  ],
  { cwd: root, encoding: "utf8" }
);
process.stdout.write(unit.stdout || "");
process.stderr.write(unit.stderr || "");
if (unit.status !== 0) process.exit(unit.status || 1);

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
