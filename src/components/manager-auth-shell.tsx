import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";

export function ManagerAuthShell({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-mist">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="FairCard home">
            <BrandLogo priority />
          </Link>
          <Link
            href="/"
            className="text-sm font-medium text-fairway-dark/70 transition hover:text-fairway-dark"
          >
            Back to site
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6 sm:py-16">
        <div className="w-full max-w-md rounded-3xl border border-border bg-white p-6 shadow-sm shadow-fairway-dark/5 sm:p-8">
          <div className="mb-6 text-center sm:text-left">
            <p className="text-sm font-semibold uppercase tracking-wider text-fairway">
              {eyebrow}
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-fairway-dark">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
              {description}
            </p>
          </div>
          {children}
        </div>
      </main>
      <footer className="border-t border-border bg-white py-4 text-center text-xs text-muted-foreground">
        <Link href="/terms" className="hover:text-fairway-dark hover:underline">
          Terms
        </Link>
        <span className="mx-2">·</span>
        <Link href="/privacy" className="hover:text-fairway-dark hover:underline">
          Privacy
        </Link>
        <span className="mx-2">·</span>
        <a
          href="mailto:admin@faircardgolf.com"
          className="hover:text-fairway-dark hover:underline"
        >
          admin@faircardgolf.com
        </a>
      </footer>
    </div>
  );
}
