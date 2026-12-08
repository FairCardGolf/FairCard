import type { Metadata } from "next";
import { Cormorant_Garamond, Manrope, Plus_Jakarta_Sans } from "next/font/google";
import { AnalyticsBeacon } from "@/components/analytics-beacon";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const manrope = Manrope({
  variable: "--font-home-sans",
  subsets: ["latin"],
  display: "swap",
});

const cormorant = Cormorant_Garamond({
  variable: "--font-serif",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
});

const siteUrl = "https://faircardgolf.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "FairCard Golf | One Game. One Platform. Everything Golf.",
  description:
    "FairCard Golf is a complete golf platform for courses and golfers — free Manager Hub for authorized courses, with live scoring, leagues, tournaments, and standings.",
  keywords: [
    "golf league management",
    "golf course software",
    "league scoring",
    "tournament management",
    "FairCard Golf",
    "FairCard",
  ],
  authors: [{ name: "FairCard Golf" }],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "FairCard Golf | One Game. One Platform. Everything Golf.",
    description:
      "A complete golf platform for your course and your golfers. Manager Hub is free for authorized golf courses.",
    url: siteUrl,
    siteName: "FairCard Golf",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/images/hero-golf-cinematic.jpg",
        width: 1376,
        height: 768,
        alt: "Sunset putting green with FairCard Golf cinematic hero",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "FairCard Golf | One Game. One Platform. Everything Golf.",
    description:
      "A complete golf platform for your course and your golfers. Manager Hub is free for authorized golf courses.",
    images: ["/images/hero-golf-cinematic.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: "/images/faircard-icon.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${manrope.variable} ${cormorant.variable} h-full`}
    >
      <body className="flex min-h-full flex-col font-sans">
        {children}
        <AnalyticsBeacon />
      </body>
    </html>
  );
}
