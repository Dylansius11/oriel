import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { BRAND_NAME } from "../src/lib/brand";
import "./globals.css";

const gambetta = localFont({
  src: [
    {
      path: "../src/fonts/Gambetta-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../src/fonts/Gambetta-Medium.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../src/fonts/Gambetta-Italic.woff2",
      weight: "400",
      style: "italic",
    },
  ],
  display: "swap",
  preload: true,
  adjustFontFallback: "Times New Roman",
  variable: "--font-gambetta",
});

const geist = Geist({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-geist",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-geist-mono",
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
      className={`${gambetta.variable} ${geist.variable} ${geistMono.variable}`}
    >
      <body className="bg-paper text-ink antialiased">
        {children}
        <div aria-hidden="true" className="paper-grain" />
      </body>
    </html>
  );
}
