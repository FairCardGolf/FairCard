#!/usr/bin/env node
/**
 * Local-only verification for:
 * 1) faircard_approve_membership_handicap clubhouse_id ambiguity fix
 * 2) _ops_backup_* lockdown (RLS forced + revoke app roles)
 *
 * Does not touch production. Requires DATABASE_URL pointing at a local DB
 * with Hub migrations applied (including 20261216_*).
 *
 *   DATABASE_URL=postgresql:///faircard_approve_ops_test?host=/var/run/postgresql \
 *     node scripts/test-approve-handicap-and-ops-backup.mjs
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function expectFail(client, sql, params, match) {
  try {
    await client.query(sql, params);
    throw new Error(`Expected failure matching /${match}/ but query succeeded`);
  } catch (err) {
    const message = String(err.message || err);
    assert(
      new RegExp(match, "i").test(message),
      `Expected error /${match}/, got: ${message}`
    );
  }
}

async function asRole(client, role, fn) {
  await client.query("begin");
  try {
    await client.query(`set local role ${role}`);
    const result = await fn();
    await client.query("rollback");
    return result;
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  assert(url, "Set DATABASE_URL to a local test database");
  assert(
    !/supabase\.co|sbvhjfjrthnopnlagrkf/i.test(url),
    "Refusing: DATABASE_URL looks like production"
  );

  const client = new Client({ connectionString: url });
  await client.connect();
  const report = {
    approve: {},
    opsBackup: {},
  };

  try {
    // --- Fixtures ---
    const clubA = randomUUID();
    const clubB = randomUUID();
    const managerA = randomUUID();
    const managerB = randomUUID();
    const unauthorized = randomUUID();
    const golferOk = randomUUID();
    const golferCross = randomUUID();
    const golferDup = randomUUID();
    const memOk = randomUUID();
    const memCross = randomUUID();
    const memDup = randomUUID();

    const n = String(Math.floor(Math.random() * 9000) + 1000);
    const suffix = randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
    // Clubhouse codes: 3 letters + 4 digits
    const joinA = `ATA${n}`;
    const joinB = `ATB${n}`;
    await client.query("begin");
    await client.query(
      `insert into public.clubhouses (id, name, name_normalized, join_code)
       values
         ($1::uuid, $3, lower($3), $5),
         ($2::uuid, $4, lower($4), $6)`,
      [
        clubA,
        clubB,
        `Approve Test A ${suffix}`,
        `Approve Test B ${suffix}`,
        joinA,
        joinB,
      ]
    );
    await client.query(
      `insert into public.managers (id, username, email, password_hash, first_name, last_name, clubhouse_id, course_name)
       values
         ($1::uuid, $6, $7, 'x', 'A', 'Manager', $3::uuid, $8),
         ($2::uuid, $9, $10, 'x', 'B', 'Manager', $4::uuid, $11),
         ($5::uuid, $12, $13, 'x', 'None', 'Manager', null, 'Unaffiliated')`,
      [
        managerA,
        managerB,
        clubA,
        clubB,
        unauthorized,
        `mgr_a_${suffix.toLowerCase()}`,
        `mgr_a_${suffix.toLowerCase()}@local.test`,
        `Approve Test A ${suffix}`,
        `mgr_b_${suffix.toLowerCase()}`,
        `mgr_b_${suffix.toLowerCase()}@local.test`,
        `Approve Test B ${suffix}`,
        `mgr_none_${suffix.toLowerCase()}`,
        `mgr_none_${suffix.toLowerCase()}@local.test`,
      ]
    );
    await client.query(
      `insert into public.clubhouse_managers (clubhouse_id, manager_id, role)
       values ($1::uuid, $2::uuid, 'owner'), ($3::uuid, $4::uuid, 'owner')
       on conflict do nothing`,
      [clubA, managerA, clubB, managerB]
    );
    await client.query(
      `insert into public.golfers (
         id, faircard_player_id, player_code, email, first_name, last_name,
         faircard_handicap, handicap_status, self_reported_handicap, rounds_played
       ) values
         ($1::uuid, $4, $5, $6, 'Ok', 'Golfer', null, 'pending_review', 12.5, 0),
         ($2::uuid, $7, $8, $9, 'Cross', 'Golfer', null, 'pending_review', 18.0, 0),
         ($3::uuid, $10, $11, $12, 'Dup', 'Golfer', null, 'pending_review', 9.0, 0)`,
      [
        golferOk,
        golferCross,
        golferDup,
        `FC${suffix}OK`,
        `OK${suffix.slice(0, 4)}`,
        `ok_${suffix}@local.test`,
        `FC${suffix}CR`,
        `CR${suffix.slice(0, 4)}`,
        `cross_${suffix}@local.test`,
        `FC${suffix}DP`,
        `DP${suffix.slice(0, 4)}`,
        `dup_${suffix}@local.test`,
      ]
    );
    await client.query(
      `insert into public.clubhouse_memberships (
         id, clubhouse_id, golfer_id, status, handicap_review_status, self_reported_handicap
       ) values
         ($1::uuid, $4::uuid, $7::uuid, 'active', 'pending_review', 12.5),
         ($2::uuid, $5::uuid, $8::uuid, 'active', 'pending_review', 18.0),
         ($3::uuid, $6::uuid, $9::uuid, 'active', 'pending_review', 9.0)`,
      [memOk, memCross, memDup, clubA, clubB, clubA, golferOk, golferCross, golferDup]
    );
    await client.query("commit");

    // --- Approve: success ---
    const ok = await client.query(
      `select * from public.faircard_approve_membership_handicap($1::uuid, $2::uuid, $3::numeric, $4)`,
      [managerA, memOk, 12.5, "local approve smoke"]
    );
    assert(ok.rows.length === 1, "success: expected one row");
    assert(ok.rows[0].updated_global === true, "success: expected global update");
    assert(
      String(ok.rows[0].clubhouse_id) === clubA,
      "success: clubhouse_id mismatch"
    );
    const hist = await client.query(
      `select scope from public.handicap_history where golfer_id = $1::uuid order by changed_at`,
      [golferOk]
    );
    assert(
      hist.rows.map((r) => r.scope).join(",") ===
        "clubhouse_provisional,global",
      `success: unexpected history scopes ${JSON.stringify(hist.rows)}`
    );
    const memAfter = await client.query(
      `select handicap_review_status, provisional_handicap from public.clubhouse_memberships where id = $1::uuid`,
      [memOk]
    );
    assert(
      memAfter.rows[0].handicap_review_status === "manager_approved",
      "success: membership not approved"
    );
    report.approve.success = true;

    // --- Unauthorized (no clubhouse_managers / null clubhouse) ---
    await expectFail(
      client,
      `select * from public.faircard_approve_membership_handicap($1::uuid, $2::uuid, 10, 'x')`,
      [unauthorized, memDup],
      "not authorized|Manager is not authorized"
    );
    report.approve.unauthorized = true;

    // --- Cross-clubhouse ---
    await expectFail(
      client,
      `select * from public.faircard_approve_membership_handicap($1::uuid, $2::uuid, 18, 'x')`,
      [managerA, memCross],
      "Membership not found for this clubhouse"
    );
    const crossStill = await client.query(
      `select handicap_review_status from public.clubhouse_memberships where id = $1::uuid`,
      [memCross]
    );
    assert(
      crossStill.rows[0].handicap_review_status === "pending_review",
      "cross-clubhouse mutated membership"
    );
    report.approve.crossClubhouse = true;

    // --- Duplicate ---
    await client.query(
      `select * from public.faircard_approve_membership_handicap($1::uuid, $2::uuid, 9, 'first')`,
      [managerA, memDup]
    );
    await expectFail(
      client,
      `select * from public.faircard_approve_membership_handicap($1::uuid, $2::uuid, 9, 'second')`,
      [managerA, memDup],
      "already been reviewed"
    );
    report.approve.duplicate = true;

    // --- Ops backup lockdown ---
    const backupName = `_ops_backup_local_${suffix.toLowerCase()}`;
    await client.query(
      `create table if not exists public.${backupName} (
         id uuid primary key default gen_random_uuid(),
         note text not null
       )`
    );
    await client.query(
      `insert into public.${backupName} (note) values ('secret-fingerprint')`
    );
    // Apply lock migration semantics locally (idempotent with file migration)
    await client.query(`
      alter table public.${backupName} enable row level security;
      alter table public.${backupName} force row level security;
      revoke all on table public.${backupName} from public;
      revoke all on table public.${backupName} from anon;
      revoke all on table public.${backupName} from authenticated;
      revoke all on table public.${backupName} from service_role;
      revoke all on table public.${backupName} from faircard_admin;
    `);

    const meta = await client.query(
      `select c.relrowsecurity as rls, c.relforcerowsecurity as forced,
              pg_get_userbyid(c.relowner) as owner
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = $1`,
      [backupName]
    );
    assert(meta.rows[0].rls === true, "ops: rls not enabled");
    assert(meta.rows[0].forced === true, "ops: rls not forced");
    report.opsBackup.rlsForced = true;
    report.opsBackup.owner = meta.rows[0].owner;

    for (const role of [
      "anon",
      "authenticated",
      "service_role",
      "faircard_admin",
    ]) {
      const priv = await client.query(
        `select
           has_table_privilege($1, 'public.${backupName}', 'SELECT') as sel,
           has_table_privilege($1, 'public.${backupName}', 'INSERT') as ins,
           has_table_privilege($1, 'public.${backupName}', 'UPDATE') as upd,
           has_table_privilege($1, 'public.${backupName}', 'DELETE') as del,
           has_table_privilege($1, 'public.${backupName}', 'TRUNCATE') as trunc`,
        [role]
      );
      const p = priv.rows[0];
      assert(
        !p.sel && !p.ins && !p.upd && !p.del && !p.trunc,
        `ops: role ${role} still has privileges ${JSON.stringify(p)}`
      );

      try {
        await client.query("begin");
        await client.query(`set local role ${role}`);
        await client.query(`select note from public.${backupName}`);
        await client.query("rollback");
        throw new Error(`ops: role ${role} was able to SELECT backup rows`);
      } catch (err) {
        await client.query("rollback").catch(() => {});
        const message = String(err.message || err);
        if (/was able to SELECT/i.test(message)) throw err;
        assert(
          /permission denied/i.test(message),
          `ops: role ${role} unexpected error: ${message}`
        );
      }
    }
    report.opsBackup.appRolesDenied = true;

    // Operator recoverability (postgres / BYPASSRLS)
    const recovered = await client.query(
      `select note from public.${backupName}`
    );
    assert(
      recovered.rows[0]?.note === "secret-fingerprint",
      "ops: operator could not read backup"
    );
    report.opsBackup.operatorRecoverable = true;

    // If migration already applied, also assert all existing _ops_backup_* match
    const allOps = await client.query(
      `select c.relname,
              c.relrowsecurity as rls,
              c.relforcerowsecurity as forced,
              has_table_privilege('anon', c.oid, 'SELECT') as anon_sel,
              has_table_privilege('authenticated', c.oid, 'SELECT') as auth_sel,
              has_table_privilege('service_role', c.oid, 'SELECT') as service_sel,
              has_table_privilege('faircard_admin', c.oid, 'SELECT') as admin_sel,
              has_table_privilege('anon', c.oid, 'TRUNCATE') as anon_trunc
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
         and c.relname like '\\_ops\\_backup\\_%' escape '\\'
       order by 1`
    );
    for (const row of allOps.rows) {
      assert(row.rls && row.forced, `ops table ${row.relname} missing forced RLS`);
      assert(
        !row.anon_sel &&
          !row.auth_sel &&
          !row.service_sel &&
          !row.admin_sel &&
          !row.anon_trunc,
        `ops table ${row.relname} still exposed: ${JSON.stringify(row)}`
      );
    }
    report.opsBackup.tablesChecked = allOps.rows.length;

    console.log(JSON.stringify({ ok: true, report }, null, 2));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
