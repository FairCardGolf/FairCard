import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import { AnalyticsBeacon } from "@/components/analytics-beacon";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const fraunces = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

const siteUrl = "https://faircardgolf.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "FairCard | Golf League Management, Free for Courses",
  description:
    "FairCard helps golf course managers run leagues and tournaments with live scoring, automatic standings, and easy score entry — free for your course.",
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
    title: "FairCard | Golf League Management, Free for Courses",
    description:
      "Run better league nights without the spreadsheets. FairCard is free for golf courses.",
    url: siteUrl,
    siteName: "FairCard",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/images/hero-golf.jpg",
        width: 1800,
        height: 1201,
        alt: "Golf course fairway at golden hour",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "FairCard | Golf League Management, Free for Courses",
    description:
      "Run better league nights without the spreadsheets. FairCard is free for golf courses.",
    images: ["/images/hero-golf.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${fraunces.variable} h-full`}
    >
      <body className="min-h-full flex flex-col font-sans">
        {children}
        <AnalyticsBeacon />
      </body>
    </html>
  );
}
