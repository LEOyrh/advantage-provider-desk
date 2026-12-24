// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Mrs_Saint_Delafield } from "next/font/google";
import { Help } from "@/guide/help";
import "./globals.css";

/** Drawn by the Braille Institute so that 0 and O, or 1 and l, never look alike. License numbers need that. */
const text = Atkinson_Hyperlegible_Next({ variable: "--font-text", subsets: ["latin"] });
/** Only for a name signed under a decision. */
const signature = Mrs_Saint_Delafield({ variable: "--font-hand", subsets: ["latin"], weight: "400" });

export const metadata: Metadata = {
  title: { default: "Advantage Provider Desk", template: "%s | Advantage Provider Desk" },
  description: "A prototype for provider credentialing and verification.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${text.variable} ${signature.variable}`}>
      <body>
        {children}
        <Help />
      </body>
    </html>
  );
}
