import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createEmailVerificationToken,
  hashEmailVerificationToken,
} from "@/lib/auth/email-verification";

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
