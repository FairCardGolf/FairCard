"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function JoinCodeBadge({
  code,
  size = "md",
  label = "Join code",
}: {
  code: string;
  size?: "sm" | "md" | "lg";
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  if (!code) return null;

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  const textSize =
    size === "lg" ? "text-2xl" : size === "sm" ? "text-sm" : "text-lg";

  return (
    <div className="inline-flex items-center gap-2 rounded-xl border border-fairway/30 bg-fairway-soft px-3 py-2">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wide text-fairway-dark">
          {label}
        </p>
        <p className={`font-mono font-bold tracking-wider text-fairway-dark ${textSize}`}>
          {code}
        </p>
      </div>
      <button
        type="button"
        onClick={onCopy}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-600" />
            Copied
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" />
            Copy Code
          </>
        )}
      </button>
    </div>
  );
}
