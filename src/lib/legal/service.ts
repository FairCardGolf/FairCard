import { getSupabaseAdmin } from "@/lib/supabase";
import { hashLegalContent } from "@/lib/legal/hash";
import { TERMS_V1, termsPlainText } from "@/lib/legal/documents/terms-v1.0";
import {
  PRIVACY_V1,
  privacyPlainText,
} from "@/lib/legal/documents/privacy-v1.0";
import type { ManagerLegalStatusView } from "@/lib/legal/types";

export type LegalDocumentType = "terms" | "privacy";

export type LegalDocumentRow = {
  id: string;
  documentType: LegalDocumentType;
  version: string;
  title: string;
  status: "draft" | "active" | "retired";
  effectiveAt: string | null;
  contentHash: string;
};

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export function getBundledLegalDocument(type: LegalDocumentType) {
  return type === "terms" ? TERMS_V1 : PRIVACY_V1;
}

export function getBundledLegalPlainText(type: LegalDocumentType) {
  return type === "terms" ? termsPlainText() : privacyPlainText();
}

/** Sync draft content/hash from code into Supabase without activating. */
export async function syncDraftLegalDocuments(): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;

  for (const type of ["terms", "privacy"] as const) {
    const plain = getBundledLegalPlainText(type);
    const hash = hashLegalContent(plain);
    const meta = getBundledLegalDocument(type);

    const { data: existing, error } = await supabase
      .from("legal_documents")
      .select("id, status")
      .eq("document_type", type)
      .eq("version", meta.version)
      .maybeSingle();

    if (error) {
      if (error.code === "42P01") return;
      continue;
    }

    if (!existing) {
      await supabase.from("legal_documents").insert({
        document_type: type,
        version: meta.version,
        title: meta.title,
        status: "draft",
        content_hash: hash,
        content_text: plain,
        notes:
          "Synced from application draft. Activate only after owner approval.",
      });
      continue;
    }

    // Never change status of active/retired documents from this helper.
    if (String(existing.status) !== "draft") continue;

    await supabase
      .from("legal_documents")
      .update({
        title: meta.title,
        content_hash: hash,
        content_text: plain,
        notes:
          "Synced from application draft. Activate only after owner approval.",
      })
      .eq("id", existing.id)
      .eq("status", "draft");
  }
}

export async function getActiveLegalDocument(
  type: LegalDocumentType
): Promise<LegalDocumentRow | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("legal_documents")
    .select(
      "id, document_type, version, title, status, effective_at, content_hash"
    )
    .eq("document_type", type)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    if (error.code === "42P01") return null;
    console.error("getActiveLegalDocument:", error.code ?? "error");
    return null;
  }
  if (!data) return null;
  return {
    id: String(data.id),
    documentType: data.document_type as LegalDocumentType,
    version: String(data.version),
    title: String(data.title),
    status: data.status as LegalDocumentRow["status"],
    effectiveAt: data.effective_at ? String(data.effective_at) : null,
    contentHash: String(data.content_hash),
  };
}

export async function hasAcceptedLegalVersion(options: {
  accountId: string;
  accountType?: "manager" | "golfer";
  documentType: LegalDocumentType;
  version: string;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  const { data, error } = await supabase
    .from("legal_acceptances")
    .select("id")
    .eq("account_id", options.accountId)
    .eq("account_type", options.accountType ?? "manager")
    .eq("document_type", options.documentType)
    .eq("document_version", options.version)
    .maybeSingle();

  if (error) {
    if (error.code === "42P01") return false;
    console.error("hasAcceptedLegalVersion:", error.code ?? "error");
    return false;
  }
  return Boolean(data);
}

/**
 * Returns true when an ACTIVE Terms version exists and this manager
 * has not yet accepted that version. Drafts do not block Hub access.
 */
export async function managerNeedsTermsAcceptance(
  managerId: string
): Promise<boolean> {
  const active = await getActiveLegalDocument("terms");
  if (!active) return false;
  const accepted = await hasAcceptedLegalVersion({
    accountId: managerId,
    documentType: "terms",
    version: active.version,
  });
  return !accepted;
}

export async function getManagerLegalStatus(
  managerId: string
): Promise<ManagerLegalStatusView> {
  const [activeTerms, activePrivacy] = await Promise.all([
    getActiveLegalDocument("terms"),
    getActiveLegalDocument("privacy"),
  ]);

  let termsAccepted = false;
  let privacyAccepted = false;
  let termsAcceptedAt: string | null = null;

  const supabase = getSupabaseAdmin();
  if (supabase && activeTerms) {
    const { data } = await supabase
      .from("legal_acceptances")
      .select("id, accepted_at")
      .eq("account_id", managerId)
      .eq("account_type", "manager")
      .eq("document_type", "terms")
      .eq("document_version", activeTerms.version)
      .maybeSingle();
    termsAccepted = Boolean(data);
    termsAcceptedAt = data?.accepted_at ? String(data.accepted_at) : null;
  }
  if (supabase && activePrivacy) {
    privacyAccepted = await hasAcceptedLegalVersion({
      accountId: managerId,
      documentType: "privacy",
      version: activePrivacy.version,
    });
  }

  return {
    termsStatus: activeTerms?.status ?? "draft",
    privacyStatus: activePrivacy?.status ?? "draft",
    activeTermsVersion: activeTerms?.version ?? null,
    activePrivacyVersion: activePrivacy?.version ?? null,
    draftTermsVersion: TERMS_V1.version,
    draftPrivacyVersion: PRIVACY_V1.version,
    termsAccepted,
    privacyAccepted,
    termsAcceptedAt,
  };
}

/** Record acceptance of currently active Terms (+ Privacy if active). */
export async function recordManagerLegalAcceptance(
  managerId: string
): Promise<void> {
  const supabase = requireSupabase();
  const [terms, privacy] = await Promise.all([
    getActiveLegalDocument("terms"),
    getActiveLegalDocument("privacy"),
  ]);

  if (!terms) {
    throw new Error(
      "No active Terms and Conditions version is published yet. Drafts cannot be accepted as binding."
    );
  }

  const rows = [
    {
      account_id: managerId,
      account_type: "manager",
      document_id: terms.id,
      document_type: "terms",
      document_version: terms.version,
      content_hash: terms.contentHash,
      acceptance_method: "checkbox_web",
    },
  ];

  if (privacy) {
    rows.push({
      account_id: managerId,
      account_type: "manager",
      document_id: privacy.id,
      document_type: "privacy",
      document_version: privacy.version,
      content_hash: privacy.contentHash,
      acceptance_method: "checkbox_web",
    });
  }

  const { error } = await supabase.from("legal_acceptances").insert(rows);
  if (error) {
    if (error.code === "23505") {
      // Already accepted this version — treat as success.
      return;
    }
    if (error.code === "42P01") {
      throw new Error(
        "Legal acceptance tables are not configured. Apply migration 20260416_legal_documents_acceptance.sql."
      );
    }
    throw new Error("Could not record legal acceptance.");
  }
}
