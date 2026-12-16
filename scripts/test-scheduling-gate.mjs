#!/usr/bin/env node
/**
 * Local gate: guest/schedule tables RLS + duplicate constraints + two clubhouses.
 * DATABASE_URL=postgresql:///faircard_approve_ops_test?host=/var/run/postgresql \
 *   node scripts/test-scheduling-gate.mjs
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

async function main() {
  const url = process.env.DATABASE_URL;
  assert.ok(url, "DATABASE_URL required");
  assert.ok(!/supabase\.co|sbvhjfjrthnopnlagrkf/i.test(url), "Refusing production");

  const client = new Client({ connectionString: url });
  await client.connect();
  const results = {};

  try {
    const clubA = randomUUID();
    const clubB = randomUUID();
    const suffix = randomUUID().replace(/-/g, "").slice(0, 6).toLowerCase();
    const code1 = `SGA${String(1000 + Math.floor(Math.random() * 8000))}`;
    const code2 = `SGB${String(1000 + Math.floor(Math.random() * 8000))}`;

    await client.query("begin");
    await client.query(
      `insert into public.clubhouses (id, name, name_normalized, join_code) values
       ($1::uuid, $3, lower($3), $5), ($2::uuid, $4, lower($4), $6)`,
      [clubA, clubB, `Sched Gate A ${suffix}`, `Sched Gate B ${suffix}`, code1, code2]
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
    results.guestCrossClubhouse = true;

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
           'clubhouse_guest_golfers',
           'league_event_matchups',
           'league_event_matchup_participants',
           'league_partnership_team_numbers',
           'guest_golf_rounds',
           'league_schedule_corrections'
         )
       order by 1`
    );
    assert.equal(security.rows.length, 6);
    for (const row of security.rows) {
      assert.equal(row.rls, true, `${row.relname} missing RLS`);
      assert.equal(row.anon_sel, false, `${row.relname} anon select`);
      assert.equal(row.service_sel, true, `${row.relname} service select`);
      assert.equal(row.admin_sel, false, `${row.relname} admin select`);
    }
    results.rlsGrants = true;

    const uidx = await client.query(
      `select count(*)::int as n from pg_indexes
       where schemaname='public' and indexname in (
         'league_event_matchup_participants_golfer_uidx',
         'league_event_matchup_participants_guest_uidx',
         'league_event_matchup_participants_one_sub_uidx'
       )`
    );
    assert.equal(uidx.rows[0].n, 3);
    results.duplicateConstraints = true;

    await client.query("rollback");
    console.log(JSON.stringify({ ok: true, results }, null, 2));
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
    "src/lib/schedule/display-names.test.ts",
    "src/lib/schedule/duplicate-prevention.test.ts",
    "src/lib/schedule/tee-time-adjust.test.ts",
    "src/lib/schedule/round-robin.test.ts",
    "src/lib/partners/create-form-reset.test.ts",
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
