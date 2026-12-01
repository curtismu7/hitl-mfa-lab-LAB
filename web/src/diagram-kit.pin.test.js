// The folder and its controls/animation packages are canonical, with their own pins.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "diagram-kit");
for (const name of ["diagram-kit.sha256", "controls/controls.sha256", "animation/animation.sha256"]) {
  it(`matches ${name}`, () => {
    const text = fs.readFileSync(path.join(dir, name), "utf8");
    const pins = text.split("\n").filter((l) => /^[0-9a-f]{64}\s/.test(l)).map((l) => l.split(/\s+/));
    for (const [h, f] of pins) expect(createHash("sha256").update(fs.readFileSync(path.join(dir, path.dirname(name), f))).digest("hex"), f).toBe(h);
  });
}
