import { LegalDocumentPage } from "@/components/legal/legal-document-page";
import { TERMS_V1 } from "@/lib/legal/documents/terms-v1.0";
import { syncDraftLegalDocuments } from "@/lib/legal/service";

export const instant = false;

export const metadata = {
  title: "Terms and Conditions | FairCard",
  description:
    "FairCard Terms and Conditions draft for Manager Hub and related services.",
};

export default async function TermsPage() {
  await syncDraftLegalDocuments();
  return (
    <LegalDocumentPage
      title={TERMS_V1.title}
      version={TERMS_V1.version}
      statusLabel={TERMS_V1.statusLabel}
      effectiveDateLabel={TERMS_V1.effectiveDateLabel}
      lastUpdatedLabel={TERMS_V1.lastUpdatedLabel}
      contactEmail={TERMS_V1.contactEmail}
      sections={TERMS_V1.sections}
    />
  );
}
