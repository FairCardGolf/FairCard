import { ArrowRight } from "lucide-react";

export function Pricing() {
  return (
    <section
      id="pricing"
      className="scroll-mt-20 border-b border-border bg-white py-20 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-fairway-dark sm:text-4xl">
            Pricing
          </h2>
          <p className="mt-3 text-base text-muted-foreground sm:text-lg">
            One simple plan for golf courses.
          </p>
        </div>

        <div className="mx-auto mt-10 max-w-md rounded-3xl border border-border bg-cream/60 p-8 text-center sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-wider text-fairway">
            For courses
          </p>
          <h3 className="mt-3 text-3xl font-bold text-fairway-dark">
            Free for your course.
          </h3>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            There is no cost to the course. Use FairCard for leagues and
            tournaments without adding a software bill.
          </p>
          <a
            href="#contact"
            className="cta-pill mt-8 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-7 text-base font-semibold text-white transition hover:brightness-105 sm:w-auto"
          >
            Get more info
            <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}
