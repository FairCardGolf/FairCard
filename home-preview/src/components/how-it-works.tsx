import { ClipboardList, Flag, Sparkles } from "lucide-react";
import { DeviceMockup } from "@/components/device-mockup";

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
      "Golfers enter scores out on the course and updates show in real time—no chasing paper cards or spreadsheets.",
    icon: Sparkles,
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-b border-border bg-white py-20 sm:py-24"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <div className="max-w-xl">
            <h2 className="text-3xl font-bold tracking-tight text-fairway-dark sm:text-4xl">
              How it works
            </h2>
            <p className="mt-3 text-base text-muted-foreground sm:text-lg">
              Three steps from first conversation to smoother league nights at
              your course.
            </p>
          </div>

          <ol className="mt-10 space-y-8">
            {steps.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.title} className="flex gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-fairway-soft text-fairway">
                    <Icon className="h-5 w-5" aria-hidden />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-fairway">
                      Step {index + 1}
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-fairway-dark">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
                      {step.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="animate-soft-float justify-self-center lg:justify-self-end">
          <DeviceMockup />
        </div>
      </div>
    </section>
  );
}
