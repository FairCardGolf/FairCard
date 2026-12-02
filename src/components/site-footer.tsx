export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-fairway-dark text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="font-display text-lg font-semibold">FairCard</p>
          <p className="mt-1 text-sm text-white/70">© 2026 FairCard</p>
        </div>
        <div className="space-y-1 text-sm text-white/75">
          <p>
            Contact:{" "}
            <a
              href="mailto:hello@faircardgolf.com"
              className="underline-offset-2 hover:text-white hover:underline"
            >
              hello@faircardgolf.com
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
