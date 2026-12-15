import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { PLAYER_CODE_ALPHABET } from "./constants.mjs";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

export function requireDatabaseUrl() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error("Set DATABASE_URL to a Postgres connection string.");
  }
  return url;
}

export async function withClient(fn) {
  const client = new Client({ connectionString: requireDatabaseUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export function allocateFaircardPlayerId(rngBytes = randomBytes) {
  const bytes = rngBytes(8);
  let out = "FC";
  for (let i = 0; i < 8; i += 1) {
    out += PLAYER_CODE_ALPHABET[bytes[i] % PLAYER_CODE_ALPHABET.length];
  }
  return out;
}

export function allocatePlayerCode(rngBytes = randomBytes) {
  const bytes = rngBytes(6);
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += PLAYER_CODE_ALPHABET[bytes[i] % PLAYER_CODE_ALPHABET.length];
  }
  return out;
}

export async function registerJoinCode(client, {
  code,
  codeType,
  ownerTable,
  ownerId,
}) {
  await client.query(
    `insert into public.issued_join_codes (code, code_type, owner_table, owner_id, issued_at)
     values ($1, $2, $3, $4::uuid, now())
     on conflict (code) do nothing`,
    [code, codeType, ownerTable, ownerId]
  );
}

export async function allocateUniquePlayerIdentifiers(client) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const faircardPlayerId = allocateFaircardPlayerId();
    const playerCode = allocatePlayerCode();
    const taken = await client.query(
      `select
         exists(select 1 from public.golfers where faircard_player_id = $1) as id_taken,
         exists(select 1 from public.golfers where player_code = $2) as code_taken,
         exists(select 1 from public.issued_join_codes where code = $2) as registry_taken`,
      [faircardPlayerId, playerCode]
    );
    const row = taken.rows[0];
    if (!row.id_taken && !row.code_taken && !row.registry_taken) {
      return { faircardPlayerId, playerCode };
    }
  }
  throw new Error("Could not allocate unique player identifiers.");
}

export async function allocateCompetitionCode(client, prefix) {
  // L###### / T###### preferred permanent forms
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const n = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
    const code = `${prefix}${n}`;
    const taken = await client.query(
      `select exists(select 1 from public.issued_join_codes where code = $1) as taken`,
      [code]
    );
    if (!taken.rows[0].taken) return code;
  }
  throw new Error(`Could not allocate ${prefix} join code.`);
}
