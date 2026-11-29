// Four tabs (Agent run first) are wider than a phone. On narrow screens the nav is full width, so it must wrap, or the page scrolls sideways (found in a 375px browser check).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("shell nav on a phone", () => {
  const css = readFileSync(path.join(process.cwd(), "src", "app.css"), "utf8");
  const phone = css.split("@media (max-width: 600px)").slice(1).join("\n");
  it("wraps its pills at 600px and below", () => {
    expect(/\.shell-nav\s*\{[^}]*flex-wrap:\s*wrap/.test(phone)).toBe(true);
  });
});
