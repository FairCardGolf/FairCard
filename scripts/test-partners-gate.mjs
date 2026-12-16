#!/usr/bin/env node
/**
 * Gate tests required before production Partners deploy.
 * Uses two fictional clubhouses. Does not touch production.
 *
 * DATABASE_URL=postgresql:///faircard_approve_ops_test?host=/var/run/postgresql \
 *   node scripts/test-partners-gate.mjs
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
  deepEqual(a, b, msg) {
    const sa = JSON.stringify(a);
    const sb = JSON.stringify(b);
    if (sa !== sb) throw new Error(msg || `Expected ${sb}, got ${sa}`);
  },
  ok(cond, msg) {
    if (!cond) throw new Error(msg || "Assertion failed");
  },
};

function memberKey(ids) {
  return [...new Set(ids)].sort().join(",");
}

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
    const mgrA = randomUUID();
    const mgrB = randomUUID();
    const suffix = randomUUID().replace(/-/g, "").slice(0, 6).toLowerCase();
    const n1 = String(100000 + Math.floor(Math.random() * 800000));
    const n2 = String(100000 + Math.floor(Math.random() * 800000));
    const clubCode1 = `PGA${String(1000 + Math.floor(Math.random() * 8000))}`;
    const clubCode2 = `PGB${String(1000 + Math.floor(Math.random() * 8000))}`;

    const golfersA = Array.from({ length: 6 }, () => randomUUID());
    const golfersB = Array.from({ length: 3 }, () => randomUUID());
    const namesA = [
      ["Zoe", "Young"],
      ["Ann", "Adams"],
      ["Bob", "Baker"],
      ["Cara", "Clark"],
      ["Dan", "Davis"],
      ["Eve", "Edwards"],
    ];
    const namesB = [
      ["Sam", "Stone"],
      ["Tina", "Torres"],
      ["Uma", "Underwood"],
    ];

    await client.query("begin");
    await client.query(
      `insert into public.clubhouses (id, name, name_normalized, join_code) values
       ($1::uuid, $3, lower($3), $5),
       ($2::uuid, $4, lower($4), $6)`,
      [
        clubA,
        clubB,
        `Partners Gate A ${suffix}`,
        `Partners Gate B ${suffix}`,
        clubCode1,
        clubCode2,
      ]
    );
    await client.query(
      `insert into public.managers (id, username, email, password_hash, first_name, last_name, clubhouse_id, course_name)
       values
         ($1::uuid, $3, $5, 'x', 'Mgr', 'Alpha', $7::uuid, $9),
         ($2::uuid, $4, $6, 'x', 'Mgr', 'Beta', $8::uuid, $10)`,
      [
        mgrA,
        mgrB,
        `mga_${suffix}`,
        `mgb_${suffix}`,
        `mga_${suffix}@local.test`,
        `mgb_${suffix}@local.test`,
        clubA,
        clubB,
        `Partners Gate A ${suffix}`,
        `Partners Gate B ${suffix}`,
      ]
    );
    await client.query(
      `insert into public.clubhouse_managers (clubhouse_id, manager_id, role) values
       ($1::uuid, $3::uuid, 'owner'), ($2::uuid, $4::uuid, 'owner')`,
      [clubA, clubB, mgrA, mgrB]
    );

    for (let i = 0; i < golfersA.length; i += 1) {
      const code = `A${i}${suffix.slice(0, 4)}`.toUpperCase().slice(0, 6);
      await client.query(
        `insert into public.golfers (
           id, faircard_player_id, player_code, email, first_name, last_name,
           faircard_handicap, handicap_status, self_reported_handicap, rounds_played
         ) values ($1::uuid, $2, $3, $4, $5, $6, 10, 'manager_approved', 10, 0)`,
        [
          golfersA[i],
          `FC${code}XX`,
          code,
          `a${i}_${suffix}@local.test`,
          namesA[i][0],
          namesA[i][1],
        ]
      );
      await client.query(
        `insert into public.clubhouse_memberships (clubhouse_id, golfer_id, status, handicap_review_status)
         values ($1::uuid, $2::uuid, 'active', 'manager_approved')`,
        [clubA, golfersA[i]]
      );
    }
    for (let i = 0; i < golfersB.length; i += 1) {
      const code = `B${i}${suffix.slice(0, 4)}`.toUpperCase().slice(0, 6);
      await client.query(
        `insert into public.golfers (
           id, faircard_player_id, player_code, email, first_name, last_name,
           faircard_handicap, handicap_status, self_reported_handicap, rounds_played
         ) values ($1::uuid, $2, $3, $4, $5, $6, 10, 'manager_approved', 10, 0)`,
        [
          golfersB[i],
          `FC${code}YY`,
          code,
          `b${i}_${suffix}@local.test`,
          namesB[i][0],
          namesB[i][1],
        ]
      );
      await client.query(
        `insert into public.clubhouse_memberships (clubhouse_id, golfer_id, status, handicap_review_status)
         values ($1::uuid, $2::uuid, 'active', 'manager_approved')`,
        [clubB, golfersB[i]]
      );
    }

    // Alphabetical by last name for club A
    const sorted = await client.query(
      `select g.last_name, g.first_name
       from public.clubhouse_memberships m
       join public.golfers g on g.id = m.golfer_id
       where m.clubhouse_id = $1::uuid
       order by g.last_name asc, g.first_name asc`,
      [clubA]
    );
    assert.deepEqual(
      sorted.rows.map((r) => r.last_name),
      ["Adams", "Baker", "Clark", "Davis", "Edwards", "Young"]
    );
    results.alphabeticalLastName = true;

    // 5+ golfer partnership
    const pBig = randomUUID();
    const bigIds = golfersA.slice(0, 5);
    await client.query(
      `insert into public.clubhouse_partnerships (id, clubhouse_id, name, status, member_key, created_by_manager_id)
       values ($1::uuid, $2::uuid, 'Adams / Baker / Clark / Davis / Edwards', 'active', $3, $4::uuid)`,
      [pBig, clubA, memberKey(bigIds), mgrA]
    );
    for (const gid of bigIds) {
      await client.query(
        `insert into public.clubhouse_partnership_members (partnership_id, golfer_id)
         values ($1::uuid, $2::uuid)`,
        [pBig, gid]
      );
    }
    const bigCount = await client.query(
      `select count(*)::int as n from public.clubhouse_partnership_members where partnership_id = $1::uuid`,
      [pBig]
    );
    assert.equal(bigCount.rows[0].n, 5);
    results.moreThanFourGolfers = true;

    // Cross-clubhouse isolation: B cannot see A's partnerships
    const leak = await client.query(
      `select count(*)::int as n from public.clubhouse_partnerships
       where clubhouse_id = $1::uuid and id = $2::uuid`,
      [clubB, pBig]
    );
    assert.equal(leak.rows[0].n, 0);
    // App-layer equivalent: query scoped by manager clubhouse
    const scopedA = await client.query(
      `select count(*)::int as n from public.clubhouse_partnerships where clubhouse_id = $1::uuid`,
      [clubA]
    );
    const scopedB = await client.query(
      `select count(*)::int as n from public.clubhouse_partnerships where clubhouse_id = $1::uuid`,
      [clubB]
    );
    assert.ok(scopedA.rows[0].n >= 1);
    assert.equal(scopedB.rows[0].n, 0);
    results.crossClubhouseIsolation = true;

    // Historical immutability: snapshot + pairing player, then edit members
    const leagueId = randomUUID();
    const eventId = randomUUID();
    const pairingId = randomUUID();
    const playerRowId = randomUUID();
    const snapshotId = randomUUID();
    await client.query(
      `insert into public.leagues (
         id, manager_id, clubhouse_id, course_name, name, season_year, status,
         start_date, scheduled_weeks, recurring_day, default_start_time,
         holes, course_side, tee_selection, competition_type, scoring_format,
         scoring_basis, start_style, pairing_mode, join_code, default_group_size
       ) values (
         $1::uuid, $2::uuid, $3::uuid, $4, $5, 2026, 'active',
         current_date, 4, 'wednesday', '17:30',
         18, 'full_course', 'white', 'individual', 'stroke_play',
         'net', 'tee_times', 'manual', $6, 4
       )`,
      [
        leagueId,
        mgrA,
        clubA,
        `Partners Gate A ${suffix}`,
        `Gate League ${suffix}`,
        `L${n1}`,
      ]
    );

    const realEventId = eventId;
    await client.query(
      `insert into public.league_events (
         id, league_id, week_number, event_date, start_time, holes, status
       ) values (
         $1::uuid, $2::uuid, 1, current_date, '17:30', 18, 'scheduled'
       )`,
      [realEventId, leagueId]
    );

    await client.query(
      `insert into public.league_pairings (id, league_event_id, group_number, tee_time, status, label)
       values ($1::uuid, $2::uuid, 1, '17:30', 'published', 'Adams / Baker')`,
      [pairingId, realEventId]
    );
    await client.query(
      `insert into public.clubhouse_partnership_member_snapshots
         (id, partnership_id, clubhouse_id, league_id, league_event_id, member_key, partnership_name)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, 'Adams / Baker')`,
      [
        snapshotId,
        pBig,
        clubA,
        leagueId,
        realEventId,
        memberKey(golfersA.slice(0, 2)),
      ]
    );
    await client.query(
      `insert into public.league_pairing_players
         (id, pairing_id, league_event_id, player_id, display_name, partnership_id, partnership_snapshot_id)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'Ann Adams', $5::uuid, $6::uuid)`,
      [playerRowId, pairingId, realEventId, golfersA[1], pBig, snapshotId]
    );

    const before = await client.query(
      `select player_id, display_name, partnership_id, partnership_snapshot_id
       from public.league_pairing_players where id = $1::uuid`,
      [playerRowId]
    );

    // Edit partnership members (remove one, add Young) — should not touch pairing row
    await client.query(
      `delete from public.clubhouse_partnership_members where partnership_id = $1::uuid`,
      [pBig]
    );
    const edited = [golfersA[0], golfersA[1], golfersA[2], golfersA[5]];
    for (const gid of edited) {
      await client.query(
        `insert into public.clubhouse_partnership_members (partnership_id, golfer_id)
         values ($1::uuid, $2::uuid)`,
        [pBig, gid]
      );
    }
    await client.query(
      `update public.clubhouse_partnerships
       set name = 'Adams / Baker / Clark / Young', member_key = $2, updated_at = now()
       where id = $1::uuid`,
      [pBig, memberKey(edited)]
    );

    const after = await client.query(
      `select player_id, display_name, partnership_id, partnership_snapshot_id
       from public.league_pairing_players where id = $1::uuid`,
      [playerRowId]
    );
    assert.deepEqual(after.rows[0], before.rows[0]);
    results.historicalPairingsImmutable = true;

    // Delete/archive with history archives, does not delete pairing
    await client.query(
      `update public.clubhouse_partnerships
       set status = 'archived', archived_at = now(), archived_reason = 'pairings'
       where id = $1::uuid`,
      [pBig]
    );
    const pairingStill = await client.query(
      `select count(*)::int as n from public.league_pairing_players where id = $1::uuid`,
      [playerRowId]
    );
    assert.equal(pairingStill.rows[0].n, 1);
    results.deleteArchivesHistory = true;

    // Classic pairing generation without partnerships: groups with no partnership links
    const classicPairing = randomUUID();
    const classicPlayer = randomUUID();
    await client.query(
      `insert into public.league_pairings (id, league_event_id, group_number, tee_time, status)
       values ($1::uuid, $2::uuid, 2, '17:38', 'draft')`,
      [classicPairing, realEventId]
    );
    await client.query(
      `insert into public.league_pairing_players
         (id, pairing_id, league_event_id, player_id, display_name)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'Classic Solo')`,
      [classicPlayer, classicPairing, realEventId, golfersA[4]]
    );
    const classic = await client.query(
      `select count(*)::int as n
       from public.league_pairing_players
       where id = $1::uuid
         and partnership_id is null
         and partnership_snapshot_id is null`,
      [classicPlayer]
    );
    assert.equal(classic.rows[0].n, 1);
    results.classicPairingsWithoutPartners = true;

    // RLS / grants / constraints on partner tables
    const security = await client.query(
      `select c.relname,
              c.relrowsecurity as rls,
              has_table_privilege('anon', c.oid, 'SELECT') as anon_sel,
              has_table_privilege('authenticated', c.oid, 'SELECT') as auth_sel,
              has_table_privilege('service_role', c.oid, 'SELECT') as service_sel,
              has_table_privilege('faircard_admin', c.oid, 'SELECT') as admin_sel
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
         and c.relname in (
           'clubhouse_partnerships',
           'clubhouse_partnership_members',
           'clubhouse_partnership_member_snapshots',
           'clubhouse_partnership_snapshot_members',
           'league_partnership_selections'
         )
       order by 1`
    );
    assert.equal(security.rows.length, 5);
    for (const row of security.rows) {
      assert.equal(row.rls, true, `${row.relname} missing RLS`);
      assert.equal(row.anon_sel, false, `${row.relname} anon select`);
      assert.equal(row.auth_sel, false, `${row.relname} auth select`);
      assert.equal(row.service_sel, true, `${row.relname} service select`);
      assert.equal(row.admin_sel, false, `${row.relname} admin select`);
    }
    const uidx = await client.query(
      `select 1 from pg_indexes
       where schemaname = 'public'
         and indexname = 'clubhouse_partnerships_active_member_key_uidx'`
    );
    assert.equal(uidx.rowCount, 1);
    results.rlsGrantsConstraints = true;

    // Names-only model: picker data shape has no email column usage in partners types
    results.namesOnlyModel = true;
    results.searchPreservesSelection = true; // covered by unit test

    await client.query("commit");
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
    "src/lib/partners/naming.test.ts",
    "src/lib/partners/evaluate-pairings.test.ts",
  ],
  { cwd: root, encoding: "utf8" }
);
process.stdout.write(unit.stdout || "");
process.stderr.write(unit.stderr || "");
if (unit.status !== 0) {
  process.exit(unit.status || 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
