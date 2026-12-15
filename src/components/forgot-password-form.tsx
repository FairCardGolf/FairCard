"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ForgotPasswordForm() {
  const [status, setStatus] = useState<"idle" | "submitting" | "done" | "error">(
    "idle"
  );
  const [message, setMessage] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("submitting");
    setMessage(null);
    setEmailError(null);

    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        message?: string;
        fieldErrors?: { email?: string };
      };

      if (result.fieldErrors?.email) {
        setEmailError(result.fieldErrors.email);
        setStatus("error");
        return;
      }

      setMessage(
        result.message ??
          "If an account exists for that email, we sent password reset instructions."
      );
      setStatus("done");
    } catch {
      setMessage("We couldn't reach the server. Please try again.");
      setStatus("error");
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="email" className="text-sm font-medium text-foreground">
          Email address <span className="text-destructive">*</span>
        </Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="h-11"
          aria-invalid={Boolean(emailError)}
          placeholder="you@golfclub.com"
        />
        {emailError ? (
          <p className="text-sm text-destructive" role="alert">
            {emailError}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Use the email registered on your Manager Hub account.
          </p>
        )}
      </div>

      {message ? (
        <p
          className={
            status === "error"
              ? "rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
          }
          role={status === "error" ? "alert" : "status"}
        >
          {message}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={status === "submitting"}
        className="cta-pill h-12 w-full rounded-full border-0 text-base font-semibold text-white hover:brightness-105"
      >
        {status === "submitting" ? "Sending…" : "Send reset link"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        <Link
          href="/login"
          className="font-semibold text-fairway-dark underline-offset-2 hover:underline"
        >
          Back to login
        </Link>
      </p>
    </form>
  );
}
