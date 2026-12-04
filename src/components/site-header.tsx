"use client";

import { useEffect, useState } from "react";
import { LogIn } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { cn } from "@/lib/utils";

const links = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#contact", label: "Contact" },
];

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-50 border-b transition-colors duration-300",
        scrolled
          ? "border-border/70 bg-white/95 backdrop-blur-md"
          : "border-transparent bg-white"
      )}
    >
      <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <a href="#top" className="shrink-0" aria-label="FairCard home">
          <BrandLogo priority />
        </a>

        <div className="hidden items-center gap-6 md:flex">
          <nav className="flex items-center gap-7" aria-label="Primary">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-[0.95rem] font-medium text-fairway-dark/70 transition-colors hover:text-fairway-dark"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <a
            href="/login"
            className="cta-pill inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white transition hover:brightness-105"
          >
            <LogIn className="h-4 w-4" aria-hidden />
            Manager Login
          </a>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <a
            href="/login"
            className="cta-pill inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white transition hover:brightness-105"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden />
            Manager Login
          </a>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-fairway-dark"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
          >
            <span className="sr-only">Menu</span>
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
          id="mobile-nav"
          className="border-t border-border bg-white px-4 py-3 md:hidden"
          aria-label="Mobile"
        >
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="block rounded-lg px-3 py-2.5 text-sm font-medium text-fairway-dark/80 hover:bg-cream"
                  onClick={() => setOpen(false)}
                >
                  {link.label}
                </a>
              </li>
            ))}
            <li>
              <a
                href="/login"
                className="cta-pill mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition hover:brightness-105"
                onClick={() => setOpen(false)}
              >
                <LogIn className="h-4 w-4" aria-hidden />
                Manager Login
              </a>
            </li>
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
