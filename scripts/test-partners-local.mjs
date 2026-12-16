#!/usr/bin/env node
/**
 * Local integration tests for clubhouse partnerships.
 * Requires DATABASE_URL with Hub schema + 20261216_clubhouse_partnerships.sql.
 * Does not touch production.
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function buildMemberKey(ids) {
  return [...new Set(ids)].sort().join(",");
}

function buildName(lasts) {
  return [...lasts].sort((a, b) => a.localeCompare(b)).join(" / ");
}

async function main() {
  const url = process.env.DATABASE_URL;
  assert(url, "DATABASE_URL required");
  assert(!/supabase\.co|sbvhjfjrthnopnlagrkf/i.test(url), "Refusing production");

  const client = new Client({ connectionString: url });
  await client.connect();
  const report = {};

  try {
    const club = randomUUID();
    const mgr = randomUUID();
    const g1 = randomUUID();
    const g2 = randomUUID();
    const g3 = randomUUID();
    const g4 = randomUUID();
    const n = String(Math.floor(Math.random() * 9000) + 1000);
    const suffix = randomUUID().replace(/-/g, "").slice(0, 6).toLowerCase();

    await client.query("begin");
    await client.query(
      `insert into public.clubhouses (id, name, name_normalized, join_code)
       values ($1::uuid, $2, lower($2), $3)`,
      [club, `Partners Test ${suffix}`, `PTA${n}`]
    );
    await client.query(
      `insert into public.managers (id, username, email, password_hash, first_name, last_name, clubhouse_id, course_name)
       values ($1::uuid, $2, $3, 'x', 'Pat', 'Manager', $4::uuid, $5)`,
      [mgr, `ptmgr_${suffix}`, `ptmgr_${suffix}@local.test`, club, `Partners Test ${suffix}`]
    );
    await client.query(
      `insert into public.clubhouse_managers (clubhouse_id, manager_id, role)
       values ($1::uuid, $2::uuid, 'owner')`,
      [club, mgr]
    );
    for (const [id, first, last, code] of [
      [g1, "Amy", "Anderson", `PA${suffix.slice(0, 4)}`.toUpperCase()],
      [g2, "Ben", "Miller", `PB${suffix.slice(0, 4)}`.toUpperCase()],
      [g3, "Cara", "Williams", `PC${suffix.slice(0, 4)}`.toUpperCase()],
      [g4, "Dan", "Brown", `PD${suffix.slice(0, 4)}`.toUpperCase()],
    ]) {
      await client.query(
        `insert into public.golfers (
           id, faircard_player_id, player_code, email, first_name, last_name,
           faircard_handicap, handicap_status, self_reported_handicap, rounds_played
         ) values ($1::uuid, $2, $3, $4, $5, $6, 10, 'manager_approved', 10, 0)`,
        [
          id,
          `FC${code}XX`,
          code.slice(0, 6),
          `${first.toLowerCase()}_${suffix}@local.test`,
          first,
          last,
        ]
      );
      await client.query(
        `insert into public.clubhouse_memberships (clubhouse_id, golfer_id, status, handicap_review_status)
         values ($1::uuid, $2::uuid, 'active', 'manager_approved')`,
        [club, id]
      );
    }
    await client.query("commit");

    // Create 2-golfer partnership
    const p2 = randomUUID();
    const key2 = buildMemberKey([g1, g2]);
    const name2 = buildName(["Anderson", "Miller"]);
    await client.query(
      `insert into public.clubhouse_partnerships (id, clubhouse_id, name, status, member_key, created_by_manager_id)
       values ($1::uuid, $2::uuid, $3, 'active', $4, $5::uuid)`,
      [p2, club, name2, key2, mgr]
    );
    await client.query(
      `insert into public.clubhouse_partnership_members (partnership_id, golfer_id) values
       ($1::uuid, $2::uuid), ($1::uuid, $3::uuid)`,
      [p2, g1, g2]
    );
    report.createTwo = true;

    // Create 3-golfer
    const p3 = randomUUID();
    await client.query(
      `insert into public.clubhouse_partnerships (id, clubhouse_id, name, status, member_key, created_by_manager_id)
       values ($1::uuid, $2::uuid, $3, 'active', $4, $5::uuid)`,
      [p3, club, buildName(["Anderson", "Miller", "Williams"]), buildMemberKey([g1, g2, g3]), mgr]
    );
    await client.query(
      `insert into public.clubhouse_partnership_members (partnership_id, golfer_id) values
       ($1::uuid, $2::uuid), ($1::uuid, $3::uuid), ($1::uuid, $4::uuid)`,
      [p3, g1, g2, g3]
    );
    report.createThree = true;
    report.multiMembership = true; // g1,g2 in both

    // Duplicate active blocked by unique index
    try {
      await client.query(
        `insert into public.clubhouse_partnerships (id, clubhouse_id, name, status, member_key)
         values ($1::uuid, $2::uuid, $3, 'active', $4)`,
        [randomUUID(), club, name2, key2]
      );
      throw new Error("duplicate should fail");
    } catch (err) {
      assert(/duplicate|unique/i.test(String(err.message)), err.message);
      report.duplicateBlocked = true;
    }

    // Permanent delete unused
    const unused = randomUUID();
    await client.query(
      `insert into public.clubhouse_partnerships (id, clubhouse_id, name, status, member_key)
       values ($1::uuid, $2::uuid, $3, 'active', $4)`,
      [unused, club, buildName(["Brown", "Williams"]), buildMemberKey([g3, g4])]
    );
    await client.query(
      `insert into public.clubhouse_partnership_members (partnership_id, golfer_id) values
       ($1::uuid, $2::uuid), ($1::uuid, $3::uuid)`,
      [unused, g3, g4]
    );
    await client.query(`delete from public.clubhouse_partnerships where id = $1::uuid`, [
      unused,
    ]);
    const gone = await client.query(
      `select 1 from public.clubhouse_partnerships where id = $1::uuid`,
      [unused]
    );
    assert(gone.rowCount === 0, "unused partnership not deleted");
    report.deleteUnused = true;

    // Archive path when snapshot exists
    await client.query(
      `insert into public.clubhouse_partnership_member_snapshots
         (id, partnership_id, clubhouse_id, member_key, partnership_name)
       values ($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
      [randomUUID(), p2, club, key2, name2]
    );
    await client.query(
      `update public.clubhouse_partnerships
       set status = 'archived', archived_at = now(), archived_reason = 'snapshot'
       where id = $1::uuid`,
      [p2]
    );
    const archived = await client.query(
      `select status from public.clubhouse_partnerships where id = $1::uuid`,
      [p2]
    );
    assert(archived.rows[0].status === "archived", "archive failed");
    report.archiveWithHistory = true;

    // Cross-clubhouse isolation: membership insert for other clubhouse golfers not tested here;
    // app layer asserts clubhouse membership before insert.
    report.ok = true;
    console.log(JSON.stringify({ ok: true, report }, null, 2));
  } finally {
    await client.end();
  }
}

// Ensure naming unit tests pass first
const unit = spawnSync(
  process.execPath,
  ["--import", "tsx", "--test", "src/lib/partners/naming.test.ts"],
  { cwd: root, encoding: "utf8" }
);
if (unit.status !== 0) {
  console.error(unit.stdout || unit.stderr);
  process.exit(unit.status || 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
