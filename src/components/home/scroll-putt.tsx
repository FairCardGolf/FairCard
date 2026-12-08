"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/**
 * Scroll-linked cinematic putt. Sticky stage; progress drives ball motion,
 * follow-cam, hole drop, and blackout. Compact/reduced-motion get a static fallback.
 */
export function ScrollPutt() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mqCompact = window.matchMedia("(max-width: 768px)");
    const sync = () => {
      setReduced(mqMotion.matches);
      setCompact(mqCompact.matches);
    };
    sync();
    mqMotion.addEventListener("change", sync);
    mqCompact.addEventListener("change", sync);
    return () => {
      mqMotion.removeEventListener("change", sync);
      mqCompact.removeEventListener("change", sync);
    };
  }, []);

  useEffect(() => {
    if (reduced || compact) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = Math.max(1, el.offsetHeight - window.innerHeight);
      const scrolled = Math.min(Math.max(-rect.top, 0), total);
      setProgress(scrolled / total);
    };

    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [reduced, compact]);

  if (reduced || compact) {
    return (
      <section
        aria-label="FairCard Golf experience"
        className="relative overflow-hidden bg-[#101211] py-20 sm:py-24"
      >
        <div className="absolute inset-0 opacity-45">
          <Image
            src="/images/putt-green-empty.jpg"
            alt=""
            fill
            className="object-cover"
            sizes="100vw"
            aria-hidden
          />
        </div>
        <div className="absolute inset-0 bg-[#102C22]/80" />
        <div className="relative mx-auto max-w-3xl px-4 text-center sm:px-6">
          <p className="home-eyebrow text-xs tracking-[0.2em] text-[#C9AB72]">
            ONE PLATFORM
          </p>
          <h2 className="mt-4 font-[family-name:var(--font-serif)] text-3xl text-[#F8F7F3] sm:text-5xl">
            From the first putt to the final standing.
          </h2>
          <p className="mt-4 text-base text-[#F8F7F3]/75">
            FairCard Golf brings course operations and the golfer experience
            together — beautifully simple, built for real clubs.
          </p>
        </div>
      </section>
    );
  }

  const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 2);
  const roll = ease(progress / 0.58);
  const drop = ease((progress - 0.58) / 0.2);
  const zoom = ease((progress - 0.76) / 0.14);
  const blackout = ease((progress - 0.9) / 0.1);

  const ballLeft = 22 + roll * 48;
  const ballTop = 70 - roll * 28 - drop * 6;
  const ballScale = 1.1 - roll * 0.5 - drop * 0.55;
  const ballRotate = roll * 1080;
  const ballOpacity = Math.max(0, 1 - Math.pow(drop, 0.85));
  const camScale = 1 + zoom * 1.55;
  const camY = zoom * 10;
  const cueOpacity = Math.max(0, 1 - progress * 2.2);

  return (
    <section
      ref={trackRef}
      aria-label="Scroll-controlled golf putt animation"
      className="relative h-[260vh] bg-[#101211]"
    >
      <div className="sticky top-0 h-screen overflow-hidden">
        <div
          className="absolute inset-0 origin-[70%_42%] will-change-transform"
          style={{
            transform: `translate3d(0, ${camY}vh, 0) scale(${camScale})`,
          }}
        >
          <Image
            src="/images/putt-green-empty.jpg"
            alt=""
            fill
            className="object-cover object-center"
            sizes="100vw"
            aria-hidden
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101211]/50 via-transparent to-[#101211]/25" />

          {/* Single cup + flag target */}
          <div
            className="absolute"
            style={{ left: "70%", top: "42%" }}
            aria-hidden
          >
            <div className="relative -translate-x-1/2 -translate-y-1/2">
              <div className="h-8 w-8 rounded-full bg-[#07110c] shadow-[inset_0_6px_12px_rgba(0,0,0,0.9)] ring-2 ring-[#C9AB72]/40" />
              <div className="absolute bottom-7 left-1/2 h-24 w-[2px] -translate-x-1/2 bg-[#F8F7F3]" />
              <div className="absolute bottom-[6.6rem] left-1/2 h-0 w-0 -translate-x-[2px] border-y-[8px] border-l-[20px] border-y-transparent border-l-[#C9AB72] drop-shadow" />
            </div>
          </div>

          {/* Animated ball only — empty green background has no competing ball */}
          <div
            className="absolute will-change-transform"
            style={{
              left: `${ballLeft}%`,
              top: `${ballTop}%`,
              width: "4.75rem",
              height: "4.75rem",
              opacity: ballOpacity,
              transform: `translate(-50%, -50%) scale(${Math.max(0.15, ballScale)}) rotate(${ballRotate}deg)`,
              filter: drop > 0.2 ? `blur(${drop * 1.5}px)` : undefined,
            }}
            aria-hidden
          >
            <div
              className="h-full w-full rounded-full shadow-[0_14px_28px_rgba(0,0,0,0.45)]"
              style={{
                background:
                  "radial-gradient(circle at 32% 28%, #ffffff 0%, #f2f2f0 42%, #d7d7d4 78%, #b9b9b5 100%)",
              }}
            />
          </div>
        </div>

        <div
          className="pointer-events-none absolute inset-x-0 top-24 z-10 mx-auto max-w-3xl px-6 text-center"
          style={{ opacity: cueOpacity }}
        >
          <p className="inline-flex rounded-full border border-[#C9AB72] bg-[#C9AB72]/15 px-4 py-1.5 text-xs font-semibold tracking-[0.18em] text-[#F8F7F3] shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-md">
            SCROLL TO FOLLOW THE PUTT
          </p>
          <h2 className="mt-5 font-[family-name:var(--font-serif)] text-3xl text-[#F8F7F3] drop-shadow-[0_2px_18px_rgba(0,0,0,0.55)] sm:text-5xl">
            Precision for every round.
          </h2>
        </div>

        <div
          className="pointer-events-none absolute inset-0 z-20 bg-black"
          style={{ opacity: blackout }}
          aria-hidden
        />
      </div>
    </section>
  );
}
