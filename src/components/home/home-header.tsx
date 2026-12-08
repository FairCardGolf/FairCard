"use client";

import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { cn } from "@/lib/utils";

const links = [
  { href: "#how-it-works", label: "How It Works" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#contact", label: "Contact" },
];

export function HomeHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50">
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 sm:pt-5">
        <div
          className={cn(
            "pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 transition-all duration-300 sm:px-4",
            "bg-[rgba(16,44,34,0.55)] backdrop-blur-xl",
            "border-[rgba(201,171,114,0.35)] shadow-[0_10px_40px_rgba(0,0,0,0.25)]",
            scrolled &&
              "bg-[rgba(16,44,34,0.92)] border-[rgba(201,171,114,0.55)] shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
          )}
        >
          <a href="#top" className="shrink-0 py-0.5" aria-label="FairCard Golf home">
            <BrandLogo priority variant="light" className="h-7 sm:h-8" />
          </a>

          <div className="hidden items-center gap-5 lg:flex">
            <nav className="flex items-center gap-5" aria-label="Primary">
              {links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="text-sm font-medium text-[#F8F7F3]/80 transition-colors hover:text-[#C9AB72]"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <a
              href="/login"
              className="inline-flex h-10 items-center rounded-full border border-[#C9AB72] bg-transparent px-4 text-sm font-semibold text-[#F8F7F3] transition hover:bg-[#C9AB72]/10"
            >
              Manager Login
            </a>
            <a
              href="#contact"
              className="inline-flex h-10 items-center rounded-full bg-[#C9AB72] px-4 text-sm font-semibold text-[#101211] transition hover:brightness-105"
            >
              Get Started
            </a>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <a
              href="/login"
              className="inline-flex h-9 items-center rounded-full border border-[#C9AB72] px-3 text-xs font-semibold text-[#F8F7F3]"
            >
              Manager Login
            </a>
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#F8F7F3]"
              aria-expanded={open}
              aria-controls="home-mobile-nav"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((value) => !value)}
            >
              <span className="flex w-5 flex-col gap-1.5">
                <span
                  className={cn(
                    "h-0.5 w-full bg-current transition-transform",
                    open && "translate-y-2 rotate-45"
                  )}
                />
                <span
                  className={cn(
                    "h-0.5 w-full bg-current transition-opacity",
                    open && "opacity-0"
                  )}
                />
                <span
                  className={cn(
                    "h-0.5 w-full bg-current transition-transform",
                    open && "-translate-y-2 -rotate-45"
                  )}
                />
              </span>
            </button>
          </div>
        </div>

        {open ? (
          <nav
            id="home-mobile-nav"
            className="pointer-events-auto mt-2 rounded-2xl border border-[rgba(201,171,114,0.35)] bg-[rgba(16,44,34,0.92)] p-3 backdrop-blur-xl lg:hidden"
            aria-label="Mobile"
          >
            <ul className="flex flex-col gap-1">
              {links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="block rounded-lg px-3 py-2.5 text-sm font-medium text-[#F8F7F3]/90 hover:bg-white/5"
                    onClick={() => setOpen(false)}
                  >
                    {link.label}
                  </a>
                </li>
              ))}
              <li className="pt-1">
                <a
                  href="#contact"
                  className="inline-flex h-11 w-full items-center justify-center rounded-full bg-[#C9AB72] text-sm font-semibold text-[#101211]"
                  onClick={() => setOpen(false)}
                >
                  Get Started
                </a>
              </li>
            </ul>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
