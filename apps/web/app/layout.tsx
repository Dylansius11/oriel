import type { Metadata, Viewport } from "next";
import { Cinzel, IBM_Plex_Mono, Inter, Newsreader } from "next/font/google";
import type { ReactNode } from "react";
import { Providers } from "../src/components/layout/Providers";
import { BRAND_NAME } from "../src/lib/brand";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  display: "swap",
  variable: "--font-newsreader",
});

const cinzel = Cinzel({
  subsets: ["latin"],
  weight: ["500"],
  display: "swap",
  variable: "--font-cinzel",
});

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-ibm-plex-mono",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: `${BRAND_NAME} | Self-custody credit on Stellar`,
    template: `%s | ${BRAND_NAME}`,
  },
  description:
    "Borrow USDC against tokenized fund shares in one signature. Your shares never leave your own Oriel account on Stellar.",
  openGraph: {
    title: `${BRAND_NAME} | Your shares stay. Your capital moves.`,
    description:
      "Self-custody credit protocol for tokenized fund shares on Stellar testnet. NAV-priced, issuer-pinned, one-transaction foreclosure.",
    type: "website",
    images: [
      {
        url: "/art/og-card.jpg",
        width: 1200,
        height: 630,
        alt: "Oriel self-custody credit on Stellar",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND_NAME} | Your shares stay. Your capital moves.`,
    description:
      "Borrow USDC against tokenized fund shares in one signature while shares stay in your own Oriel account.",
    images: ["/art/og-card.jpg"],
  },
};

export const viewport: Viewport = {
  themeColor: "#F2F0EB",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${cinzel.variable} ${inter.variable} ${ibmPlexMono.variable}`}
    >
      <body className="bg-paper text-ink antialiased">
        <Providers>{children}</Providers>
        <svg
          aria-hidden="true"
          className="paper-grain"
          width="100%"
          height="100%"
          preserveAspectRatio="none"
        >
          <filter id="oriel-paper-grain">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.72"
              numOctaves="3"
              stitchTiles="stitch"
            />
          </filter>
          <rect width="100%" height="100%" filter="url(#oriel-paper-grain)" />
        </svg>
      </body>
    </html>
  );
}
