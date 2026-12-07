import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Criterion 28 (top menu standard section 5, owner 2026-12-06): the shared ShellBar draws the bar; a lab never restyles it. The
// pattern is the checker's CSS_28 (AI-DEMO-Standalone scripts/check-agent-standard.mjs): .shell-bar, .shell-brand, .top-menu, .tbtn,
// .shell__menu with any BEM suffix, or exactly .pop or .sheet. The vendored sheets (standalone-ui.css, top-menu.css) are not lab CSS.
const CSS_28 = /\.(?:shell-bar|shell-brand|top-menu|tbtn|shell__menu)(?:(?:__|--|-)[\w-]*)?(?![\w-])|\.(?:pop|sheet)(?![\w-])/;
describe("no lab CSS on the bar", () => {
  for (const file of ["app.css", "tokens.css"]) {
    it(`${file} has no selector on the bar`, () => {
      const css = readFileSync(path.join(process.cwd(), "src", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((sel) => !sel.startsWith("@"));
      expect(selectors.filter((sel) => CSS_28.test(sel))).toEqual([]);
    });
  }
});
