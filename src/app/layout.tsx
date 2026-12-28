// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Inter, Mrs_Saint_Delafield } from "next/font/google";
import { ToTop } from "@/components/to-top";
import { Help } from "@/guide/help";
import "./globals.css";

/**
 * This font from the Braille Institute makes 0 and O, and 1 and l, easy to tell apart, which matters for license
 * numbers.
 */
const text = Atkinson_Hyperlegible_Next({ variable: "--font-text", subsets: ["latin"] });
/** For headings, buttons and the menu. */
const title = Inter({ variable: "--font-title", subsets: ["latin"] });
/** Only for names in a signature. */
const signature = Mrs_Saint_Delafield({ variable: "--font-hand", subsets: ["latin"], weight: "400" });

export const metadata: Metadata = {
  title: { default: "Advantage Provider Desk", template: "%s | Advantage Provider Desk" },
  description: "A prototype for provider credentialing and verification.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${text.variable} ${title.variable} ${signature.variable}`}>
      <body>
        {children}
        <ToTop />
        <Help />
      </body>
    </html>
  );
}
