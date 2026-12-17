"use client";

import { useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useHubTheme } from "@/components/manager-hub/theme/hub-theme-provider";
import type { AppearanceMode } from "@/lib/theme/appearance";

const OPTIONS: {
  mode: AppearanceMode;
  label: string;
  icon: typeof Sun;
}[] = [
  { mode: "light", label: "Light", icon: Sun },
  { mode: "dark", label: "Dark", icon: Moon },
  { mode: "system", label: "System", icon: Monitor },
];

export function AppearanceMenuButton() {
  const { appearance, setAppearance, resolvedDark } = useHubTheme();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label="Appearance"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        {resolvedDark ? (
          <Moon className="h-4 w-4" />
        ) : (
          <Sun className="h-4 w-4" />
        )}
      </button>
      {open ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 cursor-default"
            aria-label="Close appearance menu"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            className="absolute right-0 z-50 mt-2 w-44 overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-lg"
          >
            {OPTIONS.map(({ mode, label, icon: Icon }) => {
              const selected = appearance === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                    selected
                      ? "bg-fairway-soft font-semibold text-fairway-dark"
                      : "text-foreground hover:bg-muted"
                  }`}
                  onClick={() => {
                    setAppearance(mode);
                    setOpen(false);
                  }}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {label}
                  {mode === "system" ? (
                    <span className="ml-auto text-[10px] uppercase tracking-wide text-muted-foreground">
                      Default
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function AppearanceSettingsPanel() {
  const { appearance, setAppearance } = useHubTheme();

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <h2 className="text-lg font-bold text-foreground">Appearance</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose Light, Dark, or System Default for the Manager Hub. Your choice
        stays on this browser and syncs with the header control.
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {OPTIONS.map(({ mode, label, icon: Icon }) => {
          const selected = appearance === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => setAppearance(mode)}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${
                selected
                  ? "border-fairway bg-fairway-soft text-fairway-dark ring-1 ring-fairway/30"
                  : "border-border bg-background text-foreground hover:bg-muted"
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="text-sm font-semibold">{label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
