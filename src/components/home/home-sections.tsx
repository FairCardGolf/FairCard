import Image from "next/image";
import {
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  Flag,
  Radio,
  Smartphone,
  Trophy,
  Users,
} from "lucide-react";
import { ContactForm } from "@/components/contact-form";
import { BrandLogo } from "@/components/brand-logo";

const courseBenefits = [
  "League scheduling without spreadsheet chaos",
  "Player and roster management in one place",
  "Tournament organization with clear formats",
  "Handicap tracking labeled as FairCard Handicap",
  "Live scoring for staff and organizers",
  "Automatic standings that stay current",
  "Results and reporting your clubhouse can trust",
];

const hubHighlights = [
  { title: "Leagues", body: "Seasons, events, pairings, and join codes." },
  { title: "Tournaments", body: "Formats, flights, and live scorecards." },
  { title: "Live Scoring", body: "Group boards that update as scores land." },
  { title: "Standings & TV", body: "Clubhouse displays without manager logins." },
];

const golferFeatures = [
  { label: "League participation", status: "Planned" },
  { label: "Tournament participation", status: "Planned" },
  { label: "Live leaderboards", status: "Available via clubhouse displays" },
  { label: "Handicap tracking", status: "FairCard Handicap in Manager Hub" },
  { label: "Historical scorecards", status: "Planned" },
  { label: "Personal statistics", status: "Planned" },
  { label: "Digital scorecards", status: "Coming soon" },
  { label: "Course GPS", status: "Coming soon" },
];

export function PlatformSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-28 bg-[#F2EFE7] py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <p className="home-eyebrow text-xs tracking-[0.2em] text-[#C41236]">
          ONE CONNECTED EXPERIENCE
        </p>
        <h2 className="mt-4 max-w-3xl font-[family-name:var(--font-serif)] text-4xl leading-tight text-[#181818] sm:text-5xl">
          Built for Golf Courses.{" "}
          <span className="italic text-[#DC143C]">Designed for Golfers.</span>
        </h2>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#181818]/75 sm:text-lg">
          FairCard Golf connects clubhouse operations and the golfer experience
          through one platform — so staff run cleaner nights and players stay
          closer to the game.
        </p>

        <div className="mt-14 grid gap-6 lg:grid-cols-2">
          <article className="rounded-3xl border border-[#DC143C]/35 bg-[#181818] p-8 text-[#F2EFE7] shadow-xl">
            <Flag className="h-6 w-6 text-[#DC143C]" aria-hidden />
            <h3 className="mt-4 font-[family-name:var(--font-serif)] text-2xl">
              For golf courses
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#F2EFE7]/75">
              Manager Hub gives authorized staff free tools for leagues,
              tournaments, scoring, standings, and clubhouse television
              displays — with permanent clubhouse isolation and role-aware
              permissions.
            </p>
          </article>
          <article className="rounded-3xl border border-[#DC143C]/40 bg-white/70 p-8 shadow-xl backdrop-blur">
            <Smartphone className="h-6 w-6 text-[#DC143C]" aria-hidden />
            <h3 className="mt-4 font-[family-name:var(--font-serif)] text-2xl text-[#181818]">
              For golfers
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#181818]/75">
              A future FairCard Golf app is planned to bring scorecards, GPS,
              participation, and personal history into one membership — clearly
              labeled as planned until those features ship.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}

export function SpreadsheetsSection() {
  return (
    <section id="features" className="scroll-mt-28 bg-[#181818] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-start gap-12 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <p className="home-eyebrow text-xs tracking-[0.2em] text-[#F2EFE7]/80">
              SIMPLIFY THE NIGHT
            </p>
            <h2 className="mt-4 font-[family-name:var(--font-serif)] text-4xl leading-tight text-[#F2EFE7] sm:text-5xl">
              Stop Managing Golf With{" "}
              <span className="italic text-[#DC143C]">Spreadsheets.</span>
            </h2>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#F2EFE7]/75">
              FairCard replaces fragile side systems with one Manager Hub your
              staff can actually run on league night.
            </p>
          </div>
          <ul className="space-y-3">
            {courseBenefits.map((item) => (
              <li
                key={item}
                className="rounded-2xl border border-[#DC143C]/45 bg-[#F2EFE7]/12 px-4 py-3 text-sm font-medium leading-snug text-[#F2EFE7] shadow-[inset_0_1px_0_rgba(248,247,243,0.08)] backdrop-blur-sm"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function ManagerHubShowcase() {
  return (
    <section className="bg-[#F2EFE7] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="home-eyebrow text-xs tracking-[0.2em] text-[#C41236]">
              MANAGER HUB
            </p>
            <h2 className="mt-4 font-[family-name:var(--font-serif)] text-4xl text-[#181818] sm:text-5xl">
              FairCard Manager Hub
            </h2>
            <p className="mt-4 text-base text-[#181818]/75 sm:text-lg">
              A free operations center for authorized golf courses — leagues,
              tournaments, scoring, standings, results, and Live TV.
            </p>
          </div>
          <p className="rounded-full border border-[#DC143C]/50 bg-white px-4 py-2 text-sm font-semibold text-[#181818]">
            Free for golf courses
          </p>
        </div>

        <div className="mt-12 overflow-hidden rounded-[1.75rem] border border-[#DC143C]/35 bg-[#181818] shadow-2xl">
          <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DC143C]/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/25" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/25" />
            <span className="ml-3 text-xs text-white/50">
              Manager Hub · Live overview
            </span>
          </div>
          <div className="grid gap-0 lg:grid-cols-[220px_1fr]">
            <aside className="border-b border-white/10 bg-[#181818] p-4 lg:border-b-0 lg:border-r">
              <BrandLogo variant="light" className="h-7" />
              <ul className="mt-6 space-y-2 text-sm text-[#F2EFE7]/80">
                {[
                  "Dashboard",
                  "Leagues",
                  "Tournaments",
                  "Scoring",
                  "Standings",
                  "Results",
                  "Live TV",
                  "Settings",
                ].map((item) => (
                  <li
                    key={item}
                    className="rounded-lg px-3 py-2 hover:bg-white/5"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </aside>
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
              {hubHighlights.map((card) => (
                <div
                  key={card.title}
                  className="rounded-2xl border border-[#DC143C]/25 bg-[#F2EFE7] p-5"
                >
                  <p className="text-sm font-semibold uppercase tracking-wide text-[#C41236]">
                    {card.title}
                  </p>
                  <p className="mt-2 text-sm text-[#181818]/80">{card.body}</p>
                </div>
              ))}
              <div className="rounded-2xl border border-[#DC143C]/25 bg-[#181818] p-5 text-[#F2EFE7] sm:col-span-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Tonight&apos;s board</p>
                  <span className="rounded-full bg-[#DC143C]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#FF6B81]">
                    Live
                  </span>
                </div>
                <div className="mt-4 space-y-2">
                  {[
                    ["1", "River Oaks A", "−3"],
                    ["2", "Twilight Crew", "E"],
                    ["3", "Fairway Five", "+1"],
                  ].map(([place, name, score]) => (
                    <div
                      key={name}
                      className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-sm"
                    >
                      <span className="text-[#FF6B81]">{place}</span>
                      <span className="flex-1 px-3">{name}</span>
                      <span className="font-semibold">{score}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-4">
          {[
            { icon: Users, label: "Players" },
            { icon: Trophy, label: "Tournaments" },
            { icon: Radio, label: "Live scoring" },
            { icon: ChartNoAxesCombined, label: "Standings" },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center gap-3 rounded-2xl border border-[#DC143C]/30 bg-white px-4 py-3"
            >
              <item.icon className="h-5 w-5 text-[#DC143C]" aria-hidden />
              <span className="text-sm font-semibold text-[#181818]">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function GolferAppSection() {
  return (
    <section
      id="golfers"
      className="scroll-mt-28 bg-[#181818] py-20 sm:py-28"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="relative mx-auto w-full max-w-[280px]">
          <div className="absolute -inset-8 rounded-full bg-[#DC143C]/15 blur-3xl" />
          <div className="relative overflow-hidden rounded-[2.2rem] border border-[#DC143C]/40 bg-[#181818] p-3 shadow-2xl">
            <div className="overflow-hidden rounded-[1.7rem] bg-[#F2EFE7]">
              <div className="bg-[#181818] px-4 py-5 text-[#F2EFE7]">
                <p className="text-[10px] uppercase tracking-[0.18em] text-[#FF6B81]">
                  FairCard Golf
                </p>
                <p className="mt-1 font-[family-name:var(--font-serif)] text-xl">
                  Your round, refined
                </p>
              </div>
              <div className="space-y-2 p-4">
                {[
                  "Join tonight’s league",
                  "Live board · Thru 12",
                  "FairCard Handicap · 8.4",
                ].map((row) => (
                  <div
                    key={row}
                    className="rounded-xl border border-[#DC143C]/25 bg-white px-3 py-3 text-sm text-[#181818]"
                  >
                    {row}
                  </div>
                ))}
                <p className="pt-2 text-center text-[10px] uppercase tracking-wide text-[#C41236]">
                  App experience · planned
                </p>
              </div>
            </div>
          </div>
        </div>

        <div>
          <p className="home-eyebrow text-xs tracking-[0.2em] text-[#F2EFE7]/80">
            GOLFER EXPERIENCE
          </p>
          <h2 className="mt-4 font-[family-name:var(--font-serif)] text-4xl text-[#F2EFE7] sm:text-5xl">
            Everything Golf.{" "}
            <span className="italic text-[#DC143C]">One App.</span>
          </h2>
          <p className="mt-4 max-w-xl text-base text-[#F2EFE7]/75">
            The FairCard Golf mobile app is planned to be free to download, with
            a planned annual membership for supported golfer features. Below,
            availability is labeled honestly.
          </p>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {golferFeatures.map((feature) => (
              <li
                key={feature.label}
                className="rounded-2xl border border-[#DC143C]/25 bg-white/5 px-4 py-3"
              >
                <p className="text-sm font-semibold text-[#F2EFE7]">
                  {feature.label}
                </p>
                <p className="mt-1 text-xs text-[#FF6B81]">{feature.status}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function PricingSection() {
  return (
    <section id="pricing" className="scroll-mt-28 bg-[#F2EFE7] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <article className="mx-auto max-w-3xl rounded-[2rem] border border-[#DC143C]/45 bg-white px-6 py-12 text-center shadow-[0_24px_60px_rgba(24,24,24,0.08)] sm:px-12 sm:py-14">
          <p className="home-eyebrow text-xs tracking-[0.22em] text-[#C41236]">
            BUILT FOR GOLF COURSES
          </p>
          <h2 className="mt-4 font-[family-name:var(--font-serif)] text-4xl leading-tight text-[#181818] sm:text-5xl">
            Powerful software.{" "}
            <span className="italic text-[#DC143C]">Zero cost.</span>
          </h2>
          <p className="mt-8 font-[family-name:var(--font-serif)] text-6xl tracking-tight text-[#181818] sm:text-7xl">
            $0
            <span className="ml-2 text-2xl font-medium text-[#181818]/70 sm:text-3xl">
              / year
            </span>
          </p>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[#181818]/75 sm:text-lg">
            Everything your course needs to manage leagues and tournaments
            without expensive software subscriptions.
          </p>
          <ul className="mx-auto mt-8 grid max-w-lg gap-3 text-left sm:grid-cols-2">
            {[
              "League management",
              "Tournament management",
              "Live scoring and standings",
              "Player management",
              "Automatic scheduling",
              "FairCard Manager Hub",
            ].map((item) => (
              <li
                key={item}
                className="rounded-2xl border border-[#DC143C]/35 bg-[#F2EFE7] px-4 py-3 text-sm font-medium text-[#181818]"
              >
                {item}
              </li>
            ))}
          </ul>
          <a
            href="#contact"
            className="mt-10 inline-flex h-12 items-center justify-center rounded-full bg-[#DC143C] px-8 text-sm font-semibold text-white transition hover:brightness-105"
          >
            Get Started for Free
          </a>
          <p className="mt-4 text-sm font-medium text-[#181818]/70">
            No setup fees. No course subscription fees.
          </p>
        </article>
      </div>
    </section>
  );
}

export function GetStartedSection() {
  return (
    <section id="contact" className="scroll-mt-28 bg-[#181818] py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[0.95fr_1.05fr]">
        <div>
          <p className="home-eyebrow text-xs tracking-[0.2em] text-[#F2EFE7]/80">
            GET STARTED
          </p>
          <h2 className="mt-4 font-[family-name:var(--font-serif)] text-4xl text-[#F2EFE7] sm:text-5xl">
            Bring FairCard Golf to your course.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#F2EFE7]/75">
            Tell us about your clubhouse and leagues. We&apos;ll follow up with
            how Manager Hub fits your nights — still free for authorized
            courses.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-[#F2EFE7]/85">
            <li className="flex items-center gap-3">
              <CalendarDays className="h-4 w-4 shrink-0 text-[#DC143C]" aria-hidden />
              Free Manager Hub for authorized golf courses
            </li>
            <li className="flex items-center gap-3">
              <ClipboardList className="h-4 w-4 shrink-0 text-[#DC143C]" aria-hidden />
              We follow up by email with a clear next step
            </li>
          </ul>
        </div>

        <div className="rounded-3xl border border-[#DC143C]/35 bg-[#F2EFE7] p-6 shadow-2xl sm:p-8">
          <ContactForm tone="premium" />
        </div>
      </div>
    </section>
  );
}

export function HomeFooter() {
  return (
    <footer className="border-t border-[#DC143C]/25 bg-[#181818]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <BrandLogo variant="light" className="h-8" />
          <p className="mt-3 text-sm text-[#F2EFE7]/55">© 2026 FairCard Golf</p>
        </div>
        <div className="space-y-2 text-sm text-[#F2EFE7]/70">
          <p>
            Contact:{" "}
            <a
              href="mailto:admin@faircardgolf.com"
              className="text-[#F2EFE7] underline-offset-2 hover:underline"
            >
              admin@faircardgolf.com
            </a>
          </p>
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <a href="/terms" className="hover:text-[#F2EFE7]">
              Terms and Conditions
            </a>
            <a href="/privacy" className="hover:text-[#F2EFE7]">
              Privacy Policy
            </a>
            <a href="/login" className="hover:text-[#F2EFE7]">
              Manager Login
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}

/** Decorative course strip used between sections when needed */
export function CourseBand() {
  return (
    <div className="relative h-40 overflow-hidden bg-[#181818] sm:h-52">
      <Image
        src="/images/course-fairway.jpg"
        alt=""
        fill
        className="object-cover opacity-70"
        sizes="100vw"
        aria-hidden
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#181818]/80 via-transparent to-[#181818]/70" />
    </div>
  );
}
