export type ManagerLegalStatusView = {
  termsStatus: "draft" | "active" | "retired" | "none";
  privacyStatus: "draft" | "active" | "retired" | "none";
  activeTermsVersion: string | null;
  activePrivacyVersion: string | null;
  draftTermsVersion: string | null;
  draftPrivacyVersion: string | null;
  termsAccepted: boolean;
  privacyAccepted: boolean;
  termsAcceptedAt: string | null;
};
