import assert from "node:assert/strict";
import { describe, it } from "node:test";
import bcrypt from "bcryptjs";
import {
  MANAGER_PASSWORD_MIN_LENGTH,
  passwordsMatch,
  validateManagerPassword,
} from "@/lib/auth/password-policy";
import {
  createPasswordResetToken,
  hashPasswordResetToken,
  PASSWORD_RESET_TTL_MS,
} from "@/lib/auth/password-reset";
import { createSessionToken, verifySessionToken } from "@/lib/session";

describe("manager password policy", () => {
  it("requires at least 8 characters", () => {
    assert.equal(MANAGER_PASSWORD_MIN_LENGTH, 8);
    assert.match(validateManagerPassword("") ?? "", /required/i);
    assert.match(validateManagerPassword("short") ?? "", /at least 8/i);
    assert.equal(validateManagerPassword("longenough"), null);
  });

  it("compares confirmation passwords", () => {
    assert.equal(passwordsMatch("abcdefghi", "abcdefghi"), true);
    assert.equal(passwordsMatch("abcdefghi", "abcdefghz"), false);
  });
});

describe("password reset tokens", () => {
  it("stores only a sha256 hash of a random token", () => {
    const issued = createPasswordResetToken();
    assert.ok(issued.token.length >= 32);
    assert.equal(issued.tokenHash, hashPasswordResetToken(issued.token));
    assert.equal(issued.tokenHash.length, 64);
    assert.notEqual(issued.tokenHash, issued.token);
    const expires = Date.parse(issued.expiresAt);
    assert.ok(expires > Date.now());
    assert.ok(expires <= Date.now() + PASSWORD_RESET_TTL_MS + 1000);
  });
});

describe("password hashing + session version", () => {
  it("hashes and verifies with bcrypt cost 12", async () => {
    const hash = await bcrypt.hash("manager-pass-1", 12);
    assert.equal(await bcrypt.compare("manager-pass-1", hash), true);
    assert.equal(await bcrypt.compare("wrong-password", hash), false);
    assert.ok(hash.startsWith("$2"));
  });

  it("embeds session_version in JWT claims", async () => {
    process.env.SESSION_SECRET =
      process.env.SESSION_SECRET?.trim() ||
      "test-session-secret-32chars-minimum!!";
    const token = await createSessionToken({
      id: "11111111-1111-1111-1111-111111111111",
      username: "fcgtest",
      email: "admin@faircardgolf.com",
      course_name: "FCG Test",
      session_version: 3,
    });
    const session = await verifySessionToken(token);
    assert.ok(session);
    assert.equal(session?.session_version, 3);
  });
});
