import type { BankDraftSlipData } from "../components/shared/BankDraftSlip";
import type { ArtId } from "../lib/art-catalog";
import { txExplorerUrl } from "../lib/explorer";

export const HERO_CONTENT = {
  eyebrow: "SELF-CUSTODY CREDIT ON STELLAR",
  headlineLines: ["Your shares stay.", "Your capital moves."] as const,
  lead: "Borrow USDC against tokenized fund shares in one signature while the shares stay locked in your own account.",
  primaryCta: { label: "Launch app", href: "/app" },
  secondaryCta: { label: "Watch it work", href: "#perspective" },
  receiptTicker: [
    {
      label: "LIENACTIVE #100 REFUSED . LEDGER 6316891",
      href: txExplorerUrl("2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c"),
    },
    {
      label: "FORECLOSED . LEDGER 6316900",
      href: txExplorerUrl("62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d"),
    },
    {
      label: "NAV 0.9550 . STEP LIMIT 5%",
      href: txExplorerUrl("d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413"),
    },
    {
      label: "BAD DEBT 0 . 40,177.45 ORSH RETURNED",
      href: txExplorerUrl("0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492"),
    },
    {
      label: "1,000,000 USDC DRAWN . LEDGER 6316889",
      href: txExplorerUrl("d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811"),
    },
    {
      label: "STEPTOOLARGE #401 OVERRIDE . LEDGER 6316895",
      href: txExplorerUrl("3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61"),
    },
  ] as const,
};

export const PERSPECTIVE_CONTENT = {
  label: "SELF-CUSTODIED LIEN",
  titleLines: ["A new perspective", "on borrowing."] as const,
  copy: "Other lenders ask you to transfer collateral into their pool. Oriel locks your shares inside your own smart account instead.",
  vaultPreview: {
    serial: "No. 0001",
    ledger: 6316889,
    accountShort: "CDJBUES...Z7REN",
    assetCode: "ORSH",
    assetIssuer: "GAE6AR...IVFO",
    pledged: "1,200,000",
    borrowed: "1,000,000",
    debt: "1,002,500.00",
    ltv: "83.54%",
    nav: "1.0000",
    feeNote: "0.25% origination fee included",
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
  },
};

export interface LienBeat {
  id: string;
  index: string;
  shortLabel: string;
  title: string;
  body: string;
  ltv: number;
  ltvText: string;
  nav: string;
  debt: string;
  pledged: string;
  surface: "paper" | "ochre" | "oxblood";
  sealLabel: string;
  sealCode?: string;
  sealTone: "ok" | "ochre" | "oxblood" | "bone";
  scalesAngleDeg: number;
  ledger: number;
  txHash: string;
  refusalNote?: string;
  splitBar?: {
    sold: string;
    soldPct: number;
    returned: string;
    returnedPct: number;
    repaid: string;
    fee: string;
    badDebt: string;
  };
}

export const LIEN_STORY_CONTENT = {
  sectionLabel: "THE LIEN, LIVE",
  provenanceNote: "Simulated issuer and NAV . Real testnet contracts",
  beats: [
    {
      id: "pledged",
      index: "01",
      shortLabel: "Pledged",
      title: "1,200,000 shares stay put.",
      body: "Alice draws 1,000,000 USDC in one signature. Her fund shares never leave her Oriel account; a lien refuses transfers until the debt clears.",
      ltv: 83.54,
      ltvText: "83.54%",
      nav: "1.0000",
      debt: "1,002,500.00 USDC",
      pledged: "1,200,000 ORSH",
      surface: "paper",
      sealLabel: "Active",
      sealTone: "ok",
      scalesAngleDeg: -3.5,
      ledger: 6316889,
      txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    },
    {
      id: "nav-falls",
      index: "02",
      shortLabel: "NAV falls",
      title: "Issuer NAV marks to 0.9550.",
      body: "The issuer publishes a 4.50% drop within the 5% guard. Oriel reprices instantly; health crosses 87% warning while the loan stays open.",
      ltv: 87.47,
      ltvText: "87.47%",
      nav: "0.9550",
      debt: "1,002,500.00 USDC",
      pledged: "1,200,000 ORSH",
      surface: "ochre",
      sealLabel: "At risk",
      sealTone: "ochre",
      scalesAngleDeg: 3.2,
      ledger: 6316893,
      txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    },
    {
      id: "refused",
      index: "03",
      shortLabel: "Refused & override",
      title: "Jump to 0.9000 refused first.",
      body: "A 5.76% step breaches the 5% ceiling and is blocked with StepTooLarge #401. Only after an explicit issuer override does LTV reach 92.82%.",
      ltv: 92.82,
      ltvText: "92.82%",
      nav: "0.9000",
      debt: "1,002,500.00 USDC",
      pledged: "1,200,000 ORSH",
      surface: "oxblood",
      sealLabel: "Foreclosable",
      sealCode: "#401 OVERRIDE",
      sealTone: "bone",
      scalesAngleDeg: 10.5,
      ledger: 6316895,
      txHash: "3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61",
      refusalNote: "StepTooLarge #401 blocked 0.9550 to 0.9000 before explicit override",
    },
    {
      id: "foreclosed",
      index: "04",
      shortLabel: "Foreclosed",
      title: "One atomic transaction. Zero bad debt.",
      body: "An allowlisted liquidator pays 1,012,525.09 USDC including the 10,025.00 fee. Only 1,159,822.55 shares sell; 40,177.45 shares return to Alice.",
      ltv: 0,
      ltvText: "0.00%",
      nav: "0.9000",
      debt: "0.00 USDC",
      pledged: "40,177.45 ORSH RETURNED",
      surface: "paper",
      sealLabel: "Settled",
      sealTone: "ok",
      scalesAngleDeg: 0,
      ledger: 6316900,
      txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
      splitBar: {
        sold: "1,159,822.55 ORSH sold",
        soldPct: 96.65,
        returned: "40,177.45 ORSH returned",
        returnedPct: 3.35,
        repaid: "1,012,525.09 USDC repaid",
        fee: "10,025.00 USDC fee",
        badDebt: "0 bad debt",
      },
    },
  ] as ReadonlyArray<LienBeat>,
};

export const PAINTED_CARDS_CONTENT = {
  cards: [
    {
      id: "refusal",
      artId: "A07" as ArtId,
      label: "CAP-71 DELEGATED AUTH",
      title: "Connect the wallet you already use.",
      caption:
        "Freighter signs authorizations for your deterministic Oriel account. While a lien holds, even your own key cannot pull pledged shares out.",
    },
    {
      id: "nav",
      artId: "A06" as ArtId,
      label: "ISSUER NAV FEED",
      title: "Priced at NAV, not at a thin market.",
      caption:
        "On 22 Feb 2026 a thin-market oracle exploit drained 10.2M USD on Stellar. Oriel prices strictly from issuer NAV with a 5% step limit and 72h freshness pause.",
    },
  ] as const,
};

export const STATEMENT_CONTENT = {
  label: "THE ACCOUNT IS THE LOCK",
  statement:
    "A normal wallet can always sign a transfer. An Oriel account can refuse one.",
  body: "Pledged shares cannot move, not by you, not by us, not by anyone, until the loan closes. The rule runs inside your account's __check_auth on Stellar.",
  linkLabel: "Read the security model",
  linkHref: "/app/proof#honesty",
};

export interface PillarItem {
  numeral: string;
  label: string;
  title: string;
  sentence: string;
  fact: string;
  artId: ArtId;
}

export const PILLARS_CONTENT = {
  title: "Four things a bank would ask.",
  subtitle: "Answered in contract code.",
  items: [
    {
      numeral: "I.",
      label: "YOUR CUSTODY",
      title: "Lenders get a lien, never your keys.",
      sentence:
        "Fund shares sit inside an Oriel smart account derived from your wallet and never enter a pooled vault.",
      fact: "0 SHARES MOVED",
      artId: "A10",
    },
    {
      numeral: "II.",
      label: "PRICED AT NAV",
      title: "Issuer NAV with hard step guards.",
      sentence:
        "Every price carries a staleness ceiling and a 5% step guard so thin order books cannot trigger liquidation.",
      fact: "STEP LIMIT 5% . #401",
      artId: "A11",
    },
    {
      numeral: "III.",
      label: "ISSUER PINNED",
      title: "Only the canonical asset passes.",
      sentence:
        "Collateral binds to the exact SAC contract and issuer; lookalike tickers fail before signing.",
      fact: "10,994 LOOKALIKE ACCOUNTS",
      artId: "A12",
    },
    {
      numeral: "IV.",
      label: "ONE SIGNATURE",
      title: "From funded wallet to USDC in seconds.",
      sentence:
        "Move shares into your Oriel account once, then draw USDC in a single CAP-71 authorization.",
      fact: "2 PROMPTS . ~5 SECONDS",
      artId: "A09",
    },
  ] as ReadonlyArray<PillarItem>,
};

export const NUMBERS_CONTENT = {
  label: "MARKET EVIDENCE",
  statement:
    "Billions in tokenized funds live on Stellar. Until now, holders could not borrow against them without giving up custody.",
  stats: [
    {
      value: "$5B+",
      label: "Tokenized real-world assets on Stellar",
      source: "SDF Q3 report",
    },
    {
      value: "40%+",
      label: "Instant fund redemptions requested off-hours",
      source: "Spiko, Meridian 2026",
    },
    {
      value: "10,994",
      label: "Stellar accounts that paid for lookalike tokens",
      source: "Stellar ledger analysis",
    },
    {
      value: "$10.2M",
      label: "Drained in one thin-market oracle exploit",
      source: "Stellar, 2026-02-22",
    },
  ] as const,
};

export const PROOF_CONTENT = {
  label: "VERIFIABLE TESTNET RECEIPTS",
  title: "Don't trust us. Verify.",
  linkLabel: "Open the full proof ledger",
  linkHref: "/app/proof",
  slips: [
    {
      beatId: "B04",
      title: "Borrow 1,000,000 USDC",
      explanation:
        "One signature records the lien inside Alice's Oriel account and disburses 1,000,000 USDC while 1,200,000 ORSH stay in place.",
      outcome: "success",
      ledger: 6316889,
      txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
      highlight: "LTV 83.54% . DEBT 1,002,500.00 USDC",
      simulated: true,
    },
    {
      beatId: "B05",
      title: "Pledged share transfer refused",
      explanation:
        "Alice signed a transfer of 100,000 pledged ORSH. Her Oriel account rejected the authorization on-chain.",
      outcome: "refused",
      refusalCode: "LIENACTIVE #100",
      ledger: 6316891,
      txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
      highlight: "1,200,000 ORSH UNCHANGED",
      simulated: true,
    },
    {
      beatId: "B06",
      title: "Issuer NAV marks to 0.9550",
      explanation:
        "Simulated issuer lowered NAV by 4.50% within the 5% guard. Loan health entered At risk at 87.47% LTV.",
      outcome: "success",
      ledger: 6316893,
      txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
      highlight: "NAV 0.9550 . LTV 87.47%",
      simulated: true,
    },
    {
      beatId: "B07",
      title: "5.76% NAV jump refused",
      explanation:
        "An unflagged jump from 0.9550 to 0.9000 breached the 5% step limit and failed before signing.",
      outcome: "refused",
      refusalCode: "STEPTOOLARGE #401",
      ledger: null,
      txHash: "",
      highlight: "5.76% STEP BLOCKED",
      simulated: true,
    },
    {
      beatId: "B09",
      title: "One-transaction foreclosure",
      explanation:
        "After explicit override pushed LTV to 92.82%, an allowlisted liquidator cleared debt with 0 bad debt and returned surplus shares.",
      outcome: "success",
      ledger: 6316900,
      txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
      highlight: "40,177.45 ORSH RETURNED . 0 BAD DEBT",
      simulated: true,
    },
    {
      beatId: "B03",
      title: "Lookalike token refused",
      explanation:
        "A second ORSH token from another issuer was rejected before signing by canonical asset pinning.",
      outcome: "refused",
      refusalCode: "UNKNOWNISSUER #300",
      ledger: null,
      txHash: "",
      highlight: "ISSUER PINNING ENFORCED",
      simulated: true,
    },
  ] as ReadonlyArray<BankDraftSlipData>,
};

export const KEYSTONE_CONTENT = {
  titleLines: ["Build on what", "you already own."] as const,
  lead: "Open an Oriel account on Stellar testnet in under a minute.",
  ctaLabel: "Launch app",
  ctaHref: "/app",
};
