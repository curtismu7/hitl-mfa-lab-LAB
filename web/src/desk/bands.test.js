import { describe, expect, it } from "vitest";
import { amountAt, bandOf, bandsFrom, fmt, positionOf, presetsFor, SLIDER_MAX } from "./bands";

const bands = bandsFrom({ confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 });

describe("approval desk bands", () => {
  it("turns the three policy edges into four bands", () => {
    expect(bands.map((b) => b.id)).toEqual(["permit", "consent", "mfa", "deny"]);
    expect(bands.map((b) => b.short)).toEqual(["< $250", "$250 – $499", "$500 – $1,999", "$2,000 +"]);
  });
  it("puts each edge in the higher band, as the server does", () => {
    const at = (n) => bandOf(bands, n).id;
    expect([at(249), at(250), at(499), at(500), at(1999), at(2000), at(99999)]).toEqual(["permit", "consent", "consent", "mfa", "mfa", "deny", "deny"]);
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
  it("formats dollars", () => { expect(fmt(1250)).toBe("$1,250"); });
});
