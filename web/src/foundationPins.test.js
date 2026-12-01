import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Canonical AI-DEMO-Standalone origin/main 55618516cc27ddd5fa74a993890eae7ff5c572d1.
// Paths are lab-owned wiring; every vendored source byte is pinned to that tree.
const targets = [
  ["th-bridge/th-bridge.css", "69a5861caa05a485e7deff8c3e418ab48938a1eb0309e93a316cb72e148b41d6"],
  ["components/JsonPane.jsx", "23b77832335718e30b6f62322f520ac6ada3d84be703316fa805b72bede4b48b"],
  ["components/JsonPane.css", "2ddd05f38fb74706727cafca3b0229dd29879beace0052e8b9a686e8862918f3"],
  ["error-boundary/ErrorBoundary.jsx", "39051f7d68d8d9c5af0685ba8041bafc8911004e75dc224eb56c8865db610088"],
  ["components/fill.js", "c6206e4d069ff51bd03b2362e43164ddcafb0fac1563440cfc6ac8984a063889"],
  ["components/StoryPanel.jsx", "f92c272cdad7b374f4aeb6af1217ddc32f8c6ecb527b3440d594c88b98c65dc0"],
];
for (const [local, expected] of targets) {
  it(`pins the canonical ${local} bytes`, () => {
    expect(createHash("sha256").update(readFileSync(new URL(local, import.meta.url))).digest("hex")).toBe(expected);
  });
}
