import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FairCard Manager Hub Preview",
  description:
    "Isolated Manager Hub preview with sample data. Not connected to production.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
