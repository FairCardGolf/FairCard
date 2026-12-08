import Image from "next/image";
import { Check, Flag } from "lucide-react";

const features = [
  { label: "League Management" },
  { label: "Tournaments" },
  { label: "Live Scoring" },
  { label: "Handicaps" },
  { label: "Course GPS", soon: true },
  { label: "Digital Scorecards", soon: true },
];

export function HomeHero() {
  return (
    <section
      id="top"
      className="relative isolate min-h-[100svh] overflow-hidden bg-[#101211]"
    >
      <div className="absolute inset-0">
        <Image
          src="/images/hero-golf-cinematic.jpg"
          alt="Sunset putting green with a golf ball approaching the hole"
          fill
          priority
          className="object-cover object-[68%_center]"
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#102C22]/90 via-[#102C22]/55 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101211]/75 via-transparent to-[#101211]/35" />
      </div>

      <div className="relative mx-auto flex min-h-[100svh] max-w-6xl flex-col justify-center px-4 pb-36 pt-28 sm:px-6 sm:pb-40 sm:pt-32">
        <p className="home-eyebrow text-[0.72rem] font-semibold tracking-[0.22em] text-[#C9AB72] sm:text-xs">
          THE NEXT GENERATION OF GOLF
        </p>

        <h1 className="mt-5 max-w-2xl font-[family-name:var(--font-serif)] text-[2.75rem] leading-[1.05] tracking-tight text-[#F8F7F3] sm:text-6xl lg:text-[4.35rem]">
          <span className="block">One Game.</span>
          <span className="block">One Platform.</span>
          <span className="mt-1 block italic text-[#C9AB72]">
            Everything Golf.
          </span>
        </h1>

        <p className="mt-6 max-w-xl text-base leading-relaxed text-[#F8F7F3]/78 sm:text-lg">
          A complete golf platform for your course and your golfers. Manage
          leagues, tournaments, live scoring, handicaps and more — all in one
          place.
        </p>

        <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
          <a
            href="#contact"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#C9AB72] px-7 text-sm font-semibold text-[#101211] transition hover:brightness-105"
          >
            <Flag className="h-4 w-4" aria-hidden />
            For Golf Courses
          </a>
          <a
            href="#golfers"
            className="inline-flex h-12 items-center justify-center rounded-full border border-[#C9AB72]/80 bg-white/5 px-7 text-sm font-semibold text-[#F8F7F3] backdrop-blur-md transition hover:bg-white/10"
          >
            For Golfers
          </a>
        </div>

        <p className="mt-5 flex items-center gap-2 text-sm font-medium text-[#F8F7F3]/85">
          <Check className="h-4 w-4 text-[#C9AB72]" aria-hidden />
          Always free for golf courses.
        </p>

        <div className="absolute inset-x-4 bottom-8 sm:inset-x-6 sm:bottom-10">
          <div className="mx-auto max-w-6xl overflow-x-auto rounded-2xl border border-[rgba(201,171,114,0.35)] bg-[rgba(16,44,34,0.55)] px-2 py-3 shadow-[0_20px_50px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:px-3">
            <ul className="flex min-w-max items-stretch justify-between gap-1 sm:min-w-0 sm:gap-0">
              {features.map((feature, index) => (
                <li
                  key={feature.label}
                  className={`flex flex-1 items-center px-3 py-1 sm:px-4 ${
                    index > 0
                      ? "border-l border-[rgba(201,171,114,0.22)]"
                      : ""
                  }`}
                >
                  <div className="min-w-[7.5rem] text-center sm:min-w-0">
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-[#F8F7F3] sm:text-[0.72rem]">
                      {feature.label}
                    </p>
                    {feature.soon ? (
                      <p className="mt-1 text-[0.65rem] font-medium text-[#C9AB72]/90">
                        Coming soon
                      </p>
                    ) : (
                      <p className="mt-1 text-[0.65rem] text-[#F8F7F3]/55">
                        Available now
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
