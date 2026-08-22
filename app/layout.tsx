import type { Metadata } from "next";
import { Figtree, IBM_Plex_Mono } from "next/font/google";

import "da-insight-sdk/dist/styles.css";
import "./globals.css";


const figtree = Figtree({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-text",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-data",
});

export const metadata: Metadata = {
  title: "Arka — decision intelligence for operators",
  description:
    "Atlas, Operating Surface and threads for reading what moved and what needs you.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${figtree.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
