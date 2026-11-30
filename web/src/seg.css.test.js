// The Transfer gate's picked scenario chip is a quiet tint (fleet UI standard, section 13), but a chip whose call is in flight is Ping Red (owner request 2026-11-19).
// Both rules match the same chip (aria-pressed and .running), so the running rule must carry the gradient itself and come after the pressed rule at the same specificity.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("scenario chip: picked is quiet, running is red", () => {
  const css = readFileSync(path.join(process.cwd(), "src", "app.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sel) => { const at = css.indexOf(`${sel} {`); return at < 0 ? null : { at, body: css.slice(at, css.indexOf("}", at)) }; };
  const pressed = rule('.seg button[aria-pressed="true"]');
  const running = rule(".seg button.running");
  it("the picked rule is a tint with no gradient", () => {
    expect(pressed).not.toBeNull();
    expect(pressed.body).toMatch(/background:\s*var\(--accent-soft\)/);
    expect(pressed.body).toMatch(/background-image:\s*none/);
  });
  it("the running rule sets the red gradient itself and comes after the picked rule", () => {
    expect(running).not.toBeNull();
    expect(running.body).toMatch(/background:\s*var\(--accent-gradient\)/);
    expect(running.at).toBeGreaterThan(pressed.at);
  });
  it("neither rule uses color-mix (the UI-patterns P10 check reads it as a colour literal)", () => {
    expect(pressed.body).not.toMatch(/color-mix/);
    expect(running.body).not.toMatch(/color-mix/);
  });
});
