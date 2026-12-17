import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isAppearanceMode,
  resolveDarkPreference,
} from "./appearance";

describe("appearance preference", () => {
  it("validates modes", () => {
    assert.equal(isAppearanceMode("light"), true);
    assert.equal(isAppearanceMode("dark"), true);
    assert.equal(isAppearanceMode("system"), true);
    assert.equal(isAppearanceMode("auto"), false);
  });

  it("resolves system preference", () => {
    assert.equal(resolveDarkPreference("dark", false), true);
    assert.equal(resolveDarkPreference("light", true), false);
    assert.equal(resolveDarkPreference("system", true), true);
    assert.equal(resolveDarkPreference("system", false), false);
  });
});
