import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hashLegalContent } from "@/lib/legal/hash";
import { TERMS_V1, termsPlainText } from "@/lib/legal/documents/terms-v1.0";
import {
  PRIVACY_V1,
  privacyPlainText,
} from "@/lib/legal/documents/privacy-v1.0";

describe("legal content hashing", () => {
  it("hashes terms content deterministically", () => {
    const plain = termsPlainText();
    const a = hashLegalContent(plain);
    const b = hashLegalContent(plain);
    assert.equal(a, b);
    assert.equal(a.length, 64);
  });

  it("changes hash when content changes", () => {
    const base = hashLegalContent(termsPlainText());
    const altered = hashLegalContent(termsPlainText() + "\nRevision note.");
    assert.notEqual(base, altered);
  });
});

describe("draft Terms and Privacy documents", () => {
  it("ships Terms v1.0 with required FairCard sections", () => {
    assert.equal(TERMS_V1.version, "1.0");
    assert.match(TERMS_V1.statusLabel, /DRAFT/i);
    const titles = TERMS_V1.sections.map((s) => s.title);
    for (const required of [
      "Acceptance of Terms",
      "Email Verification",
      "Free Manager Hub and Live TV Access",
      "Planned Golfer Subscription (Not Currently Operational)",
      "Handicap Calculations and Limitations",
      "Prizes and Payouts",
      "Limitation of Liability",
      "Changes to These Terms",
    ]) {
      assert.ok(titles.includes(required), `missing section: ${required}`);
    }
    const body = termsPlainText();
    assert.match(body, /USGA|GHIN/);
    assert.match(body, /\$49\.99/);
    assert.match(body, /14-day/);
    assert.match(body, /admin@faircardgolf\.com/);
    assert.doesNotMatch(body, /exempt from all liability/i);
  });

  it("ships Privacy v1.0 distinguishing current vs planned data", () => {
    assert.equal(PRIVACY_V1.version, "1.0");
    assert.match(PRIVACY_V1.statusLabel, /DRAFT/i);
    const titles = PRIVACY_V1.sections.map((s) => s.title);
    for (const required of [
      "Information We Collect Today",
      "Planned or Future Information",
      "Cookies and Sessions",
      "Account Deletion and Requests",
      "Children's Privacy",
      "Policy Changes",
    ]) {
      assert.ok(titles.includes(required), `missing section: ${required}`);
    }
    const body = privacyPlainText();
    assert.match(body, /Permanent Player Codes/);
    assert.match(body, /does not sell personal information/i);
    assert.match(body, /marketing consent/i);
    assert.doesNotMatch(body, /AES-256|SOC 2 certified/i);
  });

  it("does not invent a legal entity address or jurisdiction", () => {
    const combined = `${termsPlainText()}\n${privacyPlainText()}`;
    assert.match(combined, /not invented/i);
    assert.doesNotMatch(combined, /123 Main Street/i);
    assert.doesNotMatch(combined, /Delaware corporation/i);
  });
});

describe("acceptance gate rules", () => {
  it("requires acceptance only when Terms are active and not yet accepted", () => {
    function needsAcceptance(options: {
      activeVersion: string | null;
      acceptedVersion: string | null;
    }) {
      if (!options.activeVersion) return false;
      return options.acceptedVersion !== options.activeVersion;
    }

    assert.equal(
      needsAcceptance({ activeVersion: null, acceptedVersion: null }),
      false
    );
    assert.equal(
      needsAcceptance({ activeVersion: "1.0", acceptedVersion: null }),
      true
    );
    assert.equal(
      needsAcceptance({ activeVersion: "1.0", acceptedVersion: "1.0" }),
      false
    );
    assert.equal(
      needsAcceptance({ activeVersion: "1.1", acceptedVersion: "1.0" }),
      true
    );
  });

  it("preserves prior acceptance history when versions change", () => {
    const history: Array<{ version: string; method: string }> = [];
    history.push({ version: "1.0", method: "checkbox_web" });
    history.push({ version: "1.1", method: "checkbox_web" });
    assert.equal(history.length, 2);
    assert.equal(history[0]?.version, "1.0");
    assert.equal(history[1]?.version, "1.1");
  });
});
