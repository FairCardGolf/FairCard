import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  resolvePlayerIdPrefix,
  suggestPlayerIdPrefix,
} from "./prefix";
import {
  buildPlayerId,
  isAcceptedPlayerId,
  isLegacyFormatPlayerId,
  isNewFormatPlayerId,
  normalizePlayerId,
} from "./format";
import {
  allocatePlayerIdAgainstSet,
  PlayerIdCapacityError,
} from "./allocate";
import { PLAYER_ID_CAPACITY_WARN_THRESHOLD } from "./prefix";

describe("suggestPlayerIdPrefix", () => {
  it("matches clubhouse name examples", () => {
    assert.equal(suggestPlayerIdPrefix("Fair Country Club"), "FCC");
    assert.equal(suggestPlayerIdPrefix("Adrian Country Club"), "ACC");
    assert.equal(suggestPlayerIdPrefix("Worthington Country Club"), "WCC");
    assert.equal(suggestPlayerIdPrefix("Sioux Falls Golf Club"), "SFGC");
    assert.equal(suggestPlayerIdPrefix("FCG Test"), "FCGT");
  });

  it("strips punctuation and skips filler words", () => {
    assert.equal(suggestPlayerIdPrefix("The Fair Country Club!"), "FCC");
    assert.equal(suggestPlayerIdPrefix("Oak & Pine Golf Club"), "OPGC");
  });
});

describe("Player ID format", () => {
  it("builds PREFIX + five digits with leading zeros", () => {
    assert.equal(buildPlayerId("FCC", "00482"), "FCC00482");
    assert.equal(buildPlayerId("sfgc", "72915"), "SFGC72915");
  });

  it("accepts new and legacy formats", () => {
    assert.equal(isNewFormatPlayerId("FCC12345"), true);
    assert.equal(isNewFormatPlayerId("FCGT58321"), true);
    assert.equal(isLegacyFormatPlayerId("FCAB12CD34"), true);
    assert.equal(isAcceptedPlayerId("fcc12345"), true);
    assert.equal(isAcceptedPlayerId("bad"), false);
  });

  it("normalizes case", () => {
    assert.equal(normalizePlayerId(" fcc00482 "), "FCC00482");
  });
});

describe("allocatePlayerIdAgainstSet", () => {
  it("allocates unique IDs for a prefix", () => {
    const taken = new Set<string>();
    const a = allocatePlayerIdAgainstSet(taken, {
      clubhouseName: "Fair Country Club",
    });
    const b = allocatePlayerIdAgainstSet(taken, {
      clubhouseName: "Fair Country Club",
    });
    assert.match(a, /^FCC\d{5}$/);
    assert.match(b, /^FCC\d{5}$/);
    assert.notEqual(a, b);
  });

  it("keeps original prefix when names collide across clubhouses", () => {
    const taken = new Set<string>();
    const first = allocatePlayerIdAgainstSet(taken, {
      clubhouseName: "Fair Country Club",
    });
    const second = allocatePlayerIdAgainstSet(taken, {
      clubhouseName: "Forest Creek Club",
    });
    assert.match(first, /^FCC\d{5}$/);
    assert.match(second, /^FCC\d{5}$/);
    assert.notEqual(first, second);
  });

  it("reports capacity limitations instead of changing format", () => {
    assert.throws(
      () =>
        allocatePlayerIdAgainstSet(new Set(), {
          clubhouseName: "Fair Country Club",
          usedCount: PLAYER_ID_CAPACITY_WARN_THRESHOLD,
        }),
      PlayerIdCapacityError
    );
  });

  it("prefers stored player_id_prefix when valid", () => {
    const taken = new Set<string>();
    const id = allocatePlayerIdAgainstSet(taken, {
      clubhouseName: "Anything",
      playerIdPrefix: "FCGT",
    });
    assert.match(id, /^FCGT\d{5}$/);
  });
});

describe("resolvePlayerIdPrefix", () => {
  it("uses join_code_prefix when name suggestion matches", () => {
    assert.equal(
      resolvePlayerIdPrefix({
        clubhouseName: "Fair Country Club",
        joinCodePrefix: "FCC",
      }),
      "FCC"
    );
  });

  it("prefers longer name-derived prefix over 3-letter join prefix", () => {
    assert.equal(
      resolvePlayerIdPrefix({
        clubhouseName: "Sioux Falls Golf Club",
        joinCodePrefix: "SFG",
      }),
      "SFGC"
    );
  });
});
