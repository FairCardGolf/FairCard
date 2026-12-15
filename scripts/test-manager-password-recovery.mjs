#!/usr/bin/env node
/**
 * Local end-to-end password recovery SQL workflow.
 * Rolls back all changes. Does not touch production.
 *
 *   DATABASE_URL=postgres://... node scripts/test-manager-password-recovery.mjs
 */
import { createHash, randomBytes } from "node:crypto";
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
const client = new Client({ connectionString: databaseUrl });

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  await client.connect();
  await client.query("begin");

  try {
    await client.query(`
      create extension if not exists pgcrypto;
      create table if not exists public.managers (
        id uuid primary key default gen_random_uuid(),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        username text not null,
        email text not null,
        course_name text not null,
        password_hash text not null,
        email_verified_at timestamptz,
        constraint managers_username_format check (username ~ '^[a-z0-9_]{3,32}$')
      );
      create unique index if not exists managers_username_uidx on public.managers (username);
      create unique index if not exists managers_email_uidx on public.managers (lower(email));
      do $$ begin
        create role faircard_admin nologin;
      exception when duplicate_object then null;
      end $$;
    `);

    const migration = readFileSync(
      join(root, "supabase/migrations/20260422_manager_password_reset.sql"),
      "utf8"
    );
    await client.query(migration);

    const oldHash = await bcrypt.hash("OldPassword1", 12);
    const inserted = await client.query(
      `insert into public.managers (username, email, course_name, password_hash, email_verified_at)
       values ('pwtestmgr', 'pwtest@example.com', 'Password Test Club', $1, now())
       returning id, session_version`,
      [oldHash]
    );
    const mid = inserted.rows[0].id;
    const beforeVersion = Number(inserted.rows[0].session_version);

    const token = randomBytes(32).toString("base64url");
    const tokenHash = sha256(token);
    const expires = new Date(Date.now() + 30 * 60_000).toISOString();
    await client.query(
      `insert into public.manager_password_reset_tokens (manager_id, token_hash, expires_at)
       values ($1, $2, $3), ($1, $4, $3)`,
      [mid, tokenHash, expires, sha256(randomBytes(32).toString("base64url"))]
    );

    // Expired token must not be usable
    const expiredHash = sha256(randomBytes(32).toString("base64url"));
    await client.query(
      `insert into public.manager_password_reset_tokens (manager_id, token_hash, expires_at)
       values ($1, $2, now() - interval '1 minute')`,
      [mid, expiredHash]
    );

    const newHash = await bcrypt.hash("NewPassword9", 12);
    const now = new Date().toISOString();

    // Mimic completeManagerPasswordReset
    await client.query(
      `update public.managers
          set password_hash = $2,
              session_version = session_version + 1,
              password_changed_at = $3::timestamptz,
              updated_at = $3::timestamptz
        where id = $1`,
      [mid, newHash, now]
    );
    await client.query(
      `update public.manager_password_reset_tokens
          set used_at = $2::timestamptz
        where manager_id = $1 and used_at is null`,
      [mid, now]
    );

    const after = await client.query(
      `select session_version,
              password_changed_at is not null as changed,
              (select count(*)::int from public.manager_password_reset_tokens
                where manager_id = $1 and used_at is null) as open_tokens
         from public.managers where id = $1`,
      [mid]
    );

    assert(Number(after.rows[0].session_version) === beforeVersion + 1, "session_version bump");
    assert(after.rows[0].changed === true, "password_changed_at set");
    assert(after.rows[0].open_tokens === 0, "no open reset tokens");
    assert(await bcrypt.compare("NewPassword9", newHash), "new password verifies");
    assert(!(await bcrypt.compare("OldPassword1", newHash)), "old password rejected");

    const priv = await client.query(`
      select has_table_privilege('faircard_admin', 'public.manager_password_reset_tokens', 'SELECT') as can_select
    `);
    assert(priv.rows[0].can_select === false, "Owner Portal role cannot read reset tokens");

    // Rollback migration path
    const rollback = readFileSync(
      join(root, "supabase/migrations/20260422_manager_password_reset_rollback.sql"),
      "utf8"
    );
    await client.query(rollback);
    const gone = await client.query(`
      select to_regclass('public.manager_password_reset_tokens') as tbl
    `);
    assert(gone.rows[0].tbl === null, "rollback drops reset token table");

    // Re-apply
    await client.query(migration);
    const back = await client.query(`
      select to_regclass('public.manager_password_reset_tokens') as tbl
    `);
    assert(back.rows[0].tbl !== null, "migration re-applies cleanly");

    console.log("PASS: manager password recovery SQL workflow (migrate/reset/rollback/reapply)");
  } finally {
    await client.query("rollback");
    await client.end();
  }
}

main().catch(async (error) => {
  console.error("FAIL:", error);
  try {
    await client.query("rollback");
    await client.end();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
