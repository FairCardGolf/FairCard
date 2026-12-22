import { Suspense } from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { ManagerAuthForm } from "@/components/manager-auth-form";
import { getSession } from "@/lib/auth";
import { isManagerEmailVerified } from "@/lib/auth/email-verification";
import { clearSessionCookie } from "@/lib/auth";
import { redirect } from "next/navigation";

export const instant = false;

export const metadata = {
  title: "Manager Login | FairCard",
  description: "Log in or create a FairCard manager account for your golf course.",
};

export default async function LoginPage() {
  const session = await getSession();
  if (session) {
    const verified = await isManagerEmailVerified(session.id);
    if (verified) {
      redirect("/dashboard");
    }
    await clearSessionCookie();
  }

  return (
    <div className="flex min-h-full flex-1 flex-col bg-[#181818]">
      <header className="border-b border-white/10 bg-[#181818]">
        <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="FairCard home">
            <BrandLogo priority variant="light" />
          </Link>
          <Link
            href="/"
            className="text-sm font-medium text-[#F2EFE7]/75 transition hover:text-[#F2EFE7]"
          >
            Back to site
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6 sm:py-16">
        <div className="w-full max-w-md rounded-3xl border border-[#D4CFC3] bg-[#F2EFE7] p-6 sm:p-8">
          <div className="mb-6 text-center sm:text-left">
            <p className="text-sm font-semibold uppercase tracking-wider text-[#C41236]">
              Course managers
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#181818]">
              Manager Login
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#4A4740] sm:text-base">
              Sign in with your email address, or create a free account for your
              course. New accounts activate after email verification.
            </p>
          </div>
          <Suspense fallback={<p className="text-sm text-[#4A4740]">Loading…</p>}>
            <ManagerAuthForm />
          </Suspense>
          <p className="mt-6 text-center text-xs leading-relaxed text-[#4A4740]">
            By creating an account you will be asked to accept the{" "}
            <Link href="/terms" className="font-medium text-[#181818] underline">
              Terms and Conditions
            </Link>{" "}
            after email verification. Read our{" "}
            <Link href="/privacy" className="font-medium text-[#181818] underline">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </main>
      <footer className="border-t border-white/10 bg-[#181818] py-4 text-center text-xs text-[#F2EFE7]/65">
        <Link href="/terms" className="hover:text-[#F2EFE7] hover:underline">
          Terms
        </Link>
        <span className="mx-2">·</span>
        <Link href="/privacy" className="hover:text-[#F2EFE7] hover:underline">
          Privacy
        </Link>
        <span className="mx-2">·</span>
        <a
          href="mailto:admin@faircardgolf.com"
          className="hover:text-[#F2EFE7] hover:underline"
        >
          admin@faircardgolf.com
        </a>
      </footer>
    </div>
  );
}
