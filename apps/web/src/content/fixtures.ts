export interface ContractDeployment {
  name: string;
  key: string;
  contractId: string;
  wasmHash: string;
  deployedLedger: number;
  deployTxHash: string;
  role: string;
}

export interface DemoReceiptBeat {
  beatId: string;
  action: string;
  label: string;
  screen: string;
  feature: string;
  stage: "landed" | "landed_failed" | "simulation";
  outcome: "SUCCESS" | "REFUSED";
  refusalName: string;
  refusalCode?: number;
  txHash: string;
  ledger: number | null;
  summary: string;
  simulatedInputs: ReadonlyArray<string>;
}

export interface RealVsSimulatedRow {
  item: string;
  status: "Real on testnet" | "Simulated & labelled";
  detail: string;
}

export const FIXTURE_NETWORK = {
  network: "testnet",
  passphrase: "Test SDF Network ; September 2015",
  protocol: 30,
  rpcUrl: "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  gitCommit: "d985c2d8ee3a9abb5ec0404f0eca79aae451b9a0",
  bindingRevision: "g2-d985c2d",
  deployedAt: "2026-12-18T15:32:53Z",
  deploymentLedger: 6316862,
} as const;

export const FIXTURE_ADDRESSES = {
  aliceWallet: "GBUI2ZYTIKYFFGA4QAJ7VHLAK2AZIA6FUVB3YXKGHCKOPJEQOLBKUWBI",
  aliceOrielAccount: "CDJBUES46UBO6VSLI2NKHYDIBXXT5DKWOUPGFJDGBSK5IHQKKSTZ7REN",
  issuer: "GAE6ARJYOGCRI3W4I6T6I6ZKXEP5NDBOFFLRDDMTHD4VAB4BEFJJIVFO",
  lookalikeIssuer: "GB6HRELI5XPDI2H5YBXFRS2DV422YKK6S3753DHE6EBJBEFRQELZ4EL3",
  liquidator: "GCUTWVWX4QOHXKMVA36CQLEZOOW55YECGT32TF5B5JWCMQG6PYMFZVI5",
  keeper: "GDCTCC7QFYFCWKPCVCLFNXB5DMJFP6GHLW3ZUFI2BDQM2TL2HHEXTGEZ",
  lp: "GBTRW6COQNWOFSUXGFOGOP6IVBIX4HMNAQU6JVNJFG3ITNLENDISHMQP",
  fundShareContract: "CAN35HV6O3K7BRXEGCI3UFQYOZK5OCADSJ7EA6ZZZZ6M7OYK2GWFDXWR",
  usdcContract: "CCZYXQNIQTZURMTRLPOFVJFL77QBICCDAKPOAODRSFWQ5KQTGODU6FEL",
  lookalikeContract: "CDGD5H246NMEIH7KDTPTFPBTN7XJANDDSALX56K7PUKJKJFXQS4Z2GVQ",
} as const;

export const FIXTURE_ASSET = {
  code: "ORSH",
  name: "Oriel Simulated Treasury Fund",
  issuer: FIXTURE_ADDRESSES.issuer,
  contractId: FIXTURE_ADDRESSES.fundShareContract,
  decimals: 7,
  simulated: true,
  maxLtvBps: 8500,
  warningBps: 8700,
  liquidationBps: 9000,
  discountBps: 300,
  foreclosureFeeBps: 100,
  originationBps: 25,
  stepLimitBps: 500,
  maxAgeSecs: 259_200,
} as const;

export const FIXTURE_USDC = {
  code: "USDC",
  issuer: "GBYLPYBNWUZAGVX5BJUI6M3SKNJSBWPP7MMJXPTKCWVKLA77WO2WGH6W",
  contractId: FIXTURE_ADDRESSES.usdcContract,
  decimals: 7,
  simulated: true,
} as const;

export const FIXTURE_LOOKALIKE = {
  code: "ORSH",
  issuer: FIXTURE_ADDRESSES.lookalikeIssuer,
  contractId: FIXTURE_ADDRESSES.lookalikeContract,
  decimals: 7,
  simulated: true,
} as const;

/** Exact 7-decimal integer amounts matching deployments/testnet-demo-receipts.json */
export const FIXTURE_AMOUNTS = {
  aliceShares: 12_000_000_000_000n, // 1,200,000.0000000 ORSH
  drawUsdc: 10_000_000_000_000n, // 1,000,000.0000000 USDC
  debtWithFee: 10_025_000_000_000n, // 1,002,500.0000000 USDC
  originationFee: 25_000_000_000n, // 2,500.0000000 USDC
  navInitial: 10_000_000n, // 1.0000
  navWarning: 9_550_000n, // 0.9550
  navStress: 9_000_000n, // 0.9000
  poolDeposited: 20_000_000_000_000n, // 2,000,000.0000000 USDC
  poolBorrowed: 10_025_000_000_000n, // 1,002,500.0000000 USDC
  poolAvailableCash: 10_000_000_000_000n, // 1,000,000.0000000 USDC
  poolReserves: 100_250_008_760n, // 10,025.0008760 USDC
  foreclosureSharesSold: 11_598_225_526_585n, // 1,159,822.5526585 ORSH
  foreclosureSharesReturned: 401_774_473_415n, // 40,177.4473415 ORSH
  foreclosureProceeds: 10_125_250_884_708n, // 1,012,525.0884708 USDC
  foreclosureFee: 100_250_008_760n, // 10,025.0008760 USDC
  rescueBuffer: 200_000_000_000n, // 20,000.0000000 USDC
} as const;

export const FIXTURE_RATE_MODEL = {
  baseBps: 200, // 2.00%
  slope1Bps: 600, // 6.00%
  kinkBps: 8000, // 80.00%
  slope2Bps: 6000, // 60.00%
  reserveBps: 1000, // 10.00%
  currentUtilizationBps: 5006, // 50.06%
  borrowAprBps: 575, // 5.75%
  supplyAprBps: 259, // 2.59%
} as const;

export const FIXTURE_CONTRACTS: ReadonlyArray<ContractDeployment> = [
  {
    name: "Oriel Market",
    key: "oriel-market",
    contractId: "CCSF5EYLASUU2INWLPHEH2JGTZXTBKTOELX5D6KJTPTQPIUO6IO7ZFCO",
    wasmHash: "f8faf38f6fe967827996a78a3da88e7c7f37451fffda51fa2287d84ece0da8cc",
    deployedLedger: 6316852,
    deployTxHash: "f812bb4d25cbb32aca852c30be734d2f9edb40721d1c3b71e018d442decad821",
    role: "Asset registry, issuer pinning, lending pool, loans and foreclosure",
  },
  {
    name: "Oriel Factory",
    key: "oriel-factory",
    contractId: "CBICM4PIPOJPU6L74YJWVYANG74LWH3UWCARFVNO7OIQDIEDRF53PS75",
    wasmHash: "78d1bb263ec6d06e7aaba2efad57d225e1472ca5917e9abb215254800cc448e6",
    deployedLedger: 6316850,
    deployTxHash: "5224be863cab0f427b1e697c8081da65857a7c7a1c2bb31a57a07a2f43b70c0a",
    role: "Deterministic deployment of one Oriel account per wallet",
  },
  {
    name: "NAV Feed",
    key: "nav-feed",
    contractId: "CCG5FE7DX4VCSAWFQNQQN4Y5PYFIGYZIIWBUO3OPHOJL2AYXV3XZ6ND4",
    wasmHash: "c43e4de320fb337099ec9fde1fa3c0870b700db846d3ece6061671299d9dc950",
    deployedLedger: 6316848,
    deployTxHash: "d7e7d6ed9874322ff9a65c43f4cc3d566ec4cca7b598bbb1c4a68292275bebb2",
    role: "Publisher-signed NAV with 5% step guard and 72h freshness check",
  },
  {
    name: "Alice Oriel Account",
    key: "oriel-account",
    contractId: "CDJBUES46UBO6VSLI2NKHYDIBXXT5DKWOUPGFJDGBSK5IHQKKSTZ7REN",
    wasmHash: "5d67ef01d7729fe479fb184502df08636d49f832bd47338013159af92dad4be6",
    deployedLedger: 6316885,
    deployTxHash: "1ef675b7ca44c646a78bd317d5c9e30ec3499a31671a34e3d679f922e35feef0",
    role: "Self-custody smart account enforcing default-deny lien policy",
  },
];

export const FIXTURE_RECEIPTS: ReadonlyArray<DemoReceiptBeat> = [
  {
    beatId: "B01",
    action: "lp_deposit",
    label: "Seed lending pool with 2,000,000 USDC",
    screen: "SC-05",
    feature: "F6",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "4ffb7de6754cca05666b4434cdd3f2b654d14587555fdb7dd80cff3de687c5db",
    ledger: 6316881,
    summary: "LP deposited 2,000,000 USDC and minted 2,000,000 pool shares.",
    simulatedInputs: ["Simulated USDC SAC"],
  },
  {
    beatId: "B02a",
    action: "preauthorize_oriel_account",
    label: "Pre-authorize derived Oriel address",
    screen: "SC-01",
    feature: "F2",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "246b2056aef92cf3016dd8397a2a0d5b014e0d3438db4a795156694e0b50a982",
    ledger: 6316883,
    summary: "Issuer authorized the deterministic Oriel address before deployment.",
    simulatedInputs: ["Simulated ORSH", "Simulated issuer"],
  },
  {
    beatId: "B02b",
    action: "deploy_oriel_account",
    label: "Deploy deterministic Oriel account",
    screen: "SC-01",
    feature: "F2",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "1ef675b7ca44c646a78bd317d5c9e30ec3499a31671a34e3d679f922e35feef0",
    ledger: 6316885,
    summary: "Factory deployed Alice's Oriel account matching the predicted address.",
    simulatedInputs: [],
  },
  {
    beatId: "B02c",
    action: "move_in_fund_shares",
    label: "Move in 1,200,000 ORSH shares",
    screen: "SC-01",
    feature: "F3",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "2a4d590051ec193e2d754a65c7cfa6f5d93199088001296badcdc9c273ce026a",
    ledger: 6316887,
    summary: "Alice transferred 1,200,000 ORSH from wallet into her Oriel account.",
    simulatedInputs: ["Simulated ORSH"],
  },
  {
    beatId: "B03",
    action: "quote_lookalike_refusal",
    label: "Lookalike ORSH refused (UnknownIssuer)",
    screen: "SC-02",
    feature: "F4",
    stage: "simulation",
    outcome: "REFUSED",
    refusalName: "UnknownIssuer",
    refusalCode: 300,
    txHash: "",
    ledger: null,
    summary: "Lookalike ORSH from unapproved issuer refused in simulation with #300.",
    simulatedInputs: ["Simulated lookalike token"],
  },
  {
    beatId: "B04",
    action: "open_loan",
    label: "Borrow 1,000,000 USDC in one signature",
    screen: "SC-02",
    feature: "F7",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "d2734c8842056a61508b8aa0ab6b042beca0d417be53413d30e6a27cf4073811",
    ledger: 6316889,
    summary: "Debt 1,002,500.00 USDC (0.25% fee), LTV 83.54%, 1,200,000 shares stayed in account.",
    simulatedInputs: ["Simulated ORSH", "Simulated USDC SAC", "Simulated NAV"],
  },
  {
    beatId: "B05",
    action: "try_move_pledged_shares",
    label: "Attempted share transfer refused (LienActive)",
    screen: "SC-03",
    feature: "F1",
    stage: "landed_failed",
    outcome: "REFUSED",
    refusalName: "LienActive",
    refusalCode: 100,
    txHash: "2fc56e7823758429fc690ebea390ffda29a467242858c0ef121a6784cd6f559c",
    ledger: 6316891,
    summary: "Account __check_auth rejected outgoing transfer of 100,000 ORSH on-chain (#100).",
    simulatedInputs: ["Simulated ORSH"],
  },
  {
    beatId: "B06",
    action: "mark_nav_warning",
    label: "Mark NAV down to 0.9550 (At risk)",
    screen: "SC-07",
    feature: "F5",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "d91b607fc046adc5b2079cd2f60659873ed854306f61127278f60b25c58e0413",
    ledger: 6316893,
    summary: "NAV moved -4.50% within step limit; loan health crossed 87.47% LTV.",
    simulatedInputs: ["Simulated NAV", "Simulated issuer"],
  },
  {
    beatId: "B07",
    action: "mark_nav_step_refusal",
    label: "Unflagged drop to 0.9000 refused (StepTooLarge)",
    screen: "SC-07",
    feature: "F5",
    stage: "simulation",
    outcome: "REFUSED",
    refusalName: "StepTooLarge",
    refusalCode: 401,
    txHash: "",
    ledger: null,
    summary: "Move of 5.76% exceeded 5.00% step limit; rejected in simulation with #401.",
    simulatedInputs: ["Simulated NAV", "Simulated issuer"],
  },
  {
    beatId: "B08",
    action: "mark_nav_stress_override",
    label: "Mark NAV to 0.9000 with explicit override",
    screen: "SC-07",
    feature: "F5",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "3f3ca7dbb336f1294c5b162d3554da5ae6ebe7a38711f53e6dd6dfdb5fb9bf61",
    ledger: 6316895,
    summary: "Publisher override landed NAV 0.9000; LTV reached 92.82% (Foreclosable).",
    simulatedInputs: ["Simulated NAV", "Simulated issuer"],
  },
  {
    beatId: "B09",
    action: "keeper_foreclose",
    label: "One-transaction atomic foreclosure",
    screen: "SC-06",
    feature: "F8",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "62104b05aaedd8fb9a4ea10c3bee188b74d66455598af30eff5fa2f169bf732d",
    ledger: 6316900,
    summary: "Sold 1,159,822.55 ORSH for 1,012,525.09 USDC, 0 bad debt, 40,177.45 ORSH returned.",
    simulatedInputs: ["Simulated ORSH", "Simulated USDC SAC", "Simulated NAV", "Simulated liquidator"],
  },
  {
    beatId: "B10",
    action: "move_out_residual_shares",
    label: "Alice moves out 40,177.45 returned shares",
    screen: "SC-03",
    feature: "F3",
    stage: "landed",
    outcome: "SUCCESS",
    refusalName: "",
    txHash: "0b17e0856e106e8de6cd5c3a002d15a3ffb81051002562e03146259b39e0f492",
    ledger: 6316902,
    summary: "Lien cleared after foreclosure; residual ORSH returned to Alice's wallet.",
    simulatedInputs: ["Simulated ORSH"],
  },
];

export const REAL_VS_SIMULATED: ReadonlyArray<RealVsSimulatedRow> = [
  {
    item: "Oriel account, lien policy, refusals",
    status: "Real on testnet",
    detail: "Custom Soroban account __check_auth enforces LienActive (#100), AccountLocked (#101), ApprovalDisabled (#102).",
  },
  {
    item: "Factory, asset registry, issuer pinning",
    status: "Real on testnet",
    detail: "Deterministic factory deployment and canonical SAC identity check rejecting lookalikes (#300).",
  },
  {
    item: "NAV feed guards, pool, loans, foreclosure",
    status: "Real on testnet",
    detail: "On-chain 5% step limit (#401), 72h freshness check, kinked interest index, atomic foreclosure.",
  },
  {
    item: "Fund share token (ORSH)",
    status: "Simulated & labelled",
    detail: "Classic Stellar asset with AUTH_REQUIRED, AUTH_REVOCABLE, AUTH_CLAWBACK_ENABLED wrapped by SAC.",
  },
  {
    item: "NAV values and stress mark-downs",
    status: "Simulated & labelled",
    detail: "Published by our demo issuer key to rehearse warning and foreclosure paths.",
  },
  {
    item: "Issuer and liquidator keys",
    status: "Simulated & labelled",
    detail: "Controlled by testnet demo server routes; real issuer onboarding is step one of a pilot.",
  },
  {
    item: "USDC liquidity",
    status: "Simulated & labelled",
    detail: "Testnet USDC SAC issued by Oriel because Circle's testnet faucet caps at 20 USDC per 2 hours.",
  },
  {
    item: "Security audits",
    status: "Simulated & labelled",
    detail: "None. Testnet only. Not audited and not an offer of credit.",
  },
];

export const CONTRACT_REFUSAL_EXPLAINER: Record<string, { code: number; title: string; reason: string }> = {
  LienActive: {
    code: 100,
    title: "Pledged shares are locked by your account",
    reason: "Your Oriel account's __check_auth refuses every outgoing call to a pledged asset contract until the loan is closed.",
  },
  AccountLocked: {
    code: 101,
    title: "Account controls are frozen during a live loan",
    reason: "Signers, policies, guardians and upgrades cannot change while any lien is active.",
  },
  ApprovalDisabled: {
    code: 102,
    title: "Token approvals are disabled on pledged assets",
    reason: "Approving a third party to pull collateral shares is blocked to prevent allowance bypasses.",
  },
  UnknownIssuer: {
    code: 300,
    title: "Unrecognized asset issuer",
    reason: "This token shares the ORSH ticker but does not match the issuer pinned in Oriel Market.",
  },
  NavStale: {
    code: 302,
    title: "NAV price is stale",
    reason: "The last issuer NAV update is older than 72 hours. New borrows and foreclosures are paused.",
  },
  OverMaxLtv: {
    code: 303,
    title: "Exceeds 85.00% max borrow LTV",
    reason: "Reduce your borrow amount or move in more ORSH shares so resulting debt stays at or below 85% LTV.",
  },
  StepTooLarge: {
    code: 401,
    title: "NAV step exceeds 5.00% guard",
    reason: "Single NAV updates larger than 5% require an explicit publisher override flag.",
  },
};
