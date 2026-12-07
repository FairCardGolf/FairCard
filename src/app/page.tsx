import { CinematicIntro } from "@/components/cinematic-intro";
import { ContactSection } from "@/components/contact-section";
import { Features } from "@/components/features";
import { Hero } from "@/components/hero";
import { HowItWorks } from "@/components/how-it-works";
import { Pricing } from "@/components/pricing";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function HomePage() {
  return (
    <>
      <CinematicIntro />
      <div className="relative bg-black">
        <SiteHeader />
        <main className="flex-1 bg-white">
          <Hero />
          <HowItWorks />
          <Features />
          <Pricing />
          <ContactSection />
        </main>
        <SiteFooter />
      </div>
    </>
  );
}
