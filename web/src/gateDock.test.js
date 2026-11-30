import { afterEach, describe, expect, it } from "vitest";
import { DOCK_W, phoneSpot } from "./gateDock";

const setWidth = (w, h = 900) => { window.innerWidth = w; window.innerHeight = h; };
afterEach(() => setWidth(1024, 768));

describe("where the phone opens when it belongs to a dock", () => {
  it("on a wide page it opens to the left of the 26rem dock, so it covers neither the dock nor the picks", () => {
    setWidth(1600);
    const { defaultX, defaultY } = phoneSpot();
    expect(DOCK_W).toBe(416);
    expect(defaultX + 340).toBeLessThanOrEqual(1600 - DOCK_W - 8);
    expect(defaultY).toBeGreaterThanOrEqual(8);
    expect(defaultY + 660).toBeLessThanOrEqual(900);
  });
  it("at 900px and below it leaves placement to the kit (a bottom sheet)", () => {
    setWidth(900);
    expect(phoneSpot()).toEqual({});
  });
});
