import { describe, expect, it } from "vitest";
import {
  computeLiquidationNav,
  computeLtvBps,
  computeMaxBorrow,
  formatBps,
  formatNav,
  formatShares,
  formatUsdc,
  parseUnits,
  shortenAddress,
} from "./format";

describe("format helpers (exact bigint money math)", () => {
  it("formats 7-decimal USDC and share amounts without floating point", () => {
    expect(formatUsdc(10_025_000_000_000n)).toBe("1,002,500.00 USDC");
    expect(formatShares(12_000_000_000_000n)).toBe("1,200,000");
    expect(formatShares(401_774_473_415n, 2)).toBe("40,177.44");
    expect(formatNav(9_550_000n)).toBe("0.9550");
  });

  it("computes demo LTV and max borrow matching testnet receipts", () => {
    const ltvInitial = computeLtvBps(10_025_000_000_000n, 12_000_000_000_000n, 10_000_000n);
    const ltvWarning = computeLtvBps(10_025_000_000_000n, 12_000_000_000_000n, 9_550_000n);
    const ltvStress = computeLtvBps(10_025_000_000_000n, 12_000_000_000_000n, 9_000_000n);
    expect(ltvInitial).toBe(8354);
    expect(ltvWarning).toBe(8747);
    expect(ltvStress).toBe(9282);
    expect(formatBps(ltvInitial)).toBe("83.54%");

    const maxBorrow = computeMaxBorrow(12_000_000_000_000n, 10_000_000n, 8500, 25);
    expect(formatUsdc(maxBorrow)).toBe("1,017,456.35 USDC");

    const liqNav = computeLiquidationNav(10_025_000_000_000n, 12_000_000_000_000n, 9000);
    expect(formatNav(liqNav)).toBe("0.9282");
  });

  it("parses user decimals into 7-decimal bigint safely", () => {
    expect(parseUnits("1,000,000")).toBe(10_000_000_000_000n);
    expect(parseUnits("0.9550")).toBe(9_550_000n);
    expect(parseUnits("not-a-number")).toBeNull();
  });

  it("shortens Stellar addresses cleanly", () => {
    expect(shortenAddress("CDJBUES46UBO6VSLI2NKHYDIBXXT5DKWOUPGFJDGBSK5IHQKKSTZ7REN")).toBe(
      "CDJBUE...7REN",
    );
  });
});
