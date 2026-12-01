import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The nav lives in the shared TopMenu slot. The shared container query hides the
// desktop nav below 600px and repeats it in the phone sheet; the app must override
// its older red-pill and forced-wrapping styles, never the vendored package.
describe("shell nav in the final-UI menu slot", () => {
  const css = readFileSync(path.join(process.cwd(), "src", "app.css"), "utf8");

  it("keeps one desktop row and does not force the nav to a second row on phones", () => {
    expect(css).toContain(".shell-bar { position: sticky;");
    expect(css).toContain("flex-wrap: nowrap;");
    expect(css).not.toMatch(/\.shell-bar h1\s*\{[^}]*font-size/);
    expect(css).not.toMatch(/\.shell-brand\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(css).not.toMatch(/\.shell-bar \.shell-nav a\[aria-current="page"\]\s*\{[^}]*background:\s*var\(--accent-gradient\)/);
    expect(css).toMatch(/@container shell \(max-width: 599px\)[\s\S]*\.top-menu__row > \.shell-bar__nav\s*\{ display: none;/);
  });

  it("gives the repeated sheet nav readable stacked links", () => {
    expect(css).toMatch(/\.shell-bar \.shell-nav \.shell-nav__list\s*\{[^}]*display:\s*flex/);
    expect(css).toMatch(/@container shell \(max-width: 599px\)[\s\S]*\.shell-bar \.sheet \.shell-nav\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/@container shell \(max-width: 599px\)[\s\S]*\.shell-bar \.sheet \.shell-nav a\s*\{[^}]*min-height:\s*44px/);
  });
});
