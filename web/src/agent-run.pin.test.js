// Vendored agent-run folder is byte-for-byte from AI-DEMO-Standalone shared/agent-run (PR #724, merged as 95c4df0e on the audit/ui-consistency branch). Re-vendor, do not edit.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

describe("vendored agent-run", () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "agent-run");
  const pins = readFileSync(`${dir}${path.sep}agent-run.sha256`, "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => [l.split("  ")[1], l.split("  ")[0]]);
  for (const [file, hash] of pins) {
    it(`matches agent-run.sha256: ${file}`, () => {
      const p = file.startsWith("branding/")
        ? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", file)
        : `${dir}${path.sep}${file}`;
      const actual = createHash("sha256").update(readFileSync(p)).digest("hex");
      expect(actual).toBe(hash);
    });
  }
});
