import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  allowSupabaseAdminClient,
  isProductionSupabaseUrl,
} from "@/lib/preview-isolation";

describe("preview isolation", () => {
  it("detects production supabase hosts", () => {
    assert.equal(
      isProductionSupabaseUrl("https://sbvhjfjrthnopnlagrkf.supabase.co"),
      true
    );
    assert.equal(isProductionSupabaseUrl("https://xyz.supabase.co"), true);
    assert.equal(isProductionSupabaseUrl("http://127.0.0.1:54321"), false);
  });

  it("allows non-production urls when isolation is off", () => {
    const prev = process.env.FAIRCARD_PREVIEW_ISOLATION;
    delete process.env.FAIRCARD_PREVIEW_ISOLATION;
    assert.equal(
      allowSupabaseAdminClient("https://example.supabase.co"),
      true
    );
    process.env.FAIRCARD_PREVIEW_ISOLATION = prev;
  });
});
