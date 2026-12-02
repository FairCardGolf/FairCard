import { ContactForm } from "@/components/contact-form";

export function ContactSection() {
  return (
    <section id="contact" className="scroll-mt-20 bg-white py-20 sm:py-24">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:items-start">
        <div>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-fairway-dark sm:text-4xl">
            Get more info for your course
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
            Tell us a little about your league and we&apos;ll send details on how
            FairCard can help.
          </p>
        </div>

        <div className="relative rounded-3xl border border-border bg-mist/60 p-6 sm:p-8">
          <ContactForm />
        </div>
      </div>
    </section>
  );
}
