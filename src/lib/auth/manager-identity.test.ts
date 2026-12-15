import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  allocateLegacyUsername,
  isValidManagerEmail,
  isValidPersonName,
  managerDisplayName,
  managerGreetingName,
  normalizeManagerEmail,
  normalizePersonName,
} from "@/lib/auth/manager-identity";
import { createSessionToken, verifySessionToken } from "@/lib/session";

describe("manager identity (email login)", () => {
  it("normalizes email case and whitespace", () => {
    assert.equal(
      normalizeManagerEmail("  Admin@FairCardGolf.COM "),
      "admin@faircardgolf.com"
    );
    assert.equal(isValidManagerEmail("admin@faircardgolf.com"), true);
    assert.equal(isValidManagerEmail("not-an-email"), false);
  });

  it("validates and normalizes person names", () => {
    assert.equal(normalizePersonName("  Nick   K. "), "Nick K.");
    assert.equal(isValidPersonName("Nick"), true);
    assert.equal(isValidPersonName(""), false);
  });

  it("allocates legacy usernames that satisfy format constraints", () => {
    const handle = allocateLegacyUsername("Admin@FairCardGolf.com");
    assert.match(handle, /^[a-z0-9_]{3,32}$/);
    assert.ok(handle.startsWith("admin_"));
  });

  it("prefers first/last name for display and greetings", () => {
    assert.equal(
      managerDisplayName({
        firstName: "Nick",
        lastName: "Kellen",
        email: "admin@faircardgolf.com",
        username: "fcgtest",
      }),
      "Nick Kellen"
    );
    assert.equal(
      managerDisplayName({
        email: "admin@faircardgolf.com",
        username: "fcgtest",
      }),
      "admin@faircardgolf.com"
    );
    assert.equal(
      managerGreetingName({
        firstName: "Nick",
        email: "admin@faircardgolf.com",
      }),
      "Nick"
    );
  });

  it("keeps legacy username claim in JWT while adding names", async () => {
    process.env.SESSION_SECRET =
      process.env.SESSION_SECRET?.trim() ||
      "test-session-secret-32chars-minimum!!";
    const token = await createSessionToken({
      id: "11111111-1111-1111-1111-111111111111",
      username: "fcgtest",
      email: "admin@faircardgolf.com",
      course_name: "FCG Test",
      first_name: "Nick",
      last_name: "Kellen",
      session_version: 3,
    });
    const session = await verifySessionToken(token);
    assert.ok(session);
    assert.equal(session?.username, "fcgtest");
    assert.equal(session?.email, "admin@faircardgolf.com");
    assert.equal(session?.first_name, "Nick");
    assert.equal(session?.last_name, "Kellen");
  });
});
