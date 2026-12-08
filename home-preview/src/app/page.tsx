import { HomeHeader } from "@/components/home/home-header";
import { HomeHero } from "@/components/home/home-hero";
import { ScrollPutt } from "@/components/home/scroll-putt";
import {
  CourseBand,
  GetStartedSection,
  GolferAppSection,
  HomeFooter,
  ManagerHubShowcase,
  PlatformSection,
  PricingSection,
  SpreadsheetsSection,
} from "@/components/home/home-sections";

export default function HomePage() {
  return (
    <div className="home-premium flex min-h-full flex-1 flex-col bg-[#101211]">
      <HomeHeader />
      <main className="flex-1">
        <HomeHero />
        <ScrollPutt />
        <PlatformSection />
        <CourseBand />
        <SpreadsheetsSection />
        <ManagerHubShowcase />
        <GolferAppSection />
        <PricingSection />
        <GetStartedSection />
      </main>
      <HomeFooter />
    </div>
  );
}
