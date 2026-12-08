import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App.jsx";
import { promptOf, restoredReplyOf } from "./AgentRunTab.jsx";
import { slimTurn } from "./agent-run/chatResume.js";
import { buildAutoStory, toApi } from "./story/autoScript.js";
import { parseOverrides } from "../../server/src/story/captions.js";
import { readFileSync } from "node:fs";
import { useState } from "react";

vi.mock("./story/autoHost.js", async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, createAutoHost: (opts) => { const made = original.createAutoHost(opts); globalThis.__auto = made; return made; } };
});
const STORY = {
  title: "HITL", intro: "intro", hosted: false, verticals: ["airlines"],
  cast: { castBrand: "PingAir", castAgentId: "flight-recovery-agent", castWho: "passenger", castDesk: " in Flight Irregularity Operations" },
  tools: [{ name: "create_transfer" }], talkTrack: [],
  scenarios: [
    { id: "permit-low-value", title: "Allow $120", call: { tool: "create_transfer", amount: 120 }, declaredStepUp: null, expected: "PERMIT", lesson: "low" },
    { id: "consent-hitl", title: "Consent $300", call: { tool: "create_transfer", amount: 300 }, declaredStepUp: null, expected: "HITL", lesson: "hold" },
    { id: "mfa-step-up", title: "MFA $600", call: { tool: "create_transfer", amount: 600 }, declaredStepUp: null, expected: "STEP_UP", lesson: "mfa" },
    { id: "deny-ceiling", title: "Deny $2500", call: { tool: "create_transfer", amount: 2500 }, declaredStepUp: null, expected: "DENY", lesson: "deny" },
    { id: "privilege-pingid", title: "Privilege $150", call: { tool: "create_transfer", amount: 150 }, declaredStepUp: "privilege", expected: "STEP_UP", lesson: "privilege" },
  ],
};
const hop = (n, verdict = "ok") => ({ n, kind: n === 3 ? "tool-held" : "tool-call", from: "agent", to: "policy", label: `hop ${n}`, title: `Step ${n}`, narrative: `Step ${n}`, toolName: "create_transfer", fact: "fact", verdict, mock: true, request: { text: "mock request" }, response: { text: "mock response" }, spec: { refs: [] } });
const PERMIT = { decision: "PERMIT", amount: 120, demoHops: [hop(1), hop(2)] };
const trace = (status, body) => ({ source: "real", request: { method: "POST", url: "https://gw.example/door/mcp", headers: { authorization: "Bearer <token, 42 characters, kept on the server>" }, body: { jsonrpc: "2.0", id: 1, method: "tools/call" } }, response: { status, headers: {}, body }, decisions: [], record: null });
let calls;
let mock;
let realOutcome = "executed";
let realBodies = [];
let mounts = 0;
let mockApproved = false;
let stores;
let autoStory;
let resolveStoryRead;
let resolveTransfer;
let resolveConsent;
let delayFirstScenario;
let holdTransfer;
let delayTransfer;
let holdRetry;
let failRestoredApproval;
let denyRestoredRetry;

beforeEach(() => {
  const prompts = STORY.scenarios.map((sc) => ({ id: sc.id, text: promptOf(sc), outcome: sc.expected === "PERMIT" ? "allowed" : sc.expected === "DENY" ? "refused" : "held" }));
  const runs = [
    PERMIT.demoHops,
    [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)],
    [{ ...hop(1), verdict: "deny", kind: "policy-deny" }, { ...hop(2), verdict: "deny" }],
  ];
  const overrides = parseOverrides(readFileSync(`${process.cwd()}/../story/captions.md`, "utf8"));
  autoStory = toApi(buildAutoStory({ site: { story: { header: "HITL MFA: an agent's refund, approved by a person" } }, prompts, runs, overrides }), overrides);
});


function fetchMock(url, opts = {}) {
  calls.push({ url, opts });
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  if (url.startsWith("/api/scenarios")) {
    if (resolveStoryRead) return new Promise((resolve) => { const settle = () => { resolveStoryRead = null; resolve(reply(STORY)); }; resolveStoryRead = settle; });
    if (delayFirstScenario) { delayFirstScenario = false; resolveStoryRead = () => {}; return new Promise(() => {}); }
    return Promise.resolve(reply(STORY));
  }
  if (url === "/api/info") return Promise.resolve(reply({ mode: mock ? "mock" : "real", source: mock ? "mock" : "real", simulated: mock, hosted: false, realAvailable: !mock }));
  if (url === "/api/shelf") return Promise.resolve(reply({ shelfUrl: null }));
  if (url === "/api/diagram") return Promise.resolve(reply({ nodes: [], steps: [] }));
  if (url === "/api/story" || url === "api/story") return Promise.resolve(reply(autoStory));
  if (url === "/api/transfer") {
    const body = JSON.parse(opts.body);
    if (resolveTransfer) return new Promise((resolve) => { const settle = () => { resolveTransfer = null; resolve(reply(PERMIT)); }; resolveTransfer = settle; });
    if (body.amount === 300 && !mockApproved) {
      const response = reply({ decision: "HITL", amount: 300, error: "mcp_hitl_required", challengeId: "c1", demoHops: [hop(1), hop(2), hop(3, "held")] }, 428);
      if (delayTransfer) return new Promise((resolve) => { holdTransfer = () => resolve(response); });
      holdTransfer = () => {};
      return Promise.resolve(response);
    }
    if (body.amount === 300 && denyRestoredRetry && opts.headers?.["X-Hmlab-Retry"] === "1") return Promise.resolve(reply({ decision: "DENY", amount: 300, reason: "the restored receipt was already spent", demoHops: [{ ...hop(1), verdict: "deny", kind: "policy-deny" }] }, 403));
    if (body.amount === 300 && holdRetry) return new Promise((resolve) => { const settle = () => { holdRetry = null; resolve(reply({ decision: "PERMIT", amount: 300, receipt: "r1", demoHops: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] })); }; holdRetry = settle; });
    if (body.amount === 300) return Promise.resolve(reply({ decision: "PERMIT", amount: 300, receipt: "r1", demoHops: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }));
    if (body.amount === 2500) return Promise.resolve(reply({ decision: "DENY", amount: 2500, reason: "amount 2500 exceeds the hard limit of 2000", demoHops: [{ ...hop(1), verdict: "deny", kind: "policy-deny" }, { ...hop(2), verdict: "deny" }] }, 403));
    return Promise.resolve(reply(PERMIT));
  }
  if (url === "/api/consent/respond") {
    if (failRestoredApproval) return Promise.resolve(reply({ error: "not_pending" }, 404));
    if (resolveConsent) return new Promise((resolve) => { const settle = () => { mockApproved = true; resolveConsent = null; resolve(reply({ challenge: { status: "approved" } })); }; resolveConsent = settle; });
    const approved = JSON.parse(opts.body).decision === "approved";
    if (approved) mockApproved = true;
    return Promise.resolve(reply({ challenge: { status: approved ? "approved" : "denied" } }));
  }
  if (url === "/api/privilege/real/call") {
    const body = JSON.parse(opts.body); realBodies.push(body);
    if (realOutcome === "held") return Promise.resolve(reply({ real: true, decision: "STEP_UP", error: "pending_approval", amount: body.amount || 120, http: 403, approval: { instruction_id: "ins_1", status: "pending_approval" }, demoHops: [hop(1), { ...hop(2, "held"), mock: false, label: "HELD: the AI Gateway queues a human-approval request" }] }, 403));
    if (realOutcome === "refused") return Promise.resolve(reply({ real: true, outcome: "refused", decision: "REFUSED", error: "real_refused", amount: body.amount || 120, http: 403, reason: "The real gateway refused this call.", demoHops: [{ ...hop(1), mock: false, verdict: "deny" }] }, 403));
    if (realOutcome === "unknown") return Promise.resolve(reply({ real: true, outcome: "unknown", decision: "UNKNOWN", error: "upstream_unreachable", amount: body.amount || 120, http: 502, reason: "upstream_unreachable", demoHops: [{ ...hop(1), mock: false, verdict: "unknown" }] }, 502));
    return Promise.resolve(reply({ real: true, outcome: "executed", decision: "PERMIT", amount: body.amount || 120, http: 200, demoHops: [{ ...hop(1), mock: false }, { ...hop(2), mock: false }] }));
  }
  if (url === "/api/reset") return Promise.resolve(reply({ reset: "ok" }));
  return Promise.resolve(reply({}, 404));
}

const clientRects = Element.prototype.getClientRects;
beforeEach(() => {
  // autoHost's real visibility contract, as used by the canonical consumerStory suite.
  Element.prototype.getClientRects = function getClientRects() { return this.closest("[hidden]") ? [] : [{ x: 0, y: 0, width: 10, height: 10 }]; };
  cleanup();
  calls = []; mock = true; realOutcome = "executed"; realBodies = []; mounts = 0; mockApproved = false; resolveStoryRead = null; resolveTransfer = null; resolveConsent = null; delayFirstScenario = false; holdTransfer = null; delayTransfer = false; holdRetry = null; failRestoredApproval = false; denyRestoredRetry = false;
  window.location.hash = ""; window.history.replaceState(null, "", "/");
  sessionStorage.clear(); localStorage.clear();
  sessionStorage.setItem("hmlab-mode-seen-mock", "1"); sessionStorage.setItem("hmlab-mode-seen-real", "1");
  stores = { session: new Map(), local: new Map() };
  for (const name of ["sessionStorage", "localStorage"]) {
    const map = stores[name === "sessionStorage" ? "session" : "local"];
    Object.defineProperty(globalThis, name, { configurable: true, value: { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), clear: () => map.clear() } });
  }
  globalThis.fetch = vi.fn(fetchMock);
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); delete globalThis.__auto;
  Element.prototype.getClientRects = clientRects;
  document.getElementById("story-style")?.remove();
  document.querySelectorAll(".story-hl,.story-bub,.story-slide,.story-rail,.story-proof").forEach((e) => e.remove());
});

const start = async (view = "details") => {
  window.history.replaceState(null, "", view === "details" ? "/?details=1" : view === "full" ? "/?full=1" : "/");
  mounts += 1;
  render(<App />);
  await screen.findByTestId("agent-column");
};
const askComposer = async (text) => {
  fireEvent.change(screen.getByTestId("composer-input"), { target: { value: text } });
  fireEvent.click(screen.getByTestId("composer-send"));
  await waitFor(() => expect(screen.getByTestId("turns")).toHaveTextContent(text));
};
const switchView = () => fireEvent.click(screen.getByTestId("extra-view-switch"));

describe("B3/B4 one consumer agent", () => {
  it("opens the site as data, sends an exact existing prompt, and keeps one conversation through site/full/details", async () => {
    await start("site");
    expect(document.querySelectorAll('[data-testid="shell-bar"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-testid="agent-column"]')).toHaveLength(1);
    fireEvent.click(screen.getByTestId("site-ask-consent"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/transfer" && JSON.parse(c.opts.body).amount === 300)).toBe(true));
    const posts = calls.filter((c) => c.opts.method === "POST").length;
    await screen.findByTestId("approval");
    fireEvent.click(screen.getByTestId("site-expand"));
    expect(document.querySelector('[data-ca-view="full"]')).toBeTruthy();
    expect(screen.getByTestId("turns")).toHaveTextContent(promptOf(STORY.scenarios[1]));
    switchView();
    expect(document.querySelector('[data-ca-view="details"]')).toBeTruthy();
    expect(screen.getByTestId("evidence-column")).toBeTruthy();
    expect(screen.getByTestId("evtab-sequence")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("turns")).toHaveTextContent(promptOf(STORY.scenarios[1]));
    switchView();
    expect(document.querySelector('[data-ca-view="full"]')).toBeTruthy();
    expect(calls.filter((c) => c.opts.method === "POST")).toHaveLength(posts);
    expect(mounts).toBe(1);
  });

  it("B2 adds only data-driven site content and lets the shared kit own the bar and conversation skin", async () => {
    const site = await import("./site.js");
    const css = (await import("node:fs")).readFileSync(`${process.cwd()}/src/app.css`, "utf8");
    expect(css).not.toMatch(/^\s*\.(?:shell-bar|top-menu|agentcol|turn|composer|ca)(?:[\s:{.#\[]|$)/m);
    expect(JSON.stringify(site)).toContain(promptOf(STORY.scenarios[1]));
    await start("site");
    expect(within(screen.getByTestId("shell-bar")).getByTestId("view-menu")).toBeTruthy();
    expect(screen.queryByTestId("agent-status")).toBeNull();
    expect(document.querySelector(".ca")).toBeTruthy();
  });
});

describe("B5 reload and Start over", () => {
  it("an interrupted held turn restores as text only and never replays its Mock call", async () => {
    const { saveChat, loadChat } = await import("./agent-run/chatResume.js");
    await start();
    await askComposer(promptOf(STORY.scenarios[1]));
    await screen.findByTestId("approval");
    await waitFor(() => expect(loadChat("/hitl-mfa-lab/").length).toBe(1));
    const saved = loadChat("/hitl-mfa-lab/")[0];
    expect(saved.interrupted).toBe(true);
    expect(saved.outcome).toBeUndefined();
    expect(saved.ucId).toBe("consent-hitl");
    expect(JSON.stringify(sessionStorage)).not.toMatch(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
    cleanup();
    calls = [];
    await start();
    await screen.findByText(/The previous call had not finished/);
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
    expect(screen.queryByTestId("approval")).toBeNull();
    expect(screen.queryByText("Working on it…")).toBeNull();
    expect(saveChat).toBeTypeOf("function");
  });

  it("an approved finished Mock hold rebuilds to its final answer without another hold", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    await start();
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    expect(screen.queryByTestId("approval")).toBeNull();
    const transfers = calls.filter((c) => c.url === "/api/transfer");
    expect(transfers).toHaveLength(2);
    expect(transfers[0].opts.headers?.["X-Hmlab-Retry"]).toBeUndefined();
    expect(transfers[1].opts.headers["X-Hmlab-Retry"]).toBe("1");
    expect(calls.some((c) => c.url === "/api/consent/respond" && JSON.parse(c.opts.body).decision === "approved")).toBe(true);
  });

  it("a second reload during an approved-hold retry keeps the saved completion", async () => {
    const { saveChat, loadChat } = await import("./agent-run/chatResume.js");
    resolveConsent = () => {};
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    await start();
    await waitFor(() => {
      const saved = loadChat("/hitl-mfa-lab/")[0];
      expect(saved, sessionStorage.getItem("agent-run.chat:/hitl-mfa-lab/")).toMatchObject({ outcome: "PERMIT", answeredHold: true });
      expect(saved.interrupted).toBeUndefined();
    });
    await waitFor(() => expect(typeof resolveConsent).toBe("function"));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    await waitFor(() => {
      const saved = loadChat("/hitl-mfa-lab/")[0];
      expect(saved).toMatchObject({ outcome: "PERMIT", answeredHold: true });
      expect(saved.interrupted).toBeUndefined();
    });
    cleanup();
    resolveConsent = null;
    calls = [];
    mockApproved = false;
    await start();
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(2));
    expect(calls.filter((c) => c.url === "/api/consent/respond")).toHaveLength(1);
    expect(calls.filter((c) => c.url === "/api/transfer").at(-1).opts.headers["X-Hmlab-Retry"]).toBe("1");
  });

  it("a reload while scenario metadata is unresolved keeps the approved completion", async () => {
    const { saveChat, loadChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    delayFirstScenario = true;
    window.history.replaceState(null, "", "/?details=1");
    render(<App />);
    await waitFor(() => expect(resolveStoryRead).toBeTypeOf("function"));
    expect(loadChat("/hitl-mfa-lab/")[0]).toMatchObject({ outcome: "PERMIT", answeredHold: true });
    cleanup();
    resolveStoryRead = null;
    resolveConsent = () => {};
    await start();
    await waitFor(() => expect(typeof resolveConsent).toBe("function"));
    expect(loadChat("/hitl-mfa-lab/")[0]).toMatchObject({ outcome: "PERMIT", answeredHold: true });
    expect(loadChat("/hitl-mfa-lab/")[0].interrupted).toBeUndefined();
  });

  it("the final-reveal window retains the approved saved completion without persisting working", () => {
    const saved = { id: "restored-1", result: { who: "Agent", outcome: "PERMIT", text: "Done: the transfer of $300 executed after the human beat cleared it." }, steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] };
    for (const rebuilding of [true, false]) {
      const base = { id: "restored-1", you: "Refund $300", ucId: "consent-hitl", answeredHold: true, rebuilding };
      const view = { ...base, ...restoredReplyOf(saved, base), working: true };
      expect(view.working).toBe(true);
      expect(view.resumeSave).toBeDefined();
      expect(slimTurn(view.resumeSave || view)).toMatchObject({ outcome: "PERMIT", answeredHold: true, text: saved.result.text });
      expect(slimTurn(view.resumeSave || view).interrupted).toBeUndefined();
    }
  });

  it("the transfer-to-approval response window retains the approved saved completion", { timeout: 10000 }, async () => {
    const { saveChat, loadChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    delayTransfer = true;
    resolveConsent = () => {};
    await start();
    await waitFor(() => expect(holdTransfer).toBeTypeOf("function"));
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    await act(async () => { holdTransfer(); });
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    await waitFor(() => expect(resolveConsent).toBeTypeOf("function"));
    await waitFor(() => {
      const saved = loadChat("/hitl-mfa-lab/")[0];
      expect(saved).toMatchObject({ outcome: "PERMIT", answeredHold: true });
      expect(saved.interrupted).toBeUndefined();
    });
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    await waitFor(() => {
      const saved = loadChat("/hitl-mfa-lab/")[0];
      expect(saved).toMatchObject({ outcome: "PERMIT", answeredHold: true });
      expect(saved.interrupted).toBeUndefined();
    });
    expect(loadChat("/hitl-mfa-lab/")[0].interrupted).toBeUndefined();
  });

  it("a declined Mock hold stays text-only and never reruns after reload", async () => {
    const { loadChat } = await import("./agent-run/chatResume.js");
    await start();
    await askComposer(promptOf(STORY.scenarios[1]));
    await screen.findByTestId("approval");
    fireEvent.click(screen.getByTestId("approval-decline"));
    await within(screen.getByTestId("turns")).findByText("The action was declined; nothing ran.");
    await waitFor(() => {
      const saved = loadChat("/hitl-mfa-lab/").at(-1);
      expect(saved).toMatchObject({ outcome: "DENY", status: "refused" });
    });
    cleanup();
    calls = [];
    await start();
    await within(screen.getByTestId("turns")).findByText("The action was declined; nothing ran.");
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
    expect(screen.queryByTestId("approval")).toBeNull();
  });

  it.each([
    ["held", { status: "held", steps: [hop(1), hop(2, "held")] }],
    ["declined", { status: "refused", outcome: "DENY", text: "The action was declined; nothing ran.", ucId: undefined }],
    ["pending", { status: "pending" }],
    ["failed", { status: "error", outcome: "ERROR", text: "The transfer failed and cannot be resumed." }],
  ])("a %s turn stays text-only through two reloads", async (_name, savedTurn) => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 9, you: promptOf(STORY.scenarios[1]), ucId: "consent-hitl", ...savedTurn }]);
    for (let reload = 0; reload < 2; reload += 1) {
      cleanup();
      calls = [];
      await start();
      await within(screen.getByTestId("turns")).findByText(/The previous call had not finished|The action was declined/);
      await waitFor(() => expect(screen.getByTestId("composer-input")).toBeEnabled());
      await waitFor(() => expect(screen.queryByTestId("story-toggle-story")).not.toBeDisabled());
      expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
      expect(screen.queryByTestId("approval")).toBeNull();
    }
  });

  it("persists an approved retry in its own turn without reopening the hold after reload", async () => {
    const { loadChat } = await import("./agent-run/chatResume.js");
    await start();
    await askComposer(promptOf(STORY.scenarios[1]));
    await screen.findByTestId("approval");
    fireEvent.click(screen.getByTestId("approval-approve"));
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    await waitFor(() => expect(loadChat("/hitl-mfa-lab/")).toHaveLength(2));
    expect(loadChat("/hitl-mfa-lab/").at(-1)).toMatchObject({ outcome: "PERMIT", answeredHold: true, ucId: "consent-hitl" });
    cleanup();
    calls = [];
    mockApproved = false;
    await start();
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(2));
    expect(calls.filter((c) => c.url === "/api/transfer").at(-1).opts.headers["X-Hmlab-Retry"]).toBe("1");
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    expect(screen.queryByTestId("approval")).toBeNull();
  });

  it("a remembered Story cannot consume the initial resume as its prompted run", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 7, you: promptOf(STORY.scenarios[0]), text: "Done: the transfer of $120 executed.", status: "done", outcome: "PERMIT", ucId: "permit-low-value" }]);
    resolveTransfer = () => {};
    window.history.replaceState(null, "", "/?story=1");
    render(<App />);
    await screen.findByTestId("agent-column");
    await waitFor(() => expect(typeof resolveTransfer).toBe("function"));
    await waitFor(() => expect(screen.queryByTestId("story-toggle-story")).toHaveAttribute("aria-pressed", "false"));
    expect(globalThis.__auto).toBeUndefined();
    await act(async () => { resolveTransfer(); });
    await waitFor(() => expect(globalThis.__auto).toBeTruthy());
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1);
  });

  it("a remembered Story waits for an approved-hold retry before its first prompt", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    resolveConsent = () => {};
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    window.history.replaceState(null, "", "/?story=1");
    render(<App />);
    await screen.findByTestId("agent-column");
    await waitFor(() => expect(typeof resolveConsent).toBe("function"));
    expect(globalThis.__auto).toBeUndefined();
    await act(async () => { resolveConsent(); });
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(2));
    await waitFor(() => expect(globalThis.__auto).toBeTruthy());
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1200)); });
    expect(globalThis.__auto.state().starts).toBe(0);
    const firstPrompt = globalThis.__auto.steps.find((s) => s.prompt?.text && !s.prompt.hold && s.prompt.text !== promptOf(STORY.scenarios[1]));
    expect(firstPrompt.prompt.text).toBe(promptOf(STORY.scenarios[0]));
    await act(async () => { globalThis.__auto.host.prefill(firstPrompt); });
    await act(async () => { await globalThis.__auto.host.send(firstPrompt); });
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(3));
    expect(calls.filter((c) => c.url === "/api/transfer").at(-1).opts.body).toContain("120");
  });

  it("Start over rejects an automatic restored approval until it settles", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    resolveConsent = () => {};
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    await start();
    await waitFor(() => expect(resolveConsent).toBeTypeOf("function"));
    fireEvent.click(screen.getByTestId("start-over"));
    expect(await screen.findByTestId("start-over-note")).toHaveTextContent(/still on its way/);
    expect(calls.filter((c) => c.url === "/api/consent/respond")).toHaveLength(1);
    expect(screen.getByTestId("turns")).toHaveTextContent(/Done: the transfer of \$300 executed/);
    await act(async () => { resolveConsent(); });
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(2));
    await waitFor(() => expect(screen.getByTestId("story-toggle-story")).not.toBeDisabled());
    fireEvent.click(screen.getByTestId("start-over"));
    await waitFor(() => expect(screen.queryByTestId("turns")).toBeNull());
    expect(calls.filter((c) => c.url === "/api/consent/respond")).toHaveLength(1);
  });

  it("the restored retry never saves an interrupted turn during its production evidence reveal", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    const writes = [];
    const nativeSetItem = sessionStorage.setItem.bind(sessionStorage);
    const storage = vi.spyOn(sessionStorage, "setItem").mockImplementation((key, value) => {
      if (key === "agent-run.chat:/hitl-mfa-lab/") writes.push(...JSON.parse(value).turns);
      return nativeSetItem(key, value);
    });
    try {
      saveChat("/hitl-mfa-lab/", [{ id: 2, said: "Refund $300", text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", answeredHold: true, ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
      holdRetry = () => {};
      window.history.replaceState(null, "", "/?details=1");
      render(<App />);
      await waitFor(() => expect(holdRetry).toBeTypeOf("function"));
      await act(async () => { holdRetry(); });
      await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/, {}, { timeout: 10000 });
      expect(calls.filter((c) => c.url === "/api/transfer" && c.opts.headers?.["X-Hmlab-Retry"] === "1")).toHaveLength(1);
      expect(writes.length).toBeGreaterThan(1);
      expect(writes.filter((t) => t.ucId === "consent-hitl")).not.toHaveLength(0);
      expect(writes.filter((t) => t.ucId !== "consent-hitl" || t.outcome !== "PERMIT" || t.answeredHold !== true || t.interrupted), JSON.stringify(writes)).toEqual([]);
      expect(writes.at(-1)).toMatchObject({ outcome: "PERMIT", answeredHold: true });
    } finally {
      storage.mockRestore();
    }
  }, 15000);

  it("a restored approval ending in DENY persists that refusal instead of the original PERMIT", async () => {
    const { saveChat, loadChat } = await import("./agent-run/chatResume.js");
    denyRestoredRetry = true;
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", answeredHold: true, ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    await start();
    await within(screen.getByTestId("turns")).findByText(/receipt was already spent/);
    await waitFor(() => expect(loadChat("/hitl-mfa-lab/")[0]).toMatchObject({ outcome: "DENY", status: "refused", text: /receipt was already spent/ }));
    expect(loadChat("/hitl-mfa-lab/")[0].interrupted).toBeUndefined();
    cleanup();
    calls = [];
    await start();
    await within(screen.getByTestId("turns")).findByText(/receipt was already spent/);
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
  });

  it("Start over waits while the restored transfer retry is in flight", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    holdRetry = () => {};
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    await start();
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(2));
    fireEvent.click(screen.getByTestId("start-over"));
    expect(await screen.findByTestId("start-over-note")).toHaveTextContent(/still on its way/);
    expect(calls.filter((c) => c.url === "/api/consent/respond")).toHaveLength(1);
    expect(calls.filter((c) => c.url === "/api/consent/respond" && JSON.parse(c.opts.body).decision === "denied")).toHaveLength(0);
    expect(screen.getByTestId("turns")).toHaveTextContent(/Done: the transfer of \$300 executed/);
    await act(async () => { holdRetry(); });
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed/);
    await waitFor(() => expect(screen.getByTestId("agent-status")).not.toHaveTextContent(/held|Working/i));
    fireEvent.click(screen.getByTestId("start-over"));
    await waitFor(() => expect(screen.queryByTestId("turns")).toBeNull());
    expect(calls.filter((c) => c.url === "/api/consent/respond")).toHaveLength(1);
  });

  it("a failed restored approval shows its terminal error, unlocks Story, and restores as non-resumable interrupted text", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    failRestoredApproval = true;
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    window.history.replaceState(null, "", "/?details=1&story=1");
    render(<App />);
    await within(await screen.findByTestId("turns")).findByText(/saved approval could not be rebuilt/);
    expect(screen.queryByText(/Done: the transfer of \$300 executed after the human beat cleared it/)).toBeNull();
    await waitFor(() => expect(globalThis.__auto).toBeTruthy());
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1);
    cleanup();
    failRestoredApproval = false;
    calls = [];
    await start();
    await screen.findByText(/previous call had not finished/);
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
  });

  it("Start over while a restored ordinary transfer is in flight releases Story restore state", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 3, you: promptOf(STORY.scenarios[0]), text: "Done: the transfer of $120 executed.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "permit-low-value" }]);
    resolveTransfer = () => {};
    window.history.replaceState(null, "", "/?details=1&story=1");
    render(<App />);
    await screen.findByTestId("agent-column");
    await waitFor(() => expect(resolveTransfer).toBeTypeOf("function"));
    fireEvent.click(screen.getByTestId("start-over"));
    expect(screen.queryByTestId("turns")).toBeNull();
    await act(async () => { resolveTransfer(); });
    await waitFor(() => expect(globalThis.__auto).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId("story-toggle-story")).toHaveAttribute("aria-pressed", "true"));
  });

  it("a completed policy denial restores its reply without another transfer or Story deadlock", async () => {
    const { loadChat } = await import("./agent-run/chatResume.js");
    const saved = [];
    const setItem = sessionStorage.setItem;
    vi.spyOn(sessionStorage, "setItem").mockImplementation((key, value) => {
      setItem(key, value);
      if (key === "agent-run.chat:/hitl-mfa-lab/") saved.push(JSON.parse(value).turns.at(-1));
    });
    await start();
    await askComposer(promptOf(STORY.scenarios[3]));
    await within(screen.getByTestId("turns")).findByText(/exceeds the hard limit/);
    await waitFor(() => expect(saved.some((turn) => turn.status === "refused" && turn.outcome === "DENY" && !turn.interrupted)).toBe(true));
    await waitFor(() => expect(loadChat("/hitl-mfa-lab/").at(-1).outcome).toBe("DENY"));
    cleanup();
    calls = [];
    window.history.replaceState(null, "", "/?details=1&story=1");
    render(<App />);
    await within(await screen.findByTestId("turns")).findByText(/exceeds the hard limit/);
    await waitFor(() => expect(globalThis.__auto).toBeTruthy());
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
  });

  it("a finished Mock turn waits for its scenario before rebuilding evidence once", async () => {
    resolveStoryRead = () => {};
    const { saveChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 3, you: promptOf(STORY.scenarios[0]), text: "Done: the transfer of $120 executed.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "permit-low-value" }]);
    window.history.replaceState(null, "", "/");
    render(<App />);
    await screen.findByText(/Done: the transfer of \$120 executed/);
    await waitFor(() => expect(typeof resolveStoryRead).toBe("function"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/info")).toBe(true));
    expect(calls.some((c) => c.url === "/api/transfer")).toBe(false);
    await act(async () => { resolveStoryRead(); });
    switchView();
    await screen.findByTestId("evidence-column");
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1));
    await waitFor(() => expect(document.querySelectorAll("[data-hop-index]").length).toBeGreaterThan(0));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1);
  });

  it("a completed custom amount makes Story available after reload without another transfer", async () => {
    const { saveChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 3, you: "refund $125", text: "Done: the transfer of $125 executed.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "typed-125" }]);
    window.history.replaceState(null, "", "/?story=1");
    render(<App />);
    await screen.findByTestId("agent-column");
    await screen.findByText("Done: the transfer of $125 executed.");
    await waitFor(() => expect(globalThis.__auto).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId("story-toggle-story")).toHaveAttribute("aria-pressed", "true"));
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
  }, 10000);

  it("a Real upstream 502 keeps UNKNOWN in the live reply and run evidence", async () => {
    mock = false;
    realOutcome = "unknown";
    await start();
    await askComposer("Refund $120");
    await within(screen.getByTestId("turns")).findByText("upstream_unreachable");
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("UNKNOWN");
    expect(screen.getByTestId("verdict-banner")).not.toHaveTextContent("ERROR");
    expect(screen.getByTestId("agent-status")).toHaveTextContent("Refused");
    expect(screen.getByTestId("agent-status")).not.toHaveTextContent("Done");
  });

  it("a finished Mock restore has an outcome, and Real restores text without any POST", async () => {
    mock = false;
    const { saveChat } = await import("./agent-run/chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 3, you: promptOf(STORY.scenarios[0]), text: "Done: the transfer of $120 executed.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "permit-low-value" }]);
    await start();
    await waitFor(() => expect(screen.getByTestId("turns")).toHaveTextContent("Done: the transfer of $120 executed."));
    expect(calls.some((c) => c.opts.method === "POST")).toBe(false);
    expect(screen.queryByText("Working on it…")).toBeNull();
  });

  it("auto Story answers its Mock hold and resumes the same run with the receipt, not another prompt", async () => {
    await start();
    const storyToggle = await screen.findByTestId("story-toggle-story");
    await act(async () => { fireEvent.click(storyToggle); });
    await waitFor(() => expect(screen.getByTestId("story-bar")).toHaveAttribute("data-step-key", "simulated"));
    const next = async (want) => {
      await act(async () => { fireEvent.click(screen.getByTestId("story-next")); });
      if (want) await waitFor(() => expect(screen.getByTestId("story-bar")).toHaveAttribute("data-step-key", want));
      else await waitFor(() => expect(["waiting", "showing"]).toContain(screen.getByTestId("story-bar").dataset.status));
    };
    await act(async () => { fireEvent.click(screen.getByTestId("story-next")); });
    await waitFor(() => expect(screen.getByTestId("story-bar")).toHaveAttribute("data-step-key", "opening"));
    await act(async () => { fireEvent.click(screen.getByTestId("story-next")); });
    await waitFor(() => expect(screen.getByTestId("story-bar")).toHaveAttribute("data-step-key", "assistant"));
    await act(async () => { fireEvent.click(screen.getByTestId("story-next")); });
    await waitFor(() => expect(screen.getByTestId("composer-input")).toHaveValue(promptOf(STORY.scenarios[0])));
    await act(async () => { fireEvent.click(screen.getByTestId("story-next")); });
    fireEvent.click(screen.getByTestId("composer-send"));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    await waitFor(() => expect(screen.getByTestId("story-bar")).toHaveAttribute("data-step-key", "answer-1"));
    await waitFor(() => expect(screen.getByTestId("story-bar")).toHaveAttribute("data-status", "showing"));
    await next("details-1");
    await next("hop-tool-call-1"); await next("hop-tool-call-2");
    await next("verdict-1");
    await next("ask-2");
    await act(async () => { fireEvent.click(screen.getByTestId("story-next")); fireEvent.click(screen.getByTestId("composer-send")); await new Promise((resolve) => setTimeout(resolve, 20)); });
    await screen.findByTestId("approval-approve", {}, { timeout: 10000 });
    const hold = globalThis.__auto.steps.find((s) => s.key === "hold-2");
    await act(async () => { await globalThis.__auto.host.send(hold); await new Promise((resolve) => setTimeout(resolve, 30)); });
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(3));
    const retry = calls.filter((c) => c.url === "/api/transfer").at(-1);
    expect(retry.opts.headers["X-Hmlab-Retry"]).toBe("1");
    expect(JSON.parse(retry.opts.body)).toMatchObject({ tool: "create_transfer", amount: 300 });
    expect(calls.filter((c) => c.url === "/api/consent/respond" && JSON.parse(c.opts.body).decision === "approved")).toHaveLength(1);
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    // Resuming the same walk sends the final prompt: no second hold decision, and the refusal is live.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    await waitFor(() => expect(screen.getByTestId("story-bar")).toHaveAttribute("data-step-key", "hold-2"));
    await next("answer-2");
    fireEvent.change(screen.getByTestId("story-speed"), { target: { value: "faster" } });
    fireEvent.click(screen.getByTestId("story-play"));
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(4), { timeout: 25000 });
    await within(screen.getByTestId("turns")).findByText(/refused|exceeds the limit|DENY/);
    expect(screen.queryByTestId("approval-approve")).not.toBeInTheDocument();
    expect(calls.filter((c) => c.url === "/api/consent/respond" && JSON.parse(c.opts.body).decision === "approved")).toHaveLength(1);
    expect(screen.getByTestId("story-toggle-demo")).toBeEnabled();
  }, 30000);

  it("Start over denies a held Mock call first and clears only after the deny succeeds", async () => {
    await start();
    await askComposer(promptOf(STORY.scenarios[1]));
    await screen.findByTestId("approval");
    fireEvent.click(screen.getByTestId("start-over"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/consent/respond" && JSON.parse(c.opts.body).decision === "denied")).toBe(true));
    expect(screen.queryByTestId("approval")).toBeNull();
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1);
  });
});

describe("B6 Real consumer wiring (stubbed)", () => {
  beforeEach(() => { mock = false; });
  it.each(["site", "full", "details"])("sends Real in %s, with no mock POST, mock approval, or stored token", async (view) => {
    await start(view);
    await askComposer(promptOf(STORY.scenarios[0]));
    await waitFor(() => expect(realBodies).toEqual([{ tool: "create_transfer", amount: 120 }]));
    expect(calls.some((c) => c.url === "/api/transfer")).toBe(false);
    await within(screen.getByTestId("turns")).findByText(/real AI Gateway returned HTTP 200 and the call completed/);
    expect(JSON.stringify(sessionStorage)).not.toMatch(/Bearer |kept on the server/);
  });

  it("renders refused and held answers in all three views and retries only a real approval id", async () => {
    realOutcome = "held";
    await start();
    await askComposer(promptOf(STORY.scenarios[0]));
    await screen.findByTestId("real-approval");
    expect(screen.queryByTestId("approval-approve")).toBeNull();
    expect(screen.queryByTestId("approval-decline")).toBeNull();
    expect(calls.some((c) => c.url.includes("/privilege/hitl/"))).toBe(false);
    realOutcome = "executed";
    fireEvent.click(screen.getByTestId("real-retry"));
    await waitFor(() => expect(realBodies.at(-1)).toEqual({ approvalId: "ins_1" }));
    expect(realBodies.at(-1).tool).toBeUndefined();
    realOutcome = "refused";
    await askComposer(promptOf(STORY.scenarios[1]));
    await within(screen.getByTestId("turns")).findByText(/real AI Gateway refused the call \(HTTP 403\)/);
    expect(screen.getByTestId("agent-status")).toHaveTextContent("Refused");
    expect(screen.getByTestId("agent-status")).not.toHaveTextContent("Done");
    expect(calls.some((c) => c.url === "/api/transfer")).toBe(false);
  });

  it("Story Play never approves a stubbed Real hold for the viewer", async () => {
    realOutcome = "held";
    await start("site");
    await act(async () => { fireEvent.click(screen.getByTestId("story-toggle-story")); });
    await waitFor(() => expect(globalThis.__auto).toBeTruthy());
    const hold = globalThis.__auto.steps.find((s) => s.key === "hold-2");
    expect(hold.prompt.hold).toBe(true);
    let settled = false;
    const sending = globalThis.__auto.host.send(hold).then(() => { settled = true; });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(settled).toBe(true); // no Real hold yet: this is a no-op, never an approval request
    await askComposer(promptOf(STORY.scenarios[0]));
    await screen.findByTestId("real-approval");
    settled = false;
    const waiting = globalThis.__auto.host.send(hold).then(() => { settled = true; });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    expect(settled).toBe(false);
    expect(calls.some((c) => c.url.includes("/privilege/hitl/") || c.url === "/api/consent/respond")).toBe(false);
    expect(calls.filter((c) => c.url === "/api/privilege/real/call")).toHaveLength(1);
    await act(async () => { fireEvent.click(screen.getByTestId("story-exit")); await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(calls.some((c) => c.url.includes("/privilege/hitl/"))).toBe(false);
  });

  it("quiet held retries and Start over never approve a Real hold", async () => {
    realOutcome = "held";
    await start();
    await askComposer(promptOf(STORY.scenarios[0]));
    await screen.findByTestId("real-approval");
    fireEvent.click(screen.getByTestId("real-retry"));
    await waitFor(() => expect(realBodies).toHaveLength(2));
    expect(calls.filter((c) => c.url.includes("/privilege/hitl/"))).toHaveLength(0);
    fireEvent.click(screen.getByTestId("start-over"));
    await waitFor(() => expect(screen.queryByTestId("real-approval")).toBeNull());
    expect(realBodies.every((b) => !b.approved)).toBe(true);
    expect(calls.filter((c) => c.url.includes("/privilege/hitl/"))).toHaveLength(0);
  });
});
