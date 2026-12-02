import { ClipboardList, Flag, Sparkles } from "lucide-react";

const steps = [
  {
    title: "Request info",
    description:
      "Tell us about your course and leagues. We’ll send a clear walkthrough of how FairCard fits your nights.",
    icon: ClipboardList,
  },
  {
    title: "Set Up A League or Tournament",
    description:
      "Create your event, add players or teams, and pick a scoring format your staff already knows.",
    icon: Flag,
  },
  {
    title: "Run better league nights",
    description:
      "Enter scores as groups finish, watch standings update, and share results without chasing spreadsheets.",
    icon: Sparkles,
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-b border-border bg-white py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-fairway-dark sm:text-4xl">
            How it works
          </h2>
          <p className="mt-3 text-base text-muted-foreground sm:text-lg">
            Three steps from first conversation to smoother league nights at
            your course.
          </p>
        </div>

        <ol className="mt-12 grid gap-8 sm:grid-cols-3">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="relative">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-fairway-soft text-primary">
                  <Icon className="h-5 w-5" aria-hidden />
                </div>
                <p className="text-xs font-semibold uppercase tracking-wider text-fairway">
                  Step {index + 1}
                </p>
                <h3 className="mt-2 font-display text-xl font-semibold text-foreground">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {step.description}
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
