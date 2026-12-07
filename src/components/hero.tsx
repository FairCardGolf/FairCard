"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BarChart3, Eye, ShieldCheck, Trophy, Users } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { cn } from "@/lib/utils";

const highlights = [
  {
    title: "League management",
    description: "Easy rosters, schedules, and standings.",
    icon: Users,
  },
  {
    title: "Scoring made simple",
    description: "Live scores and clear results for staff.",
    icon: Trophy,
  },
  {
    title: "Automatic standings",
    description: "Reports that update without spreadsheets.",
    icon: BarChart3,
  },
  {
    title: "Built for courses",
    description: "Simple tools designed for league nights.",
    icon: ShieldCheck,
  },
];

export function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;

    // Reveal once the cinematic black handoff brings this section into view
    // (or immediately when the intro is skipped / reduced-motion).
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.28 }
    );
    observer.observe(node);

    // Fallback if intro was omitted and section is already in view
    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.75) {
      setRevealed(true);
      observer.disconnect();
    }

    return () => observer.disconnect();
  }, []);

  return (
    <section id="top" ref={sectionRef} className="relative bg-white">
      <div className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0">
          <Image
            src="/images/cinematic-putting-green.jpg"
            alt=""
            fill
            priority
            className="object-cover object-[50%_40%] opacity-[0.22] sm:opacity-30"
            sizes="100vw"
            aria-hidden
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black via-fairway-dark/95 to-[#0d1f1a]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(109,163,103,0.28),transparent_55%)]" />
        </div>

        <div className="relative mx-auto flex min-h-[88svh] max-w-5xl flex-col items-center justify-center px-4 pb-20 pt-24 text-center sm:px-6 sm:pb-24 sm:pt-28">
          <div
            className={cn(
              "flex flex-col items-center transition-all duration-1000 ease-out",
              revealed
                ? "translate-y-0 opacity-100"
                : "translate-y-8 opacity-0"
            )}
          >
            <BrandLogo
              priority
              className="h-10 w-auto brightness-0 invert sm:h-12 !mix-blend-normal"
            />

            <h1 className="font-display mt-10 text-balance text-4xl font-semibold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
              One App. Everything Golf.
            </h1>

            <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-white/75 sm:text-lg">
              Free for Golf Courses. Built for Golfers.
            </p>

            <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:gap-5">
              <a
                href="#contact"
                className="cta-pill inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 text-base font-semibold text-white transition hover:brightness-105"
              >
                Get more info
                <ArrowRight className="h-4 w-4" aria-hidden />
              </a>
              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 text-sm text-white/70 transition hover:text-white"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/30 text-white">
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                </span>
                See how FairCard works
              </a>
            </div>
          </div>
        </div>
      </div>

      <div className="border-y border-border/70 bg-cream">
        <ul className="mx-auto grid max-w-6xl gap-0 sm:grid-cols-2 lg:grid-cols-4">
          {highlights.map((item, index) => {
            const Icon = item.icon;
            return (
              <li
                key={item.title}
                className={`flex gap-3 px-5 py-6 sm:px-6 ${
                  index > 0
                    ? "border-t border-border/70 sm:border-t-0 lg:border-l"
                    : ""
                } ${index === 1 ? "sm:border-l" : ""} ${
                  index === 2 ? "sm:border-t lg:border-t-0" : ""
                } ${
                  index === 3
                    ? "sm:border-t sm:border-l lg:border-t-0"
                    : ""
                }`}
              >
                <span className="mt-0.5 text-fairway">
                  <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                </span>
                <div>
                  <p className="text-sm font-bold text-fairway-dark">
                    {item.title}
                  </p>
                  <p className="mt-1 text-sm leading-snug text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
