import { describe, expect, it } from "vitest";
import { evaluateAmountPolicy } from "../../../server/src/policy.js";
import { amountAt, bandOf, bandsFrom, fmt, positionOf, presetsFor, SLIDER_MAX } from "./bands";

const bands = bandsFrom({ confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 });

describe("approval desk bands", () => {
  it("turns the three policy edges into four bands", () => {
    expect(bands.map((b) => b.id)).toEqual(["permit", "consent", "mfa", "deny"]);
    expect(bands.map((b) => b.short)).toEqual(["< $250", "$250 – $499", "$500 – $2,000", "Over $2,000"]);
  });
  it("puts each edge where the server does: consent and MFA from their bar, deny only ABOVE the ceiling", () => {
    const at = (n) => bandOf(bands, n).id;
    expect([at(249), at(250), at(499), at(500), at(1999), at(2000), at(2001), at(99999)]).toEqual(["permit", "consent", "consent", "mfa", "mfa", "mfa", "deny", "deny"]);
  });
  it("agrees with the server's own decision at every edge (parity with evaluateAmountPolicy)", () => {
    const edges = { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 };
    const decisionToBand = { PERMIT: "permit", HITL: "consent", STEP_UP: "mfa", DENY: "deny" };
    for (const a of [0, 1, 249, 250, 251, 499, 500, 501, 1999, 2000, 2001, 2500, 3000]) {
      expect([a, bandOf(bands, a).id]).toEqual([a, decisionToBand[evaluateAmountPolicy({ amount: a, bands: edges }).decision]]);
    }
  });
  it("maps the slider piecewise and back", () => {
    expect(amountAt(bands, 0)).toBe(0);
    expect(amountAt(bands, 250)).toBe(250);
    expect(amountAt(bands, 500)).toBe(500);
    expect(amountAt(bands, 750)).toBe(2000);
    expect(amountAt(bands, SLIDER_MAX)).toBe(3000);
    for (const a of [0, 120, 250, 375, 500, 1250, 2000, 2500]) expect(Math.abs(amountAt(bands, positionOf(bands, a)) - a)).toBeLessThanOrEqual(4);
  });
  it("offers one example payment per band", () => {
    expect(presetsFor(bands).map((p) => bandOf(bands, p.amount).id)).toEqual(["permit", "consent", "mfa", "deny"]);
  });
  it("keeps the slider position finite when the MFA edge equals the ceiling (a zero-width band)", () => {
    const flat = bandsFrom({ confirmUsd: 250, mfaUsd: 1000, denyCeilingUsd: 1000 });
    for (const a of [0, 500, 999, 1000, 1001, 1500]) expect(Number.isFinite(positionOf(flat, a))).toBe(true);
  });
  it("formats dollars", () => { expect(fmt(1250)).toBe("$1,250"); });
});
