"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { acceptLegalDocumentsAction } from "@/app/dashboard/legal/accept/actions";

export function AcceptTermsForm({
  termsVersion,
  privacyVersion,
  initialError,
}: {
  termsVersion: string;
  privacyVersion: string | null;
  initialError?: string | null;
}) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [pending, startTransition] = useTransition();

  async function onLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  function onAccept() {
    if (!agreed) return;
    setError(null);
    startTransition(async () => {
      const result = await acceptLegalDocumentsAction();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    });
  }

  return (
    <div className="mx-auto w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="flex justify-center sm:justify-start">
        <BrandLogo priority />
      </div>
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-slate-900">
        Welcome to FairCard
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Before using Manager Hub, please review FairCard&apos;s Terms and
        Conditions
        {privacyVersion ? " and Privacy Policy" : ""}. Acceptance is required
        for the active Terms version ({termsVersion}
        {privacyVersion ? `; Privacy ${privacyVersion}` : ""}). This is not
        marketing consent.
      </p>

      <div className="mt-5 flex flex-wrap gap-3 text-sm font-semibold">
        <Link
          href="/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="text-fairway-dark underline-offset-2 hover:underline"
        >
          Terms and Conditions
        </Link>
        <Link
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="text-fairway-dark underline-offset-2 hover:underline"
        >
          Privacy Policy
        </Link>
      </div>

      <label className="mt-6 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 rounded border-slate-300"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        <span>
          I agree to the FairCard Terms and Conditions and acknowledge that I
          have read the Privacy Policy.
        </span>
      </label>

      {error ? (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={!agreed || pending}
        onClick={onAccept}
        className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-xl bg-fairway text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Saving…" : "Accept & Continue"}
      </button>

      <button
        type="button"
        onClick={onLogout}
        className="mt-3 inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        Log Out
      </button>

      <p className="mt-4 text-center text-xs text-slate-500">
        If you do not wish to accept, log out. To request account deletion,
        email{" "}
        <a
          href="mailto:admin@faircardgolf.com"
          className="font-medium text-fairway-dark underline"
        >
          admin@faircardgolf.com
        </a>
        .
      </p>
    </div>
  );
}
