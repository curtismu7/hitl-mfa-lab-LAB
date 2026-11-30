// The Transfer gate's selection pattern (final UI standard, tint option A): a picked scenario is a NEUTRAL fill, a red underline and bold text.
// Red means only the primary action and deny, so no pick is ever filled red, running or not: a running pick carries a "Running" chip instead.
// The vendored sheet paints every button[aria-pressed="true"] solid red (0,1,1), so the pick rule must out-specify it and reset the fill.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (f) => readFileSync(path.join(process.cwd(), "src", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const gate = read("gate-ui.css");
const app = read("app.css");
const reel = read("components/TokenReel.css");
const rule = (css, sel) => { const at = css.indexOf(`${sel} {`); return at < 0 ? null : css.slice(at, css.indexOf("}", at)); };

describe("scenario pick: neutral fill, red underline, bold", () => {
  const pressed = rule(gate, '.picks .pick[aria-pressed="true"]');
  it("the pressed pick rule exists and out-specifies the shared pressed rule (3 class-level parts, not 2)", () => {
    expect(pressed).not.toBeNull();
    expect('.picks .pick[aria-pressed="true"]'.match(/\.|\[/g).length).toBeGreaterThanOrEqual(3);
  });
  it("it resets the shared red fill and uses a neutral fill, the text colour and bold", () => {
    expect(pressed).toMatch(/background:\s*var\(--surface-2\)/);
    expect(pressed).toMatch(/background-image:\s*none/);
    expect(pressed).toMatch(/color:\s*var\(--text\)/);
    expect(pressed).toMatch(/border-color:\s*var\(--text\)/);
    expect(pressed).toMatch(/font-weight:\s*700/);
    expect(pressed).toMatch(/box-shadow:\s*inset 0 -3px 0 var\(--gt-line\)/);
    expect(pressed).not.toMatch(/accent-gradient|var\(--accent\)|on-accent/);
  });
  it("no scenario pick is ever red-filled: the old running look is gone from every lab stylesheet", () => {
    for (const css of [gate, app, reel]) {
      expect(css).not.toMatch(/(button|\.seg button|\.pick)\.running\s*[,{]/);
    }
    expect(app).not.toMatch(/\.seg button\[aria-pressed/);
  });
  it("a busy pick stays readable: disabled is neutral, not faded", () => {
    const disabled = rule(gate, ".pick:disabled");
    expect(disabled).not.toBeNull();
    expect(disabled).toMatch(/opacity:\s*1/);
    expect(disabled).toMatch(/background:\s*var\(--surface-2\)/);
  });
});

describe("rules of the gate sheet", () => {
  it("no !important, no colour literal, no prefers-color-scheme, no italics", () => {
    expect(gate).not.toMatch(/!important/);
    expect(gate).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
    expect(gate).not.toMatch(/prefers-color-scheme/);
    expect(gate).not.toMatch(/italic/);
  });
  it("breakpoints are only 600px and 900px", () => {
    const widths = [...gate.matchAll(/@media[^{]*\((?:max|min)-width:\s*(\d+)px\)/g)].map((m) => m[1]);
    expect(widths.length).toBeGreaterThan(0);
    widths.forEach((w) => expect(["600", "900"]).toContain(w));
  });
  it("color-mix stays out of every button rule (UI-patterns P10 reads it as a colour literal)", () => {
    for (const m of gate.matchAll(/([^{}]*button[^{}]*|[^{}]*\.pick[^{}]*)\{([^}]*)\}/g)) expect(m[2]).not.toMatch(/color-mix/);
  });
  it("buttons get a 44px touch target below 600px", () => {
    expect(gate).toMatch(/@media \(max-width: 600px\)[^@]*min-height:\s*44px/);
  });
  it("text is never under 13px in the gate sheet (no --font-size-xs / -2xs / -3xs)", () => {
    expect(gate).not.toMatch(/--font-size-(xs|2xs|3xs)/);
    for (const m of gate.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(13);
  });
  it("inputs, selects, the OTP field and the Hops summaries are 44px too below 600px", () => {
    const block = gate.slice(gate.indexOf("@media (max-width: 600px)"));
    const inner = block.slice(block.indexOf("{") + 1);
    const sel = inner.slice(0, inner.indexOf("{"));
    for (const need of [".field input", ".field select", "input.otp", ".hops-grid summary", '.gate-flow input[type="number"]']) expect(sel).toContain(need);
  });
  it("inline code, tags and the drag hint on the gate are 13px or more (app.css keeps 12px for the other tabs)", () => {
    const r = rule(gate, ".gate-flow code, .modal__card code, .gate-flow .tag, .gate-flow .keys");
    expect(r).not.toBeNull();
    expect(r).toMatch(/font-size:\s*var\(--font-size-sm\)/);
  });
  it("amber reads from the page value (--gt-warn), never the dock's lighter re-mapped --status-warn, and an expired count stays amber", () => {
    expect(gate.replace(/--gt-warn: var\(--status-warn\);/, "")).not.toMatch(/(?<!-)var\(--status-warn\)/);
    expect(reel).not.toMatch(/var\(--status-warn\)/);
    expect(rule(gate, '.gate-count[data-expired="true"]')).toMatch(/var\(--gt-warn\)/);
    expect(rule(gate, ".gate-dock")).toMatch(/--status-warn:\s*var\(--gt-warn\)/);
  });
  it("the approval dock is beside the flow: a reserved column wider than 900px, a 62dvh bottom sheet at 900px and below", () => {
    expect(gate).toMatch(/\.gate-flow\[data-docked\]\s*\{\s*padding-right:\s*calc\(26rem/);
    expect(gate).toMatch(/@media \(max-width: 900px\)\s*\{\s*\.gate-flow\[data-docked\][^}]*padding-bottom:\s*62dvh[^}]*\}\s*\.fd-panel\.gate-dock\[data-placement\][^}]*max-height:\s*62dvh/);
  });
  it("below the shell bar the dock never runs off the bottom of the screen (its body scrolls)", () => {
    expect(rule(gate, ".fd-panel.gate-dock[data-placement]")).toMatch(/max-height:\s*calc\(100dvh - var\(--fd-y\)/);
  });
  it("the diagram stylesheet the gate tab shows has no 480px breakpoint (only 600px and 900px)", () => {
    const pat = readFileSync(path.join(process.cwd(), "src", "components/PatternDiagram.css"), "utf8");
    expect(pat).not.toMatch(/max-width:\s*480px/);
  });
  it("the keyboard focus line on the gate and in the dock uses the page focus colour", () => {
    expect(gate).toMatch(/\.gate-flow :focus-visible, \.gate-dock :focus-visible\s*\{\s*outline-color:\s*var\(--gt-focus\)/);
  });
});
