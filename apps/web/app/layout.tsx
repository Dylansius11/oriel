import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BRAND_NAME } from "../src/lib/brand";
import "./globals.css";

export const metadata: Metadata = { title: BRAND_NAME };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
