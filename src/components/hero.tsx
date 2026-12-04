import Image from "next/image";
import {
  ArrowRight,
  BarChart3,
  Eye,
  LogIn,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";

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
  return (
    <section id="top" className="relative bg-white">
      <div className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[68%] sm:block">
          <Image
            src="/images/hero-golf.jpg"
            alt="Misty golf course fairway"
            fill
            priority
            className="object-cover object-[70%_center] opacity-90"
            sizes="70vw"
          />
          <div className="hero-fade-mask absolute inset-0" />
          <div className="absolute inset-0 bg-gradient-to-b from-white/40 via-transparent to-white/70" />
        </div>

        {/* Mobile: softer course wash behind content, text stays readable */}
        <div className="pointer-events-none absolute inset-0 sm:hidden">
          <Image
            src="/images/hero-golf.jpg"
            alt=""
            fill
            priority
            className="object-cover object-center opacity-25"
            sizes="100vw"
            aria-hidden
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white via-white/92 to-white" />
        </div>

        <div className="hero-waves pointer-events-none absolute inset-0 opacity-70" />

        <div className="relative mx-auto flex min-h-[72vh] max-w-6xl items-center px-4 pb-16 pt-10 sm:min-h-[78vh] sm:px-6 sm:pb-20 sm:pt-14">
          <div className="relative z-10 max-w-xl rounded-2xl bg-white/85 p-1 backdrop-blur-[2px] sm:bg-transparent sm:p-0 sm:backdrop-blur-0">
            <h1 className="animate-fade-up text-[2.35rem] font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              <span className="block text-fairway-dark">
                Run better league nights.
              </span>
              <span className="mt-1 block text-fairway">
                Free for your course.
              </span>
            </h1>

            <p className="animate-fade-up-delay mt-5 max-w-md text-base leading-relaxed text-muted-foreground sm:text-lg">
              FairCard is the simple way to manage leagues and scoring without
              the spreadsheets.
            </p>

            <p className="animate-fade-up-delay mt-4 text-sm font-semibold text-fairway sm:text-base">
              Free for courses.
            </p>

            <div className="animate-fade-up-delay-2 mt-8">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <a
                  href="#contact"
                  className="cta-pill inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 text-base font-semibold text-white transition hover:brightness-105"
                >
                  Get more info
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </a>
                <a
                  href="/login"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-fairway/35 bg-white px-7 text-base font-semibold text-fairway-dark shadow-sm transition hover:border-fairway hover:bg-fairway-soft"
                >
                  <LogIn className="h-4 w-4 text-fairway" aria-hidden />
                  Manager Login
                </a>
              </div>
              <a
                href="#how-it-works"
                className="mt-4 flex items-center gap-2 text-sm text-muted-foreground transition hover:text-fairway-dark"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border text-fairway">
                  <Eye className="h-3.5 w-3.5" aria-hidden />
                </span>
                See how FairCard works for your course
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
                  index > 0 ? "border-t border-border/70 sm:border-t-0 lg:border-l" : ""
                } ${index === 1 ? "sm:border-l" : ""} ${index === 2 ? "sm:border-t lg:border-t-0" : ""} ${index === 3 ? "sm:border-t sm:border-l lg:border-t-0" : ""}`}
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
