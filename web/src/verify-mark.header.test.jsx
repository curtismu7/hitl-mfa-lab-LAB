// The header shows this lab's own Verified / In progress mark, read from the same /api/shelf call the Shelf link makes (through the lab-proxy
// that call reaches the shelf, whose payload lists every demo with its mark). The lab's own /api/shelf has no demos, so there is no mark then.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { useState } from "react";

// These legacy cases exercise the details page. Production and consumer/Story suites use Site by default.
vi.mock("./agent-run/useStartView.js", async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, default: (labId) => {
    const [view, setView] = useState(() => original.startViewOf(labId, "details"));
    return [view, (next) => { if (original.VIEWS.includes(next)) { globalThis.sessionStorage.setItem(`agent-run.view:${labId}`, next); setView(next); } }];
  } };
});

vi.mock("./api", () => ({
  getJson: vi.fn(async (url) => {
    if (url === "/api/shelf") return (await globalThis.fetch(url)).json();
    return url.startsWith("/api/info") ? { mode: "mock", realAvailable: false, hosted: false } : { banner: "SIMULATED", intro: "i", verticals: ["retail"], scenarios: [], talkTrack: [] };
  }),
  resetWorkspace: vi.fn(), setMode: vi.fn(),
}));
vi.mock("./components/PolicyGate", () => ({ default: () => null }));
vi.mock("./components/DiagramTab", () => ({ default: () => null }));
import App from "./App";

const toGate = () => { window.location.hash = "#gate"; fireEvent(window, new Event("hashchange")); };

const mark = (status, label, extra = {}) => ({ status, label, note: "", updatedAt: "2026-11-15", source: "shipped", ...extra });
const real = globalThis.fetch;
function withShelf(payload) {
  globalThis.fetch = vi.fn(async (url) => (url === "/api/shelf" ? { ok: true, status: 200, json: async () => payload } : { ok: false, status: 404, json: async () => ({}) }));
}
afterEach(() => { cleanup(); globalThis.fetch = real; });

// Criterion 28 (top menu standard Q5, owner 2026-12-06): the Verified / In progress mark belongs to the shelf, not to a customer-facing bar.
// The vendored verify-mark files stay pinned (verify-mark.pin.test.js); the bar never renders the mark, whatever the shelf says.
describe("no verification mark in the bar", () => {
  it("the shelf's mark for this lab does not appear in the shared ShellBar; the Shelf link still does", async () => {
    withShelf({ shelfUrl: "http://shelf.example", demos: [{ id: "hitl-mfa-lab", verification: mark("verified", "Verified", { note: "Every gate run on the mock" }) }] });
    render(<App />); toGate();
    await screen.findByRole("navigation", { name: "Lab sections" });
    expect(await screen.findByTestId("shelf-link")).toBeInTheDocument();
    expect(within(screen.getByTestId("shell-bar")).queryByText("Verified")).toBeNull();
    expect(document.querySelector(".verify")).toBeNull();
  });

  it("App.jsx wires ShellBar into ConsumerViews and never a VerifyMark", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "src", "App.jsx"), "utf8");
    expect(src).toMatch(/ShellBar[\s\S]*shellBar[\s\S]*ConsumerViews/);
    expect(src).not.toMatch(/<VerifyMark\b/);
    expect(JSON.parse(fs.readFileSync(path.join(process.cwd(), "..", "docs", "shelf-entry.json"), "utf8")).demos[0].id).toBe("hitl-mfa-lab");
  });
});
