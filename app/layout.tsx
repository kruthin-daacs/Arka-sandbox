import type { Metadata } from "next";
import { Figtree, IBM_Plex_Mono } from "next/font/google";

import "./globals.css";

/* The prototype embedded 17 woff2 files by hand; next/font fetches and
   self-hosts the same two families at build time. */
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
      {/* The app store lives on the authed group, not here — it reads the URL
          (including ?w=), and the auth pages neither use it nor should be
          forced out of static rendering by it. */}
      <body>{children}</body>
    </html>
  );
}
