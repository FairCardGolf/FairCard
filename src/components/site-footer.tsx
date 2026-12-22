import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#181818]">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <BrandLogo variant="light" className="h-7 sm:h-8" />
          <p className="mt-3 text-sm text-[#F2EFE7]/55">© 2026 FairCard Golf</p>
        </div>
        <div className="space-y-1 text-sm text-[#F2EFE7]/70">
          <p>
            Contact:{" "}
            <a
              href="mailto:admin@faircardgolf.com"
              className="font-medium text-[#F2EFE7] underline-offset-2 hover:underline"
            >
              admin@faircardgolf.com
            </a>
          </p>
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            <Link
              href="/terms"
              className="font-medium text-[#F2EFE7] underline-offset-2 hover:underline"
            >
              Terms and Conditions
            </Link>
            <Link
              href="/privacy"
              className="font-medium text-[#F2EFE7] underline-offset-2 hover:underline"
            >
              Privacy Policy
            </Link>
          </p>
          <p className="max-w-md">
            Privacy: We only use your info to contact you about FairCard and to
            operate competition tools you authorize.
          </p>
        </div>
      </div>
    </footer>
  );
}
