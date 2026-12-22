import { describe, expect, it } from "vitest";
import { draftForAccount, resolveDraftRestore, resolveDraftWrite } from "./protect-draft";

describe("Borrow draft decision", () => {
  it("never saves the default, ignores another account, and restores once", () => {
    const amounts = { parsedDraw: 500n, sharesRaw: 1_000n, totalDebtRaw: 502n };

    expect(resolveDraftWrite({ account: "CA", typedInput: null, ...amounts })).toEqual({
      action: "keep",
    });
    expect(resolveDraftWrite({ account: null, typedInput: "500", ...amounts })).toEqual({
      action: "keep",
    });
    const write = resolveDraftWrite({ account: "CA", typedInput: "500", ...amounts });
    if (write.action !== "save") throw new Error("a typed amount must be saved");
    const { draft } = write;

    expect(draftForAccount(draft, "CB")).toBeNull();
    expect(
      resolveDraftRestore({ draft, account: "CB", restored: new Set(), typedFor: null }),
    ).toBeNull();

    const restored = new Set<string>();
    expect(resolveDraftRestore({ draft, account: "CA", restored, typedFor: null })).toBe("500");
    restored.add("CA");
    expect(resolveDraftRestore({ draft, account: "CA", restored, typedFor: null })).toBeNull();
    expect(
      resolveDraftRestore({ draft, account: "CA", restored: new Set(), typedFor: "CA" }),
    ).toBeNull();
  });
});
