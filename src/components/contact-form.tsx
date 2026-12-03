"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type FieldErrors = Partial<
  Record<
    "full_name" | "email" | "course_name" | "league_size" | "biggest_headache",
    string
  >
>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ContactForm() {
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">(
    "idle"
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const form = event.currentTarget;
    const data = new FormData(form);

    const payload = {
      full_name: String(data.get("full_name") ?? "").trim(),
      email: String(data.get("email") ?? "").trim(),
      course_name: String(data.get("course_name") ?? "").trim(),
      league_size: String(data.get("league_size") ?? "").trim(),
      biggest_headache: String(data.get("biggest_headache") ?? "").trim(),
      website: String(data.get("website") ?? ""),
    };

    const nextErrors: FieldErrors = {};
    if (!payload.full_name) nextErrors.full_name = "Full name is required.";
    if (!payload.email) nextErrors.email = "Email is required.";
    else if (!EMAIL_RE.test(payload.email))
      nextErrors.email = "Enter a valid email address.";
    if (!payload.course_name)
      nextErrors.course_name = "Course name is required.";
    if (!payload.league_size || Number(payload.league_size) < 1) {
      nextErrors.league_size =
        "Enter how many golfers are typically in your group.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setStatus("error");
      return;
    }

    setFieldErrors({});
    setStatus("submitting");

    try {
      const response = await fetch("/api/info-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          league_size: Number(payload.league_size),
        }),
      });

      const result = (await response.json()) as {
        ok?: boolean;
        message?: string;
        fieldErrors?: FieldErrors;
      };

      if (!response.ok || !result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setFormError(
          result.message ?? "Something went wrong. Please try again."
        );
        setStatus("error");
        return;
      }

      setStatus("success");
      form.reset();
    } catch {
      setFormError(
        "We couldn't reach the server. Check your connection and try again."
      );
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <div className="animate-fade-in rounded-2xl border border-fairway/30 bg-fairway-soft p-8 text-center sm:p-10">
        <h3 className="text-2xl font-bold text-fairway-dark">
          Thanks — we got your request.
        </h3>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          We emailed you a confirmation and will follow up with details on how
          FairCard can help your course run smoother league nights.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {/* Honeypot — leave empty */}
      <div className="absolute left-[-10000px] top-auto h-px w-px overflow-hidden" aria-hidden>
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
        id="full_name"
        label="Full name"
        required
        error={fieldErrors.full_name}
      >
        <Input
          id="full_name"
          name="full_name"
          autoComplete="name"
          required
          aria-invalid={Boolean(fieldErrors.full_name)}
          className="h-11"
        />
      </Field>

      <Field id="email" label="Email" required error={fieldErrors.email}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={Boolean(fieldErrors.email)}
          className="h-11"
        />
      </Field>

      <Field
        id="course_name"
        label="Course name"
        required
        error={fieldErrors.course_name}
      >
        <Input
          id="course_name"
          name="course_name"
          autoComplete="organization"
          required
          aria-invalid={Boolean(fieldErrors.course_name)}
          className="h-11"
        />
      </Field>

      <Field
        id="league_size"
        label="How many golfers are typically in your league or weekly group?"
        required
        error={fieldErrors.league_size}
      >
        <Input
          id="league_size"
          name="league_size"
          type="number"
          min={1}
          step={1}
          inputMode="numeric"
          required
          aria-invalid={Boolean(fieldErrors.league_size)}
          className="h-11"
        />
      </Field>

      <Field
        id="biggest_headache"
        label="What's your biggest headache with league nights right now?"
        error={fieldErrors.biggest_headache}
      >
        <Textarea
          id="biggest_headache"
          name="biggest_headache"
          rows={4}
          className="min-h-24 resize-y"
        />
      </Field>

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
        className={cn(
          "cta-pill h-12 w-full rounded-full border-0 text-base font-semibold text-white hover:brightness-105 sm:w-auto sm:px-8"
        )}
      >
        {status === "submitting" ? "Sending…" : "Get more info"}
      </Button>

      <p className="text-sm text-muted-foreground">
        We&apos;ll only email you about FairCard. No spam.
      </p>
    </form>
  );
}

function Field({
  id,
  label,
  required,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {children}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
