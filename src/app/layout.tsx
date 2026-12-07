import type { Metadata } from "next";
import { Outfit, Plus_Jakarta_Sans } from "next/font/google";
import { AnalyticsBeacon } from "@/components/analytics-beacon";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const outfit = Outfit({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

const siteUrl = "https://faircardgolf.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "FairCard | One App. Everything Golf.",
  description:
    "FairCard helps golf course managers run leagues and tournaments with live scoring, automatic standings, and easy score entry — free for golf courses, built for golfers.",
  keywords: [
    "golf league management",
    "golf course software",
    "league scoring",
    "tournament management",
    "FairCard",
  ],
  authors: [{ name: "FairCard" }],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "FairCard | One App. Everything Golf.",
    description:
      "Free for Golf Courses. Built for Golfers. Live scoring, leagues, and tournaments in one app.",
    url: siteUrl,
    siteName: "FairCard",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/images/cinematic-putting-green.jpg",
        width: 1376,
        height: 768,
        alt: "Championship putting green at golden hour",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "FairCard | One App. Everything Golf.",
    description:
      "Free for Golf Courses. Built for Golfers. Live scoring, leagues, and tournaments in one app.",
    images: ["/images/cinematic-putting-green.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: "/images/faircard-logo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${outfit.variable} h-full`}
    >
      <body className="flex min-h-full flex-col font-sans">
        {children}
        <AnalyticsBeacon />
      </body>
    </html>
  );
}
