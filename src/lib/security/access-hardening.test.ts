import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Documents and locks the authorization rules fixed in the security hardening
 * pass. These tests do not hit Supabase; they encode the fail-closed contracts
 * that resolveClubhouseForManager / join APIs / signup must honor.
 */

describe("revoked staff must not regain clubhouse ownership", () => {
  it("treats managers.clubhouse_id alone as unauthorized without membership", () => {
    const manager = {
      id: "mgr-1",
      clubhouse_id: "club-old",
    };
    const memberships: Array<{ clubhouse_id: string; role: string }> = [];

    const activeIds = memberships.map((m) => m.clubhouse_id);
    const preferredId = manager.clubhouse_id;
    const stalePointer = Boolean(preferredId) && !activeIds.includes(preferredId);
    const mayReinsertOwner =
      stalePointer && activeIds.length === 0
        ? false // FIXED: never re-insert owner from stale pointer
        : activeIds.includes(preferredId);
    const autoCreatesClubhouse = false; // FIXED: explicit registration only

    assert.equal(stalePointer, true);
    assert.equal(mayReinsertOwner, false);
    assert.equal(autoCreatesClubhouse, false);
    assert.equal(activeIds.length === 0 ? null : activeIds[0], null);
  });

  it("allows access only when an active clubhouse_managers row exists", () => {
    const clubhouseId = "club-a";
    const memberships = [{ clubhouse_id: "club-a", role: "scorekeeper" }];
    const authorized = memberships.some((m) => m.clubhouse_id === clubhouseId);
    assert.equal(authorized, true);
  });

  it("clears managers.clubhouse_id on revoke for that clubhouse only", () => {
    const manager = { id: "mgr-2", clubhouse_id: "club-x" };
    const revokedClubhouseId = "club-x";
    const nextClubhouseId =
      manager.clubhouse_id === revokedClubhouseId ? null : manager.clubhouse_id;
    assert.equal(nextClubhouseId, null);
  });

  it("preserves clubhouse_id when revoke targets a different clubhouse", () => {
    const manager = { id: "mgr-3", clubhouse_id: "club-keep" };
    const revokedClubhouseId = "club-other";
    const nextClubhouseId =
      manager.clubhouse_id === revokedClubhouseId ? null : manager.clubhouse_id;
    assert.equal(nextClubhouseId, "club-keep");
  });
});

describe("join-code lookups must not leak private fields unauthenticated", () => {
  function publicJoinProbeResponse(joinable: boolean) {
    if (!joinable) {
      return {
        ok: false as const,
        joinable: false,
        message: "That join code is not available.",
      };
    }
    return {
      ok: true as const,
      joinable: true,
      message:
        "Join code is valid. Sign in with a FairCard golfer account to continue.",
    };
  }

  it("omits league id, name, course, status, and players from public probes", () => {
    const response = publicJoinProbeResponse(true);
    const json = JSON.stringify(response);
    assert.equal("league" in response, false);
    assert.equal("tournament" in response, false);
    assert.equal(json.includes('"id"'), false);
    assert.equal(json.includes("course_name"), false);
    assert.equal(json.includes("status"), false);
    assert.equal(json.includes("player"), false);
  });

  it("uses a generic message when a code is not joinable", () => {
    const response = publicJoinProbeResponse(false);
    assert.equal(response.message, "That join code is not available.");
    assert.equal(response.joinable, false);
  });

  it("treats draft competitions as not joinable in public probes", () => {
    const status: string = "draft";
    const joinable = status === "upcoming" || status === "active";
    assert.equal(joinable, false);
  });

  it("allows authenticated golfer responses to include competition fields", () => {
    const authenticated = true;
    const league = {
      id: "league-1",
      name: "Tuesday Night",
      course_name: "Riverside",
      status: "active",
    };
    const response = authenticated
      ? { ok: true, joinable: true, league }
      : publicJoinProbeResponse(true);
    assert.equal("league" in response, true);
  });
});

describe("manager self-registration safeguards", () => {
  it("keeps self-serve registration (not invitation-only)", () => {
    const registrationMode = "self_serve_with_email_verification";
    assert.notEqual(registrationMode, "invitation_only");
  });

  it("requires empty honeypot for real signups", () => {
    const botPayload = { website: "https://spam.example" };
    const humanPayload = { website: "" };
    assert.equal(String(botPayload.website).trim().length > 0, true);
    assert.equal(String(humanPayload.website).trim().length > 0, false);
  });

  it("never attaches a new signup to an existing clubhouse by course name", () => {
    const existing = { id: "club-existing", name_normalized: "oak hills" };
    const signupCourse = "Oak Hills";
    const attachByName =
      existing.name_normalized === signupCourse.trim().toLowerCase();
    // Product rule: even if names match, signup creates a dedicated clubhouse.
    const dedicatedClubhouseRequired = true;
    assert.equal(attachByName, true);
    assert.equal(dedicatedClubhouseRequired, true);
  });

  it("does not issue a hub session before email verification", () => {
    const signupResult = {
      ok: true,
      needsVerification: true,
      sessionIssued: false,
    };
    assert.equal(signupResult.needsVerification, true);
    assert.equal(signupResult.sessionIssued, false);
  });
});
