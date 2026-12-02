import { BrandLogo } from "@/components/brand-logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-cream">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <BrandLogo className="h-7 sm:h-8" />
          <p className="mt-3 text-sm text-muted-foreground">© 2026 FairCard</p>
        </div>
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>
            Contact:{" "}
            <a
              href="mailto:admin@faircardgolf.com"
              className="font-medium text-fairway-dark underline-offset-2 hover:underline"
            >
              admin@faircardgolf.com
            </a>
          </p>
          <p className="max-w-md">
            Privacy: We only use your info to contact you about FairCard.
          </p>
        </div>
      </div>
    </footer>
  );
}
