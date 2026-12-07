"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

function shouldSimplifyExperience() {
  if (typeof window === "undefined") return true;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return true;
  }
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (connection?.saveData) return true;
  if (
    connection?.effectiveType === "slow-2g" ||
    connection?.effectiveType === "2g"
  ) {
    return true;
  }
  // Low-power phones: few cores + small viewport
  if (
    typeof navigator.hardwareConcurrency === "number" &&
    navigator.hardwareConcurrency > 0 &&
    navigator.hardwareConcurrency <= 4 &&
    window.innerWidth < 768
  ) {
    return true;
  }
  return false;
}

/**
 * Scroll-linked putting sequence.
 * Progress phases:
 *  0.00–0.08  hold / ambient
 *  0.08–0.72  ball rolls toward cup, camera follows
 *  0.72–0.82  ball drops into cup
 *  0.82–1.00  zoom into darkness → black hold for landing reveal
 */
export function CinematicIntro() {
  const trackRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const [simplified, setSimplified] = useState(false);
  const [mounted, setMounted] = useState(false);
  const rafRef = useRef(0);

  useEffect(() => {
    setSimplified(shouldSimplifyExperience());
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || simplified) return;

    const measure = () => {
      const track = trackRef.current;
      if (!track) return;
      const total = track.offsetHeight - window.innerHeight;
      if (total <= 0) {
        setProgress(0);
        return;
      }
      const scrolled = clamp(-track.getBoundingClientRect().top / total);
      setProgress(scrolled);
    };

    const onScroll = () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [mounted, simplified]);

  if (!mounted || simplified) {
    return null;
  }

  const rollT = clamp((progress - 0.08) / 0.64);
  const rollEased = easeInOutCubic(rollT);
  const dropT = clamp((progress - 0.72) / 0.1);
  const dropEased = easeOutCubic(dropT);
  const plungeT = clamp((progress - 0.82) / 0.18);

  // Hole sits roughly mid-frame; ball starts lower in the foreground.
  const ballStart = { x: 50, y: 78 };
  const ballEnd = { x: 50.2, y: 46.5 };
  const ballX =
    ballStart.x +
    (ballEnd.x - ballStart.x) * rollEased +
    Math.sin(rollEased * Math.PI * 2.4) * 0.35;
  const ballY =
    ballStart.y + (ballEnd.y - ballStart.y) * rollEased;

  const ballSize = 7.2 - rollEased * 3.4 - dropEased * 3.2;
  const ballOpacity = 1 - dropEased;
  const ballRotate = rollEased * 720 + dropEased * 90;
  const ballDropY = dropEased * 2.8;

  const cameraScale = 1 + rollEased * 1.15 + dropEased * 1.35 + plungeT * 8;
  const cameraY = rollEased * -6 + dropEased * -4 + plungeT * -18;
  const cameraX = Math.sin(rollEased * Math.PI) * 0.6;

  const sceneBlur = plungeT * 6;
  const sceneOpacity = 1 - clamp((plungeT - 0.15) / 0.55);
  const blackOpacity = clamp((plungeT - 0.05) / 0.55);
  const cupReveal = clamp((dropEased * 0.35 + plungeT) * 1.2);
  const hintOpacity = progress < 0.04 ? 1 : clamp(1 - progress / 0.08);

  const skipToLanding = () => {
    const landing = document.getElementById("top");
    landing?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section
      ref={trackRef}
      aria-label="Scroll-controlled FairCard opening scene"
      className="relative h-[320vh] bg-black"
    >
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden bg-black">
        <div
          className="absolute inset-0 will-change-transform"
          style={{
            opacity: sceneOpacity,
            filter: sceneBlur > 0.05 ? `blur(${sceneBlur}px)` : undefined,
            transform: `translate3d(${cameraX}%, ${cameraY}%, 0) scale(${cameraScale})`,
            transformOrigin: "50% 46%",
          }}
        >
          <Image
            src="/images/cinematic-putting-green.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-[50%_58%]"
            aria-hidden
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/20" />
          <div className="cinematic-grain absolute inset-0 opacity-30 mix-blend-soft-light" />

          {/* Soft focus plate near the cup as we approach */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{ opacity: cupReveal * 0.85 }}
          >
            <Image
              src="/images/golf-cup.jpg"
              alt=""
              fill
              sizes="100vw"
              className="object-cover object-center scale-110"
              aria-hidden
            />
            <div className="absolute inset-0 bg-black/35" />
          </div>

          {/* Rolling golf ball — scroll scrubbed */}
          <div
            className="pointer-events-none absolute"
            style={{
              left: `${ballX}%`,
              top: `${ballY + ballDropY}%`,
              width: `${Math.max(ballSize, 0.4)}vmin`,
              height: `${Math.max(ballSize, 0.4)}vmin`,
              opacity: ballOpacity,
              transform: `translate(-50%, -50%)`,
              filter: `drop-shadow(0 ${0.28 + rollEased * 0.5}vmin ${0.45 + rollEased * 0.35}vmin rgba(0,0,0,${0.32 + rollEased * 0.18}))`,
            }}
          >
            <div
              className="relative h-full w-full overflow-hidden rounded-full"
              style={{
                transform: `rotate(${ballRotate}deg)`,
                background:
                  "radial-gradient(circle at 32% 28%, #ffffff 0%, #f4f4f4 38%, #d9d9d9 72%, #bdbdbd 100%)",
                boxShadow:
                  "inset -0.18vmin -0.22vmin 0.45vmin rgba(0,0,0,0.28), inset 0.2vmin 0.25vmin 0.4vmin rgba(255,255,255,0.65)",
              }}
            >
              <Image
                src="/images/golf-ball.jpg"
                alt=""
                fill
                sizes="20vw"
                className="scale-[1.65] object-cover object-[50%_40%] opacity-90 mix-blend-multiply"
                aria-hidden
                priority
              />
              <div
                className="absolute inset-0 rounded-full"
                style={{
                  background:
                    "radial-gradient(circle at 30% 25%, rgba(255,255,255,0.55), transparent 42%)",
                }}
                aria-hidden
              />
            </div>
          </div>
        </div>

        {/* Plunge into the cup → black */}
        <div
          className="pointer-events-none absolute inset-0 bg-black"
          style={{ opacity: blackOpacity }}
          aria-hidden
        />

        {/* Hole vignette during final plunge */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: clamp(plungeT * 1.4),
            background:
              "radial-gradient(circle at 50% 48%, transparent 0%, transparent 8%, rgba(0,0,0,0.55) 28%, #000 62%)",
          }}
          aria-hidden
        />

        <div
          className={cn(
            "absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-16",
            "bg-gradient-to-t from-black/55 via-black/15 to-transparent"
          )}
          style={{ opacity: hintOpacity }}
        >
          <p className="text-[0.7rem] font-medium uppercase tracking-[0.28em] text-white/80">
            Scroll to putt
          </p>
          <ChevronDown
            className="h-5 w-5 animate-cinematic-nudge text-white/80"
            aria-hidden
          />
          <button
            type="button"
            onClick={skipToLanding}
            className="mt-1 text-xs text-white/55 underline-offset-4 transition hover:text-white hover:underline"
          >
            Skip intro
          </button>
        </div>
      </div>
    </section>
  );
}
