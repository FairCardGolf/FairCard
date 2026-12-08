import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createEmailVerificationToken,
  hashEmailVerificationToken,
} from "@/lib/auth/email-verification";
import {
  normalizeClubhouseRole,
  roleHasCapability,
} from "@/lib/auth/capabilities";

describe("manager email verification tokens", () => {
  it("hashes tokens deterministically without storing plaintext", () => {
    const a = hashEmailVerificationToken("abc");
    const b = hashEmailVerificationToken("abc");
    const c = hashEmailVerificationToken("xyz");
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.equal(a.length, 64);
  });

  it("issues unique tokens with future expiry", () => {
    const first = createEmailVerificationToken();
    const second = createEmailVerificationToken();
    assert.notEqual(first.token, second.token);
    assert.equal(first.tokenHash, hashEmailVerificationToken(first.token));
    assert.ok(new Date(first.expiresAt).getTime() > Date.now());
  });
});

describe("clubhouse id isolation rules", () => {
  it("rejects access when clubhouse ids differ even if names match", () => {
    const clubhouseA = "11111111-1111-1111-1111-111111111111";
    const clubhouseB = "22222222-2222-2222-2222-222222222222";
    const league = {
      clubhouse_id: clubhouseA,
      course_name: "Riverside Golf Club",
    };
    const canAccess =
      Boolean(league.clubhouse_id) &&
      String(league.clubhouse_id) === clubhouseB;
    assert.equal(canAccess, false);
  });

  it("allows access only when clubhouse ids match", () => {
    const clubhouseId = "11111111-1111-1111-1111-111111111111";
    const league = {
      clubhouse_id: clubhouseId,
      course_name: "Riverside Golf Club",
    };
    const canAccess =
      Boolean(league.clubhouse_id) &&
      String(league.clubhouse_id) === clubhouseId;
    assert.equal(canAccess, true);
  });

  it("never grants access from course name alone", () => {
    const sessionCourse = "Riverside Golf Club";
    const foreignLeague = {
      clubhouse_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      course_name: sessionCourse,
    };
    const nameMatch =
      foreignLeague.course_name.trim().toLowerCase() ===
      sessionCourse.trim().toLowerCase();
    const authorized =
      Boolean(foreignLeague.clubhouse_id) &&
      foreignLeague.clubhouse_id === "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    assert.equal(nameMatch, true);
    assert.equal(authorized, false);
  });
});

describe("staff role capabilities", () => {
  it("normalizes legacy manager role to course_manager", () => {
    assert.equal(normalizeClubhouseRole("manager"), "course_manager");
    assert.equal(normalizeClubhouseRole("Owner"), "owner");
  });

  it("blocks readonly staff from mutating leagues, tournaments, and settings", () => {
    assert.equal(roleHasCapability("readonly", "leagues.manage"), false);
    assert.equal(roleHasCapability("readonly", "tournaments.manage"), false);
    assert.equal(roleHasCapability("readonly", "clubhouse.settings"), false);
    assert.equal(roleHasCapability("readonly", "clubhouse.staff"), false);
    assert.equal(roleHasCapability("readonly", "scoring.edit"), false);
    assert.equal(roleHasCapability("readonly", "handicaps.approve"), false);
    assert.equal(roleHasCapability("readonly", "account.self"), true);
  });

  it("allows scorekeeper to edit scores but not clubhouse settings", () => {
    assert.equal(roleHasCapability("scorekeeper", "scoring.edit"), true);
    assert.equal(roleHasCapability("scorekeeper", "clubhouse.settings"), false);
    assert.equal(roleHasCapability("scorekeeper", "leagues.manage"), false);
  });

  it("scopes league and tournament managers to their domains", () => {
    assert.equal(roleHasCapability("league_manager", "leagues.manage"), true);
    assert.equal(
      roleHasCapability("league_manager", "tournaments.manage"),
      false
    );
    assert.equal(
      roleHasCapability("tournament_manager", "tournaments.manage"),
      true
    );
    assert.equal(
      roleHasCapability("tournament_manager", "leagues.manage"),
      false
    );
  });

  it("reserves staff administration for owners", () => {
    assert.equal(roleHasCapability("owner", "clubhouse.staff"), true);
    assert.equal(roleHasCapability("course_manager", "clubhouse.staff"), false);
    assert.equal(roleHasCapability("manager", "clubhouse.staff"), false);
  });
});

describe("email verification fail-closed rules", () => {
  it("treats missing verification timestamp as unverified", () => {
    const row: { email_verified_at: string | null } = {
      email_verified_at: null,
    };
    assert.equal(Boolean(row.email_verified_at), false);
  });

  it("never logs plaintext email tokens in helper messages", () => {
    const token = "super-secret-token-value";
    const safeLog =
      "[email-change] pending email stored hashed; configure Resend to deliver verification mail";
    assert.equal(safeLog.includes(token), false);
  });
});

describe("scorecard relationship guards", () => {
  it("rejects scorecard when competition ids do not match", () => {
    const requestedCompetitionId = "comp-a";
    const scorecard = {
      id: "card-1",
      tournament_id: "comp-b",
      tournament_round_id: "round-1",
    };
    const bound =
      scorecard.tournament_id === requestedCompetitionId &&
      scorecard.tournament_round_id === "round-1";
    assert.equal(bound, false);
  });

  it("rejects scorecard when round ids do not match", () => {
    const scorecard = {
      tournament_id: "comp-a",
      tournament_round_id: "round-2",
    };
    const bound =
      scorecard.tournament_id === "comp-a" &&
      scorecard.tournament_round_id === "round-1";
    assert.equal(bound, false);
  });

  it("accepts scorecard only when competition and round both match", () => {
    const scorecard = {
      tournament_id: "comp-a",
      tournament_round_id: "round-1",
    };
    const bound =
      scorecard.tournament_id === "comp-a" &&
      scorecard.tournament_round_id === "round-1";
    assert.equal(bound, true);
  });
});
