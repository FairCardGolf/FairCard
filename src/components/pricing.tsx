import Image from "next/image";

export function Pricing() {
  return (
    <section
      id="pricing"
      className="relative scroll-mt-20 overflow-hidden border-b border-border py-20 sm:py-24"
    >
      <Image
        src="/images/course-fairway.jpg"
        alt=""
        fill
        className="object-cover opacity-20"
        sizes="100vw"
        aria-hidden
      />
      <div className="absolute inset-0 bg-gradient-to-b from-background via-background/95 to-background" />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-xl text-center">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-fairway-dark sm:text-4xl">
            Pricing
          </h2>
          <p className="mt-3 text-base text-muted-foreground sm:text-lg">
            One simple plan for golf courses.
          </p>
        </div>

        <div className="mx-auto mt-10 max-w-md rounded-3xl border border-border bg-white p-8 text-center shadow-lg shadow-fairway-dark/5 sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-wider text-fairway">
            For courses
          </p>
          <h3 className="mt-3 font-display text-3xl font-semibold text-foreground">
            Free for your course.
          </h3>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            There is no cost to the course. Use FairCard for leagues and
            tournaments without adding a software bill.
          </p>
          <a
            href="#contact"
            className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground transition hover:bg-fairway-dark sm:w-auto"
          >
            Get more info
          </a>
        </div>
      </div>
    </section>
  );
}
