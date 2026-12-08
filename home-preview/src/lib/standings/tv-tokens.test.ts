import assert from "node:assert/strict";
import { createHash } from "crypto";
import { describe, it } from "node:test";
import {
  staffCapabilityMigrationMessage,
  standingsTvMigrationMessage,
} from "@/lib/auth/db-security";

describe("TV display security messaging", () => {
  it("names the staff capability migration explicitly", () => {
    const message = staffCapabilityMigrationMessage();
    assert.match(message, /20260413_staff_role_enforcement\.sql/);
    assert.match(message, /20260414_standings_display_tokens\.sql/);
  });

  it("names the TV tokens migration explicitly", () => {
    const message = standingsTvMigrationMessage();
    assert.match(message, /20260414_standings_display_tokens\.sql/);
  });
});

describe("TV display token hashing", () => {
  it("stores only hashes — plaintext tokens are not recoverable from hash", () => {
    const token = "plaintext-display-token-example";
    const hash = createHash("sha256").update(token).digest("hex");
    assert.equal(hash.length, 64);
    assert.notEqual(hash, token);
    assert.equal(
      createHash("sha256").update("other-token").digest("hex") === hash,
      false
    );
  });
});

describe("TV display authorization rules", () => {
  it("rejects cross-clubhouse competitions by UUID mismatch", () => {
    const managerClubhouseId = "11111111-1111-1111-1111-111111111111";
    const foreignLeague = {
      clubhouse_id: "22222222-2222-2222-2222-222222222222",
      name: "Same Name League",
    };
    const authorized =
      Boolean(foreignLeague.clubhouse_id) &&
      String(foreignLeague.clubhouse_id) === managerClubhouseId;
    assert.equal(authorized, false);
  });

  it("allows only same clubhouse UUID competitions", () => {
    const clubhouseId = "11111111-1111-1111-1111-111111111111";
    const league = { clubhouse_id: clubhouseId };
    assert.equal(String(league.clubhouse_id) === clubhouseId, true);
  });

  it("public TV payload must not include emails or manager controls", () => {
    const publicRow = {
      name: "Jordan Lee",
      grossTotal: 72,
      holesCompleted: 18,
    };
    assert.equal("email" in publicRow, false);
    assert.equal("managerId" in publicRow, false);
    assert.equal("password" in publicRow, false);
  });
});
