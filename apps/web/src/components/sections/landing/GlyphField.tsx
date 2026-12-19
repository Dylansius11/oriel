"use client";

import { useEffect, useRef } from "react";
import { cn } from "../../../lib/cn";

/**
 * Zero-canvas ledger glyph field (revamp-v2 section 6 S1).
 * Real Oriel Stellar testnet contract IDs, transaction hashes, and ledger strings
 * rendered at 5% ink, revealed to ~18% inside a radial mask following the pointer
 * (one rAF-throttled CSS variable update per frame). Drifts subtly on touch devices.
 */
const PROTOCOL_ROWS = [
  "CCSF5EYLASUU2INWLPHEH2JGTZXTBKTOELX5D6KJTPTQPIUO6IO7ZFCO  LIENACTIVE #100  LEDGER 6316891  NAV 0.9550  BAD DEBT 0  SCHEMA 1.0.0",
  "CBICM4PIPOJPU6L74YJWVYANG74LWH3UWCARFVNO7OIQDIEDRF53PS75  ORSH PLEDGED 1,200,000  LTV 83.54%  FORECLOSED 6316900  CAP-71 AUTH",
  "CCG5FE7DX4VCSAWFQNQQN4Y5PYFIGYZIIWBUO3OPHOJL2AYXV3XZ6ND4  STEPTOOLARGE #401  UNKNOWNISSUER #300  RETURNED 40,177.45 ORSH",
  "CDJBUES46UBO6VSLI2NKHYDIBXXT5DKWOUPGFJDGBSK5IHQKKSTZ7REN  D2734C8842056A61  2FC56E7823758429  62104B05AAEDD8FB  PROTOCOL 30",
  "4FFB7DE6754CCA05666B4434CDD3F2B654D14587555FDB7DD80CFF3D  DEBT 1,002,500.00 USDC  ORIG FEE 0.25%  MAX LTV 85.00%  KINK 80.00%",
  "246B2056AEF92CF3016DD8397A2A0D5B014E0D3438DB4A795156694E  WARNING 87.00%  LIQUIDATION 90.00%  MAX NAV AGE 72H  STEP LIMIT 5%",
  "1EF675B7CA44C646A78BD317D5C9E30EC3499A31671A34E3D679F922  ACCOUNTLOCKED #101  APPROVALDISABLED #102  NAVSTALE #402  TESTNET",
  "2A4D590051EC193E2D754A65C7CFA6F5D93199088001296BADCDC9C2  SOLD 1,159,822.55 ORSH  REPAID 1,012,525.09 USDC  FEE 10,025.00",
  "D91B607FC046ADC5B2079CD2F60659873ED854306F61127278F60B25  3F3CA7DBB336F129  0B17E0856E106E8D  ISSUER PINNED  SELF CUSTODY",
  "CCSF5EYLASUU2INWLPHEH2JGTZXTBKTOELX5D6KJTPTQPIUO6IO7ZFCO  LEDGER 6316881  LEDGER 6316885  LEDGER 6316889  LEDGER 6316902",
  "CBICM4PIPOJPU6L74YJWVYANG74LWH3UWCARFVNO7OIQDIEDRF53PS75  LTV 87.47% AT RISK  LTV 92.82% FORECLOSABLE  RESIDUAL TO OWNER",
  "CCG5FE7DX4VCSAWFQNQQN4Y5PYFIGYZIIWBUO3OPHOJL2AYXV3XZ6ND4  LIENACTIVE #100  STEPTOOLARGE #401  UNKNOWNISSUER #300  BAD DEBT 0",
  "CDJBUES46UBO6VSLI2NKHYDIBXXT5DKWOUPGFJDGBSK5IHQKKSTZ7REN  1,000,000 USDC DRAWN  0 SHARES MOVED  ONE SIGNATURE  STELLAR",
  "4FFB7DE6754CCA05666B4434CDD3F2B654D14587555FDB7DD80CFF3D  PROCEEDS 1,012,525.09  DISCOUNT 3.00%  RESERVE FACTOR 10.00%",
];

export interface GlyphFieldProps {
  className?: string;
}

export function GlyphField({ className }: GlyphFieldProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const brightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const bright = brightRef.current;
    if (!wrap || !bright) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const isCoarse = window.matchMedia("(pointer: coarse)").matches;
    let rafId = 0;
    let targetX = 50;
    let targetY = 38;

    const applyMask = () => {
      rafId = 0;
      const mask = `radial-gradient(280px circle at ${targetX.toFixed(1)}% ${targetY.toFixed(1)}%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0) 100%)`;
      bright.style.maskImage = mask;
      bright.style.webkitMaskImage = mask;
    };

    if (isCoarse) {
      let frame = 0;
      const start = performance.now();
      const tick = (now: number) => {
        const t = (now - start) / 1000;
        targetX = 50 + Math.sin(t * 0.35) * 26;
        targetY = 36 + Math.cos(t * 0.28) * 16;
        applyMask();
        frame = window.requestAnimationFrame(tick);
      };
      frame = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(frame);
    }

    const onMove = (e: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetX = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
      targetY = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
      if (rafId === 0) rafId = window.requestAnimationFrame(applyMask);
    };

    applyMask();
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const rowsMarkup = (
    <div className="flex flex-col justify-between h-full w-full py-12 px-4 sm:px-8 select-none">
      {PROTOCOL_ROWS.map((row, i) => (
        <p
          key={`g-${i.toString()}`}
          className="whitespace-nowrap overflow-hidden font-mono text-[10px] sm:text-[11px] leading-[2.4] tracking-[0.14em]"
        >
          {row}  {row}
        </p>
      ))}
    </div>
  );

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
      )}
    >
      {/* Base static layer at 5% ink */}
      <div className="absolute inset-0 text-ink/[0.045]">{rowsMarkup}</div>

      {/* Pointer spotlight layer at ~18% ink desktop, subtle 10% on mobile */}
      <div
        ref={brightRef}
        className="absolute inset-0 text-ink/[0.10] md:text-ink/[0.18]"
        style={{
          maskImage: "radial-gradient(280px circle at 50% 38%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0) 100%)",
          WebkitMaskImage:
            "radial-gradient(280px circle at 50% 38%, rgba(0,0,0,1) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0) 100%)",
        }}
      >
        {rowsMarkup}
      </div>

      {/* Edge vignette so text melts softly into paper */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 85% 75% at 50% 44%, transparent 45%, var(--paper) 100%)",
        }}
      />
    </div>
  );
}
