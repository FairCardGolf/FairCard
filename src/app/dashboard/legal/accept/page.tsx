import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import {
  getActiveLegalDocument,
  managerNeedsTermsAcceptance,
  syncDraftLegalDocuments,
} from "@/lib/legal/service";
import { AcceptTermsForm } from "@/components/legal/accept-terms-form";
import { TERMS_V1 } from "@/lib/legal/documents/terms-v1.0";
import { PRIVACY_V1 } from "@/lib/legal/documents/privacy-v1.0";

export const instant = false;

export const metadata = {
  title: "Accept Terms | FairCard Manager Hub",
  robots: { index: false, follow: false },
};

export default async function AcceptLegalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  await syncDraftLegalDocuments();

  const needs = await managerNeedsTermsAcceptance(session.id);
  if (!needs) {
    // No active Terms yet (still draft) or already accepted.
    redirect("/dashboard");
  }

  const [terms, privacy] = await Promise.all([
    getActiveLegalDocument("terms"),
    getActiveLegalDocument("privacy"),
  ]);

  const params = await searchParams;
  const error =
    typeof params.error === "string" ? params.error : null;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <p className="text-sm font-semibold text-foreground">
            FairCard Manager Hub
          </p>
          <Link
            href="/terms"
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            View Terms
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center px-4 py-10">
        <AcceptTermsForm
          termsVersion={terms?.version ?? TERMS_V1.version}
          privacyVersion={privacy?.version ?? PRIVACY_V1.version}
          initialError={error}
        />
      </main>
    </div>
  );
}
