import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizePublicImageUrl } from "@/lib/security/public-url";
import { clubhouseJoinQrUrl } from "@/lib/join-codes";

describe("sanitizePublicImageUrl", () => {
  it("allows https image URLs", () => {
    assert.equal(
      sanitizePublicImageUrl("https://cdn.example.com/logo.png"),
      "https://cdn.example.com/logo.png"
    );
  });

  it("blocks javascript and data schemes", () => {
    assert.equal(sanitizePublicImageUrl("javascript:alert(1)"), null);
    assert.equal(sanitizePublicImageUrl("data:text/html,hi"), null);
  });

  it("blocks URLs with embedded credentials", () => {
    assert.equal(
      sanitizePublicImageUrl("https://user:pass@cdn.example.com/a.png"),
      null
    );
  });
});

describe("clubhouseJoinQrUrl", () => {
  it("uses a first-party path instead of third-party QR hosts", () => {
    const url = clubhouseJoinQrUrl("ABC1234");
    assert.match(url, /^\/api\/clubhouse\/join-qr\?code=ABC1234$/);
    assert.doesNotMatch(url, /qrserver|google|chart\.googleapis/i);
  });
});
