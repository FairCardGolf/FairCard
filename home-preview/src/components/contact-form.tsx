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

export function ContactForm({
  tone = "default",
}: {
  /** Visual tone only — submission fields and API are unchanged. */
  tone?: "default" | "premium";
}) {
  const premium = tone === "premium";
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
      <div
        className={cn(
          "animate-fade-in rounded-2xl border p-8 text-center sm:p-10",
          premium
            ? "border-[#C9AB72]/40 bg-white"
            : "border-fairway/30 bg-fairway-soft"
        )}
      >
        <h3
          className={cn(
            "text-2xl font-bold",
            premium ? "text-[#102C22]" : "text-fairway-dark"
          )}
        >
          Thanks — we got your request.
        </h3>
        <p
          className={cn(
            "mt-3 text-base leading-relaxed",
            premium ? "text-[#102C22]/70" : "text-muted-foreground"
          )}
        >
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
        premium={premium}
      >
        <Input
          id="full_name"
          name="full_name"
          autoComplete="name"
          required
          aria-invalid={Boolean(fieldErrors.full_name)}
          className={cn(
            "h-11",
            premium &&
              "border-[#C9AB72]/40 bg-white text-[#102C22] focus-visible:ring-[#C9AB72]/40"
          )}
        />
      </Field>

      <Field
        id="email"
        label="Email"
        required
        error={fieldErrors.email}
        premium={premium}
      >
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={Boolean(fieldErrors.email)}
          className={cn(
            "h-11",
            premium &&
              "border-[#C9AB72]/40 bg-white text-[#102C22] focus-visible:ring-[#C9AB72]/40"
          )}
        />
      </Field>

      <Field
        id="course_name"
        label="Course name"
        required
        error={fieldErrors.course_name}
        premium={premium}
      >
        <Input
          id="course_name"
          name="course_name"
          autoComplete="organization"
          required
          aria-invalid={Boolean(fieldErrors.course_name)}
          className={cn(
            "h-11",
            premium &&
              "border-[#C9AB72]/40 bg-white text-[#102C22] focus-visible:ring-[#C9AB72]/40"
          )}
        />
      </Field>

      <Field
        id="league_size"
        label="How many golfers are typically in your league or weekly group?"
        required
        error={fieldErrors.league_size}
        premium={premium}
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
          className={cn(
            "h-11",
            premium &&
              "border-[#C9AB72]/40 bg-white text-[#102C22] focus-visible:ring-[#C9AB72]/40"
          )}
        />
      </Field>

      <Field
        id="biggest_headache"
        label="What's your biggest headache with league nights right now?"
        error={fieldErrors.biggest_headache}
        premium={premium}
      >
        <Textarea
          id="biggest_headache"
          name="biggest_headache"
          rows={4}
          className={cn(
            "min-h-24 resize-y",
            premium &&
              "border-[#C9AB72]/40 bg-white text-[#102C22] focus-visible:ring-[#C9AB72]/40"
          )}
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
          "h-12 w-full rounded-full border-0 text-base font-semibold hover:brightness-105 sm:w-auto sm:px-8",
          premium
            ? "bg-[#C9AB72] text-[#101211]"
            : "cta-pill text-white"
        )}
      >
        {status === "submitting" ? "Sending…" : "Get more info"}
      </Button>

      <p
        className={cn(
          "text-sm",
          premium ? "text-[#102C22]/65" : "text-muted-foreground"
        )}
      >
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
  premium,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
  premium?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label
        htmlFor={id}
        className={cn(
          "text-sm font-medium",
          premium ? "text-[#102C22]" : "text-foreground"
        )}
      >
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
