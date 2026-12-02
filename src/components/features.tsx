import {
  BarChart3,
  Gift,
  Keyboard,
  Radio,
  Share2,
  Trophy,
} from "lucide-react";

const features = [
  {
    title: "Live scoring",
    description:
      "Update scores as groups finish so the pro shop always knows where the night stands.",
    icon: Radio,
  },
  {
    title: "Automatic standings",
    description:
      "Standings refresh themselves—no end-of-night spreadsheet scramble for your staff.",
    icon: BarChart3,
  },
  {
    title: "Multiple formats",
    description:
      "Run stroke play, scramble, or skins nights with the same simple workflow.",
    icon: Trophy,
  },
  {
    title: "Free for courses",
    description:
      "Your course pays nothing to use FairCard for leagues and tournaments.",
    icon: Gift,
  },
  {
    title: "Easy score entry",
    description:
      "Staff or organizers enter scores quickly on phone or laptop—no special training required.",
    icon: Keyboard,
  },
  {
    title: "Results sharing",
    description:
      "Send clean results to captains and regulars so everyone sees the same final board.",
    icon: Share2,
  },
];

export function Features() {
  return (
    <section
      id="features"
      className="scroll-mt-20 border-b border-border bg-mist py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-fairway-dark sm:text-4xl">
            Built for course managers
          </h2>
          <p className="mt-3 text-base text-muted-foreground sm:text-lg">
            Everything you need to keep league nights organized—without extra
            work for your staff.
          </p>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.title}
                className="rounded-2xl border border-border bg-white p-6 shadow-sm shadow-fairway-dark/5 transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-fairway-soft text-primary">
                  <Icon className="h-5 w-5" aria-hidden />
                </div>
                <h3 className="font-display text-lg font-semibold text-foreground">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
