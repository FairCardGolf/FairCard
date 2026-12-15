"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PasswordField } from "@/components/password-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Mode = "login" | "signup";

type FieldErrors = Partial<
  Record<"username" | "password" | "email" | "course_name", string>
>;

export function ManagerAuthForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<Mode>("login");
  const [status, setStatus] = useState<"idle" | "submitting" | "error" | "verify">(
    "idle"
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(
    searchParams.get("verified") === "0"
      ? searchParams.get("message")
      : null
  );
  const resetUsername = searchParams.get("username")?.trim() || null;
  const [successMessage, setSuccessMessage] = useState<string | null>(
    searchParams.get("reset") === "1"
      ? resetUsername
        ? `Password updated. Sign in as ${resetUsername} with your new password.`
        : "Password updated. Sign in with your username (or email) and new password."
      : null
  );
  const [pendingUsername, setPendingUsername] = useState("");
  const [pendingPassword, setPendingPassword] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);
    setFieldErrors({});
    setStatus("submitting");

    const form = event.currentTarget;
    const data = new FormData(form);

    const payload = {
      username: String(data.get("username") ?? "").trim(),
      password: String(data.get("password") ?? ""),
      email: String(data.get("email") ?? "").trim(),
      course_name: String(data.get("course_name") ?? "").trim(),
      website: String(data.get("website") ?? ""), // honeypot
    };

    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const body =
        mode === "login"
          ? { username: payload.username, password: payload.password }
          : payload;

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const result = (await response.json()) as {
        ok?: boolean;
        message?: string;
        needsVerification?: boolean;
        fieldErrors?: FieldErrors;
      };

      if (result.needsVerification) {
        setPendingUsername(payload.username);
        setPendingPassword(payload.password);
        setSuccessMessage(
          result.message ??
            "Check your email to verify and activate Manager Hub access."
        );
        setStatus("verify");
        return;
      }

      if (!response.ok || !result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setFormError(
          result.message ??
            (mode === "login"
              ? "Incorrect username/email or password."
              : "Something went wrong. Please try again.")
        );
        setStatus("error");
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setFormError("We couldn't reach the server. Please try again.");
      setStatus("error");
    }
  }

  async function resendVerification() {
    if (!pendingUsername || !pendingPassword) return;
    setStatus("submitting");
    setFormError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: pendingUsername,
          password: pendingPassword,
          resend_verification: true,
        }),
      });
      const result = (await response.json()) as {
        message?: string;
        needsVerification?: boolean;
      };
      setSuccessMessage(
        result.message ??
          "If the account needs verification, a new email was sent."
      );
      setStatus("verify");
    } catch {
      setFormError("Could not resend the verification email.");
      setStatus("error");
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-6 flex rounded-full border border-border bg-cream p-1">
        <button
          type="button"
          className={cn(
            "flex-1 rounded-full px-4 py-2 text-sm font-semibold transition",
            mode === "login"
              ? "bg-white text-fairway-dark shadow-sm"
              : "text-muted-foreground hover:text-fairway-dark"
          )}
          onClick={() => {
            setMode("login");
            setFormError(null);
            setSuccessMessage(null);
            setFieldErrors({});
            setStatus("idle");
          }}
        >
          Log in
        </button>
        <button
          type="button"
          className={cn(
            "flex-1 rounded-full px-4 py-2 text-sm font-semibold transition",
            mode === "signup"
              ? "bg-white text-fairway-dark shadow-sm"
              : "text-muted-foreground hover:text-fairway-dark"
          )}
          onClick={() => {
            setMode("signup");
            setFormError(null);
            setSuccessMessage(null);
            setFieldErrors({});
            setStatus("idle");
          }}
        >
          Create account
        </button>
      </div>

      <form onSubmit={onSubmit} className="relative space-y-4" noValidate>
        {/* Honeypot — leave empty */}
        <div
          className="absolute left-[-10000px] top-auto h-px w-px overflow-hidden"
          aria-hidden
        >
          <label htmlFor="website">Website</label>
          <input
            id="website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
          />
        </div>

        <Field
          id="username"
          label={mode === "login" ? "Username or email" : "Username"}
          required
          error={fieldErrors.username}
          hint={
            mode === "signup"
              ? "3–32 characters. Letters, numbers, and underscores."
              : "After a password reset, you can sign in with either your username or the email that received the reset link."
          }
        >
          <Input
            id="username"
            name="username"
            autoComplete="username"
            required
            className="h-11"
            defaultValue={
              mode === "login" && resetUsername ? resetUsername : undefined
            }
            aria-invalid={Boolean(fieldErrors.username)}
          />
        </Field>

        <Field
          id="password"
          label="Password"
          required
          error={fieldErrors.password}
          hint={mode === "signup" ? "At least 8 characters." : undefined}
        >
          <PasswordField
            id="password"
            name="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            aria-invalid={Boolean(fieldErrors.password)}
          />
        </Field>

        {mode === "login" ? (
          <div className="-mt-1 flex justify-end">
            <Link
              href="/forgot-password"
              className="text-sm font-medium text-fairway-dark underline-offset-2 hover:underline"
            >
              Forgot password?
            </Link>
          </div>
        ) : null}

        {mode === "signup" ? (
          <>
            <Field
              id="email"
              label="Email"
              required
              error={fieldErrors.email}
              hint="We send a free activation link — no administrator approval needed."
            >
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                className="h-11"
                aria-invalid={Boolean(fieldErrors.email)}
              />
            </Field>

            <Field
              id="course_name"
              label="Course name"
              required
              error={fieldErrors.course_name}
              hint="Your clubhouse stays separate even if another course shares this name."
            >
              <Input
                id="course_name"
                name="course_name"
                autoComplete="organization"
                required
                className="h-11"
                aria-invalid={Boolean(fieldErrors.course_name)}
              />
            </Field>

            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
              After email verification you must accept the{" "}
              <Link
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-fairway-dark underline-offset-2 hover:underline"
              >
                Terms and Conditions
              </Link>{" "}
              before Manager Hub access. Review the{" "}
              <Link
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-fairway-dark underline-offset-2 hover:underline"
              >
                Privacy Policy
              </Link>
              . This is not marketing consent.
            </p>
          </>
        ) : null}

        {successMessage ? (
          <div
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
            role="status"
          >
            <p>{successMessage}</p>
            {status === "verify" && pendingUsername ? (
              <button
                type="button"
                onClick={resendVerification}
                className="mt-2 font-medium underline-offset-2 hover:underline"
              >
                Resend verification email
              </button>
            ) : null}
          </div>
        ) : null}

        {formError ? (
          <p
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            role="alert"
          >
            {formError}
          </p>
        ) : null}

        <Button
          type="submit"
          disabled={status === "submitting"}
          className="cta-pill h-12 w-full rounded-full border-0 text-base font-semibold text-white hover:brightness-105"
        >
          {status === "submitting"
            ? mode === "login"
              ? "Signing in…"
              : "Creating account…"
            : mode === "login"
              ? "Log in"
              : "Create account"}
        </Button>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  required,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {children}
      {hint && !error ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
