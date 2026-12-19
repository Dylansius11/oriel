import type { ArtId } from "../lib/art-catalog";

export const HERO_GLYPH_SEEDS: ReadonlyArray<string> = [
  "CCSF5EYLASUU2INWLPHEH2JGTZXTBKTOELX5D6KJTPTQPIUO6IO7ZFCO",
  "CBICM4PIPOJPU6L74YJWVYANG74LWH3UWCARFVNO7OIQDIEDRF53PS75",
  "CCG5FE7DX4VCSAWFQNQQN4Y5PYFIGYZIIWBUO3OPHOJL2AYXV3XZ6ND4",
  "CDJBUES46UBO6VSLI2NKHYDIBXXT5DKWOUPGFJDGBSK5IHQKKSTZ7REN",
  "CAN35HV6O3K7BRXEGCI3UFQYOZK5OCADSJ7EA6ZZZZ6M7OYK2GWFDXWR",
  "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
  "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
  "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
  "ORSH",
  "NAV 1.0000",
  "LIEN ACTIVE #100",
  "STEP TOO LARGE #401",
  "CAP-71",
  "PROTOCOL 30",
];

export const HERO_CONTENT = {
  eyebrow: "Self-custody credit on Stellar",
  headlineLines: ["Your shares stay.", "Your capital moves."] as const,
  lead: "Borrow USDC against tokenized fund shares in one signature. The shares never leave your own account, so they keep earning the fund's yield.",
  primaryCta: { label: "Launch app", href: "/app" },
  secondaryCta: { label: "Watch it work", href: "#perspective" },
  proofStrip: [
    "Built on Stellar",
    "Soroban smart accounts",
    "CAP-71 delegated auth",
    "Priced at issuer NAV",
    "Testnet protocol 30",
    "Open source",
  ] as const,
};

export const PERSPECTIVE_CONTENT = {
  eyebrow: "Self-custodied lien",
  titleLines: ["A new perspective", "on borrowing."] as const,
  copy: "Other platforms ask you to send your collateral somewhere. Oriel lets your own account hold it, and lock it.",
  dashboard: {
    accountLabel: "Alice's Oriel account",
    accountAddress: "CDJBUES46UBO6VSLI2NKHYDIBXXT5DKWOUPGFJDGBSK5IHQKKSTZ7REN",
    assetCode: "ORSH",
    assetIssuer: "GAE6AR...IVFO",
    pledged: "1,200,000",
    borrowed: "1,000,000",
    debt: "1,002,500.00",
    ltv: "83.54%",
    nav: "1.0000",
    status: "active" as const,
    feeNote: "Includes 0.25% origination fee",
    ledger: 6316889,
  },
};

export interface LienStoryStep {
  id: string;
  index: string;
  title: string;
  description: string;
  ltv: number;
  ltvText: string;
  nav: string;
  debt: string;
  status: "active" | "at-risk" | "foreclosable" | "closed";
  statusLabel: string;
  stamp?: { code: string; detail: string };
  foreclosureSplit?: {
    soldShares: string;
    soldPercent: number;
    returnedShares: string;
    returnedPercent: number;
    repaidUsdc: string;
    badDebt: string;
  };
  txHash: string;
  ledger: number | null;
  beatLabel: string;
}

export const LIEN_STORY_CONTENT = {
  eyebrow: "Testnet receipts, step by step",
  title: "The lien, live.",
  subtitle: "Every state change below was recorded on Stellar testnet protocol 30.",
  badgeLabel: "Simulated issuer and NAV",
  steps: [
    {
      id: "borrowed",
      index: "01",
      title: "Borrowed.",
      description:
        "1,000,000 USDC drawn in one signature. 1,200,000 shares stay in Alice's account.",
      ltv: 83.54,
      ltvText: "83.54%",
      nav: "1.0000",
      debt: "1,002,500.00 USDC",
      status: "active",
      statusLabel: "Active",
      txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
      ledger: 6316889,
      beatLabel: "Beat B04",
    },
    {
      id: "nav-markdown",
      index: "02",
      title: "NAV marks down to 0.9550.",
      description: "The issuer's NAV moves; Oriel re-prices instantly.",
      ltv: 87.47,
      ltvText: "87.47%",
      nav: "0.9550",
      debt: "1,002,500.00 USDC",
      status: "at-risk",
      statusLabel: "At risk",
      txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
      ledger: 6316893,
      beatLabel: "Beat B06",
    },
    {
      id: "step-refused",
      index: "03",
      title: "A jump to 0.9000 is refused.",
      description:
        "Sudden price jumps need an explicit override; a thin-market trade cannot do this. Then the override lands: LTV 92.82%, Foreclosable.",
      ltv: 92.82,
      ltvText: "92.82%",
      nav: "0.9000",
      debt: "1,002,500.00 USDC",
      status: "foreclosable",
      statusLabel: "Foreclosable",
      stamp: {
        code: "StepTooLarge (#401)",
        detail: "5.76% move blocked by 5.00% step guard before explicit override",
      },
      txHash: "3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61",
      ledger: 6316895,
      beatLabel: "Beats B07 & B08",
    },
    {
      id: "foreclosure",
      index: "04",
      title: "One-transaction foreclosure.",
      description:
        "A keeper settles it atomically: 1,159,822.55 shares sold, 1,012,525.09 USDC repaid, 0 bad debt, 40,177.45 shares returned to Alice.",
      ltv: 0,
      ltvText: "0.00%",
      nav: "0.9000",
      debt: "0.00 USDC",
      status: "closed",
      statusLabel: "Settled",
      foreclosureSplit: {
        soldShares: "1,159,822.55 ORSH",
        soldPercent: 96.65,
        returnedShares: "40,177.45 ORSH",
        returnedPercent: 3.35,
        repaidUsdc: "1,012,525.09 USDC",
        badDebt: "0 USDC",
      },
      txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
      ledger: 6316900,
      beatLabel: "Beat B09",
    },
  ] as ReadonlyArray<LienStoryStep>,
};

export const PAINTED_CARDS_CONTENT = {
  eyebrow: "Built for real constraints",
  cards: [
    {
      id: "wallet",
      artId: "A07" as ArtId,
      title: "Connect the wallet you already use.",
      caption:
        "CAP-71 delegated auth lets Freighter sign for your Oriel smart account without migrating keys.",
    },
    {
      id: "nav",
      artId: "A06" as ArtId,
      title: "Priced at NAV, not at a thin market.",
      caption:
        "In February 2026 a thin-market oracle exploit on Stellar drained about 10.2M USD. Oriel prices strictly from issuer NAV with freshness and step guards.",
    },
  ] as const,
};

export const STATEMENT_CONTENT = {
  eyebrow: "The account is the lock",
  statement: "A normal wallet can always sign a transfer. An Oriel account can refuse one.",
  body: "Pledged shares cannot leave, not by you, not by us, not by anyone, until the loan is closed. The rule runs in the account's own authorization code on Stellar.",
  linkLabel: "Read the security model",
  linkHref: "/app/proof#boundaries",
};

export interface PillarItem {
  numeral: string;
  title: string;
  body: string;
  fact: string;
  artId: ArtId;
  featured?: boolean;
}

export const PILLARS_CONTENT = {
  eyebrow: "Institutional risk controls",
  title: "Four things a bank would ask. Answered on-chain.",
  items: [
    {
      numeral: "I.",
      title: "One signature.",
      body: "Move in, then borrow. Two wallet prompts from a funded wallet to dollars.",
      fact: "2 prompts",
      artId: "A09",
      featured: true,
    },
    {
      numeral: "II.",
      title: "Your custody, always.",
      body: "The shares sit in an account only your wallet controls. Lenders get a lien, never the keys.",
      fact: "0 shares moved",
      artId: "A10",
    },
    {
      numeral: "III.",
      title: "Priced at NAV.",
      body: "Issuer NAV with staleness and step limits, never a thin order book.",
      fact: "step limit 5% (#401)",
      artId: "A11",
    },
    {
      numeral: "IV.",
      title: "Only the real asset.",
      body: "Collateral is pinned to its issuer. Lookalike tokens are refused.",
      fact: "10,994 accounts hit by lookalikes",
      artId: "A12",
    },
  ] as ReadonlyArray<PillarItem>,
};

export const NUMBERS_CONTENT = {
  eyebrow: "Market scale & testnet timing",
  statement:
    "Billions in tokenized funds already live on Stellar. Until now, their holders could not use them as money.",
  stats: [
    {
      value: "$5B+",
      label: "Tokenized real-world assets on Stellar",
      source: "SDF Q3 2026 report",
    },
    {
      value: "40%+",
      label: "Instant redemptions requested evenings, nights or weekends",
      source: "SDF Meridian 2026",
    },
    {
      value: "~5 s",
      label: "From signature to 1,000,000 USDC on testnet",
      source: "Oriel demo receipts",
    },
    {
      value: "0",
      label: "Shares that ever leave the holder's account",
      source: "Enforced by __check_auth",
    },
  ] as const,
};

export interface ProofReceiptSlide {
  beatId: string;
  beatName: string;
  explanation: string;
  status: "Success" | "Refused as designed";
  refusalCode?: string;
  ledger: number | null;
  txHash: string;
  highlight: string;
}

export const PROOF_CONTENT = {
  eyebrow: "On-chain receipts",
  title: "Don't trust us. Verify.",
  linkLabel: "Open the full proof page",
  linkHref: "/app/proof",
  slides: [
    {
      beatId: "B04",
      beatName: "Borrow 1,000,000 USDC",
      explanation:
        "One signature registers the lien inside Alice's Oriel account and disburses 1,000,000 USDC while 1,200,000 ORSH remain in place.",
      status: "Success",
      ledger: 6316889,
      txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
      highlight: "LTV 83.54% · Debt 1,002,500.00 USDC",
    },
    {
      beatId: "B05",
      beatName: "LienActive refused transfer",
      explanation:
        "Alice attempted to transfer 100,000 pledged ORSH out of her Oriel account. The account's __check_auth rejected the call on-chain.",
      status: "Refused as designed",
      refusalCode: "LienActive (#100)",
      ledger: 6316891,
      txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
      highlight: "Balance unchanged: 1,200,000 ORSH",
    },
    {
      beatId: "B06",
      beatName: "Issuer NAV mark-down",
      explanation:
        "Simulated issuer published NAV 0.9550 within the 5% step limit. Loan health transitioned immediately to At risk at 87.47% LTV.",
      status: "Success",
      ledger: 6316893,
      txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
      highlight: "NAV 0.9550 · LTV 87.47%",
    },
    {
      beatId: "B07",
      beatName: "StepTooLarge refusal",
      explanation:
        "An unflagged NAV jump from 0.9550 to 0.9000 (-5.76%) exceeded the 5% guard and was rejected in simulation until explicit override.",
      status: "Refused as designed",
      refusalCode: "StepTooLarge (#401)",
      ledger: null,
      txHash: "",
      highlight: "Refused in simulation (no hash, by design)",
    },
    {
      beatId: "B09",
      beatName: "Atomic keeper foreclosure",
      explanation:
        "After the override pushed LTV to 92.82%, a keeper settled debt + 1% fee in one transaction with zero bad debt and returned surplus shares.",
      status: "Success",
      ledger: 6316900,
      txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
      highlight: "40,177.45 ORSH returned · 0 bad debt",
    },
    {
      beatId: "B03",
      beatName: "UnknownIssuer refused in simulation",
      explanation:
        "A lookalike ORSH token minted by another issuer was rejected before signing because collateral is pinned to the canonical SAC identity.",
      status: "Refused as designed",
      refusalCode: "UnknownIssuer (#300)",
      ledger: null,
      txHash: "",
      highlight: "Refused in simulation (no hash, by design)",
    },
  ] as ReadonlyArray<ProofReceiptSlide>,
};

export const KEYSTONE_CONTENT = {
  eyebrow: "Testnet protocol 30",
  titleLines: ["Build on what", "you already own."] as const,
  lead: "Open an Oriel account on testnet in under a minute.",
  primaryCta: { label: "Launch app", href: "/app" },
  secondaryCta: { label: "Read the docs", href: "/app/proof" },
};
