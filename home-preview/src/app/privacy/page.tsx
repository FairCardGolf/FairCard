import { LegalDocumentPage } from "@/components/legal/legal-document-page";
import { PRIVACY_V1 } from "@/lib/legal/documents/privacy-v1.0";
import { syncDraftLegalDocuments } from "@/lib/legal/service";

export const instant = false;

export const metadata = {
  title: "Privacy Policy | FairCard",
  description:
    "FairCard Privacy Policy draft describing current data practices.",
};

export default async function PrivacyPage() {
  await syncDraftLegalDocuments();
  return (
    <LegalDocumentPage
      title={PRIVACY_V1.title}
      version={PRIVACY_V1.version}
      statusLabel={PRIVACY_V1.statusLabel}
      effectiveDateLabel={PRIVACY_V1.effectiveDateLabel}
      lastUpdatedLabel={PRIVACY_V1.lastUpdatedLabel}
      contactEmail={PRIVACY_V1.contactEmail}
      sections={PRIVACY_V1.sections}
    />
  );
}
