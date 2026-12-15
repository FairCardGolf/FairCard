#!/usr/bin/env node
/**
 * Local SQL workflow for email-only login migration.
 * Rolls back all changes. Does not touch production.
 *
 *   DATABASE_URL=postgres://... node scripts/test-manager-email-login.mjs
 */
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.log("SKIP: set DATABASE_URL to run this workflow.");
  process.exit(0);
}

const { Client } = require("pg");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
assert.equal = (actual, expected, message) => {
  if (actual !== expected) {
    throw new Error(
      message ||
        `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
};

const migrationSql = readFileSync(
  join(root, "supabase/migrations/20260423_manager_email_login.sql"),
  "utf8"
)
  .replace(/^\s*BEGIN\s*;/im, "")
  .replace(/\bCOMMIT\s*;\s*$/im, "");

async function withClient(fn) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function resetManagers(client) {
  await client.query(`
    drop table if exists public.managers cascade;
    create extension if not exists pgcrypto;
    create table public.managers (
      id uuid primary key default gen_random_uuid(),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      username text not null,
      email text not null,
      course_name text not null,
      password_hash text not null,
      email_verified_at timestamptz,
      first_name text not null default '',
      last_name text not null default '',
      constraint managers_username_format check (username ~ '^[a-z0-9_]{3,32}$')
    );
    create unique index managers_username_uidx on public.managers (username);
  `);
}

async function main() {
  const hash = await bcrypt.hash("CurrentPass1", 12);

  // Phase 1: duplicate emails must abort migration.
  await withClient(async (client) => {
    await resetManagers(client);
    await client.query(
      `insert into public.managers (username, email, course_name, password_hash, email_verified_at)
       values
         ('fcgtest', 'Admin@FairCardGolf.com', 'FCG Test', $1, now()),
         ('dupeuser', 'admin@faircardgolf.com', 'Other', $1, now())`,
      [hash]
    );
    let aborted = false;
    try {
      await client.query(migrationSql);
    } catch (error) {
      aborted = /duplicate email/i.test(String(error.message));
      if (!aborted) throw error;
    }
    assert(aborted, "migration should abort on duplicate emails");
  });

  // Phase 2: happy path normalize + backfill + uniqueness + password preserve.
  await withClient(async (client) => {
    await client.query("begin");
    try {
      await resetManagers(client);
      await client.query(
        `insert into public.managers (username, email, course_name, password_hash, email_verified_at, first_name, last_name)
         values
           ('fcgtest', 'Admin@FairCardGolf.com', 'FCG Test', $1, now(), '', ''),
           ('emptyname', 'other@example.com', 'Other Club', $1, now(), '', '')`,
        [hash]
      );

      await client.query(migrationSql);

      const rows = await client.query(
        `select username, email, first_name, last_name
         from public.managers
         order by username`
      );
      const fcg = rows.rows.find((r) => r.username === "fcgtest");
      assert(fcg, "fcgtest retained");
      assert.equal(fcg.email, "admin@faircardgolf.com");
      assert.equal(fcg.first_name, "Fcgtest");
      assert.equal(fcg.last_name, "");

      let uniqBlocked = false;
      await client.query("savepoint uniq_probe");
      try {
        await client.query(
          `insert into public.managers (username, email, course_name, password_hash)
           values ('newmgr', 'ADMIN@faircardgolf.com', 'X', $1)`,
          [hash]
        );
      } catch (error) {
        uniqBlocked = error.code === "23505";
        await client.query("rollback to savepoint uniq_probe");
      }
      assert(uniqBlocked, "case-insensitive email uniqueness required");

      const auth = await client.query(
        `select password_hash from public.managers where email = $1`,
        ["admin@faircardgolf.com"]
      );
      assert.equal(
        await bcrypt.compare("CurrentPass1", auth.rows[0].password_hash),
        true
      );

      const legacy = `mgr_${randomBytes(3).toString("hex")}`;
      await client.query(
        `insert into public.managers (username, email, course_name, password_hash, first_name, last_name, email_verified_at)
         values ($1, 'new.manager@example.com', 'New Course', $2, 'Ada', 'Golfer', null)`,
        [legacy, hash]
      );

      const indexes = await client.query(
        `select indexname from pg_indexes
         where schemaname = 'public' and tablename = 'managers'
           and indexname in ('managers_email_uidx', 'managers_username_uidx')`
      );
      assert.equal(indexes.rows.length, 2);

      console.log(
        "PASS: email-login migration duplicate guard, normalize, backfill, uniqueness, password preserve"
      );
      await client.query("rollback");
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  });
}

main().catch((error) => {
  console.error("FAIL:", error.message);
  process.exitCode = 1;
});
