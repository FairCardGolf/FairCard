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
      className="relative isolate min-h-[100svh] overflow-hidden bg-[#181818]"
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
        <div className="absolute inset-0 bg-gradient-to-r from-[#181818]/92 via-[#181818]/58 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#181818]/78 via-transparent to-[#181818]/40" />
      </div>

      <div className="relative mx-auto flex min-h-[100svh] max-w-6xl flex-col justify-center px-4 pb-36 pt-28 sm:px-6 sm:pb-40 sm:pt-32">
        <p className="home-eyebrow text-[0.72rem] font-semibold tracking-[0.22em] text-[#F2EFE7]/80 sm:text-xs">
          THE NEXT GENERATION OF GOLF
        </p>

        <h1 className="mt-5 max-w-2xl font-[family-name:var(--font-serif)] text-[2.75rem] leading-[1.05] tracking-tight text-[#F2EFE7] sm:text-6xl lg:text-[4.35rem]">
          <span className="block">One Game.</span>
          <span className="block">One Platform.</span>
          <span className="mt-1 block italic text-[#DC143C]">
            Everything Golf.
          </span>
        </h1>

        <p className="mt-6 max-w-xl text-base leading-relaxed text-[#F2EFE7]/80 sm:text-lg">
          A complete golf platform for your course and your golfers. Manage
          leagues, tournaments, live scoring, handicaps and more — all in one
          place.
        </p>

        <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
          <a
            href="#contact"
            className="brand-btn-primary inline-flex h-12 items-center justify-center gap-2 px-7 text-sm font-semibold transition"
          >
            <Flag className="h-4 w-4" aria-hidden />
            For Golf Courses
          </a>
          <a
            href="#golfers"
            className="brand-btn-secondary inline-flex h-12 items-center justify-center px-7 text-sm font-semibold transition"
          >
            For Golfers
          </a>
        </div>

        <p className="mt-5 flex items-center gap-2 text-sm font-medium text-[#F2EFE7]/85">
          <Check className="h-4 w-4 text-[#DC143C]" aria-hidden />
          Always free for golf courses.
        </p>

        <div className="absolute inset-x-4 bottom-8 sm:inset-x-6 sm:bottom-10">
          <div className="mx-auto max-w-6xl overflow-x-auto rounded-2xl border border-[#181818]/10 bg-[#F2EFE7] px-2 py-3 sm:px-3">
            <ul className="flex min-w-max items-stretch justify-between gap-1 sm:min-w-0 sm:gap-0">
              {features.map((feature, index) => (
                <li
                  key={feature.label}
                  className={`flex flex-1 items-center px-3 py-1 sm:px-4 ${
                    index > 0 ? "border-l border-[#181818]/12" : ""
                  }`}
                >
                  <div className="min-w-[7.5rem] text-center sm:min-w-0">
                    <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-[#181818] sm:text-[0.72rem]">
                      {feature.label}
                    </p>
                    {feature.soon ? (
                      <p className="mt-1 text-[0.65rem] font-medium text-[#C41236]">
                        Coming soon
                      </p>
                    ) : (
                      <p className="mt-1 text-[0.65rem] text-[#181818]/55">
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
