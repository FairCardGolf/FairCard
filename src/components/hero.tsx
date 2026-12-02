import Image from "next/image";
import { DeviceMockup } from "@/components/device-mockup";

export function Hero() {
  return (
    <section
      id="top"
      className="relative isolate min-h-[100svh] overflow-hidden bg-fairway-dark"
    >
      <Image
        src="/images/hero-golf.jpg"
        alt="Golf course fairway ready for league night"
        fill
        priority
        className="object-cover object-center"
        sizes="100vw"
      />
      <div className="hero-overlay absolute inset-0" />

      <div className="relative mx-auto flex min-h-[100svh] max-w-6xl flex-col justify-center gap-10 px-4 py-24 sm:px-6 lg:flex-row lg:items-center lg:gap-16 lg:py-28">
        <div className="max-w-xl text-white lg:flex-1">
          <p className="animate-fade-up font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            FairCard
          </p>
          <h1 className="animate-fade-up-delay mt-4 font-display text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.25rem]">
            Run better league nights. Free for your course.
          </h1>
          <p className="animate-fade-up-delay-2 mt-5 max-w-lg text-base leading-relaxed text-white/85 sm:text-lg">
            FairCard is the simple way to manage leagues and scoring without the
            spreadsheets. Free for courses.
          </p>
          <div className="animate-fade-up-delay-2 mt-8">
            <a
              href="#contact"
              className="inline-flex h-12 items-center justify-center rounded-xl bg-white px-6 text-base font-semibold text-fairway-dark shadow-lg shadow-black/20 transition hover:bg-mist"
            >
              Get more info
            </a>
            <p className="mt-3 text-sm text-white/75">
              See how FairCard works for your course.
            </p>
          </div>
        </div>

        <div className="animate-fade-up-delay-2 animate-soft-float lg:flex-1">
          <DeviceMockup />
        </div>
      </div>
    </section>
  );
}
