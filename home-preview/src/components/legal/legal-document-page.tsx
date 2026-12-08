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
    <div className="flex min-h-full flex-1 flex-col bg-mist">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex h-[4.25rem] max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="FairCard home">
            <BrandLogo priority />
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link
              href="/terms"
              className="font-medium text-fairway-dark/70 hover:text-fairway-dark"
            >
              Terms
            </Link>
            <Link
              href="/privacy"
              className="font-medium text-fairway-dark/70 hover:text-fairway-dark"
            >
              Privacy
            </Link>
            <Link
              href="/login"
              className="font-medium text-fairway-dark/70 hover:text-fairway-dark"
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
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-fairway-dark sm:text-4xl">
          {title}
        </h1>
        <dl className="mt-4 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-slate-800">Version</dt>
            <dd>{version}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-800">Effective date</dt>
            <dd>{effectiveDateLabel}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-800">Last updated</dt>
            <dd>{lastUpdatedLabel}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-800">Contact</dt>
            <dd>
              <a
                href={`mailto:${contactEmail}`}
                className="font-medium text-fairway-dark underline-offset-2 hover:underline"
              >
                {contactEmail}
              </a>
            </dd>
          </div>
        </dl>

        <p className="mt-6 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed text-slate-600">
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
              <h2 className="text-xl font-bold text-slate-900">
                {section.number}. {section.title}
              </h2>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 sm:text-base">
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
