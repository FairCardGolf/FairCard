import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { SiteFooter } from "@/components/site-footer";

export function LegalDocumentPage({
  title,
  version,
  statusLabel,
  effectiveDateLabel,
  lastUpdatedLabel,
  contactEmail,
  sections,
}: {
  title: string;
  version: string;
  statusLabel: string;
  effectiveDateLabel: string;
  lastUpdatedLabel: string;
  contactEmail: string;
  sections: Array<{ number: string; title: string; body: string }>;
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-[#F2EFE7]">
      <header className="border-b border-white/10 bg-[#181818]">
        <div className="mx-auto flex h-[4.25rem] max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="FairCard home">
            <BrandLogo priority variant="light" />
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link
              href="/terms"
              className="font-medium text-[#F2EFE7]/75 hover:text-[#F2EFE7]"
            >
              Terms
            </Link>
            <Link
              href="/privacy"
              className="font-medium text-[#F2EFE7]/75 hover:text-[#F2EFE7]"
            >
              Privacy
            </Link>
            <Link
              href="/login"
              className="font-medium text-[#F2EFE7]/75 hover:text-[#F2EFE7]"
            >
              Manager Login
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <p className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-900">
          {statusLabel}
        </p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-[#181818] sm:text-4xl">
          {title}
        </h1>
        <dl className="mt-4 grid gap-2 text-sm text-[#4A4740] sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-[#181818]">Version</dt>
            <dd>{version}</dd>
          </div>
          <div>
            <dt className="font-semibold text-[#181818]">Effective date</dt>
            <dd>{effectiveDateLabel}</dd>
          </div>
          <div>
            <dt className="font-semibold text-[#181818]">Last updated</dt>
            <dd>{lastUpdatedLabel}</dd>
          </div>
          <div>
            <dt className="font-semibold text-[#181818]">Contact</dt>
            <dd>
              <a
                href={`mailto:${contactEmail}`}
                className="font-medium text-[#181818] underline-offset-2 hover:underline"
              >
                {contactEmail}
              </a>
            </dd>
          </div>
        </dl>

        <p className="mt-6 rounded-2xl border border-[#D4CFC3] bg-white px-4 py-3 text-sm leading-relaxed text-[#4A4740]">
          This page is publicly available without an account. Draft documents
          are for review and are not binding until FairCard activates them and
          records acceptance against the active version.
        </p>

        <div className="mt-10 space-y-8">
          {sections.map((section) => (
            <section
              key={section.number}
              id={`section-${section.number}`}
              className="scroll-mt-24"
            >
              <h2 className="text-xl font-bold text-[#181818]">
                {section.number}. {section.title}
              </h2>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#4A4740] sm:text-base">
                {section.body}
              </p>
            </section>
          ))}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
