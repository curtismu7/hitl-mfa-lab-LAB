import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App.jsx";
import { promptOf, restoredReplyOf } from "./AgentRunTab.jsx";
import { slimTurn } from "./chatResume.js";
import { parseCaptions } from "../../server/src/story/captions.js";
import { readFileSync } from "node:fs";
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
let mockApproved = false;
let stores;
let autoStory;
let resolveStoryRead;
let resolveTransfer;
let resolveConsent;
let delayFirstScenario;
let holdTransfer;
let delayTransfer;
let gateRealReplies;
let holdRetry;
let failRestoredApproval;
let denyRestoredRetry;

beforeEach(() => { autoStory = parseCaptions(readFileSync(`${process.cwd()}/../video/captions.md`, "utf8")); });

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
  if (url === "/api/privilege/real") return Promise.resolve(reply({ ok: true, host: "gateway.example.invalid", tool: "create_transfer" }));
  if (url === "/api/privilege/real/call") {
    const body = JSON.parse(opts.body); realBodies.push(body);
    if (gateRealReplies) {
      const isHeld = gateRealReplies === "held";
      return Promise.resolve(reply({
        outcome: isHeld ? "held" : "executed", basis: "observed", http: isHeld ? 403 : 200,
        tool: body.tool, held: isHeld ? { instruction_id: "ins_1", expires_at: "2026-12-08T13:00:00Z" } : undefined,
        trace: trace(isHeld ? 403 : 200, { decision: isHeld ? "STEP_UP" : "PERMIT" }),
        runObservability: { began: true, recorded: true },
      }));
    }
    if (realOutcome === "held") return Promise.resolve(reply({ real: true, decision: "STEP_UP", error: "pending_approval", amount: body.amount || 120, http: 403, approval: { instruction_id: "ins_1", status: "pending_approval" }, trace: trace(403, { decision: "STEP_UP" }), demoHops: [{ ...hop(1), mock: false }, { ...hop(2, "held"), mock: false, label: "HELD: the AI Gateway queues a human-approval request" }] }, 403));
    if (realOutcome === "refused") return Promise.resolve(reply({ real: true, outcome: "refused", decision: "REFUSED", error: "real_refused", amount: body.amount || 120, http: 403, reason: "The real gateway refused this call.", demoHops: [{ ...hop(1), mock: false, verdict: "deny" }] }, 403));
    if (realOutcome === "unknown") return Promise.resolve(reply({ real: true, outcome: "unknown", decision: "UNKNOWN", error: "upstream_unreachable", amount: body.amount || 120, http: 502, reason: "upstream_unreachable", demoHops: [{ ...hop(1), mock: false, verdict: "unknown" }] }, 502));
    return Promise.resolve(reply({ real: true, outcome: "executed", decision: "PERMIT", amount: body.amount || 120, http: 200, demoHops: [{ ...hop(1), mock: false }, { ...hop(2), mock: false }] }));
  }
  if (url === "/api/reset") return Promise.resolve(reply({ reset: "ok" }));
  return Promise.resolve(reply({}, 404));
}

const clientRects = Element.prototype.getClientRects;
beforeEach(() => {
  Element.prototype.getClientRects = function getClientRects() { return this.closest("[hidden]") ? [] : [{ x: 0, y: 0, width: 10, height: 10 }]; };
  cleanup();
  calls = []; mock = true; realOutcome = "executed"; realBodies = []; gateRealReplies = null; mockApproved = false; resolveStoryRead = null; resolveTransfer = null; resolveConsent = null; delayFirstScenario = false; holdTransfer = null; delayTransfer = false; holdRetry = null; failRestoredApproval = false; denyRestoredRetry = false;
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

const start = async () => {
  window.history.replaceState(null, "", "/");
  render(<App />);
  await screen.findByTestId("agent-column");
};
const askComposer = async (text) => {
  fireEvent.change(screen.getByTestId("composer-input"), { target: { value: text } });
  fireEvent.click(screen.getByTestId("composer-send"));
  await waitFor(() => expect(screen.getByTestId("turns")).toHaveTextContent(text));
};
const readBlob = (blob) => (blob.text ? blob.text() : new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.readAsText(blob);
}));

describe("Details reload and Start over", () => {
  it("opens the existing Details page with one agent column and evidence; no consumer view", async () => {
    await start();
    expect(document.querySelectorAll('[data-testid="shell-bar"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-testid="agent-column"]')).toHaveLength(1);
    expect(screen.getByTestId("evidence-column")).toBeTruthy();
    expect(screen.queryByTestId("site-panel")).toBeNull();
    expect(screen.queryByTestId("extra-view-switch")).toBeNull();
  });

  it("an interrupted held turn restores as text only and never replays its Mock call", async () => {
    const { saveChat, loadChat } = await import("./chatResume.js");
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
    const { saveChat } = await import("./chatResume.js");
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
    const { saveChat, loadChat } = await import("./chatResume.js");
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
    await start();
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(2));
    expect(calls.filter((c) => c.url === "/api/consent/respond")).toHaveLength(1);
    expect(calls.filter((c) => c.url === "/api/transfer").at(-1).opts.headers["X-Hmlab-Retry"]).toBe("1");
  });

  it("a reload while scenario metadata is unresolved keeps the approved completion", async () => {
    const { saveChat, loadChat } = await import("./chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    delayFirstScenario = true;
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
    const { saveChat, loadChat } = await import("./chatResume.js");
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
  });

  it("a declined Mock hold stays text-only and never reruns after reload", async () => {
    const { loadChat } = await import("./chatResume.js");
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
    const { saveChat } = await import("./chatResume.js");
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
    const { loadChat } = await import("./chatResume.js");
    await start();
    await askComposer(promptOf(STORY.scenarios[1]));
    await screen.findByTestId("approval");
    fireEvent.click(screen.getByTestId("approval-approve"));
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    await waitFor(() => expect(loadChat("/hitl-mfa-lab/")).toHaveLength(2));
    expect(loadChat("/hitl-mfa-lab/").at(-1)).toMatchObject({ outcome: "PERMIT", answeredHold: true, ucId: "consent-hitl" });
    cleanup();
    calls = [];
    mockApproved = false; // the server workspace is fresh after a browser restart; rebuild the already answered hold
    await start();
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(2));
    expect(calls.filter((c) => c.url === "/api/transfer").at(-1).opts.headers["X-Hmlab-Retry"]).toBe("1");
    await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/);
    expect(screen.queryByTestId("approval")).toBeNull();
  });

  it("Start over rejects an automatic restored approval until it settles, then clears its saved chat", async () => {
    const { saveChat, loadChat } = await import("./chatResume.js");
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
    expect(loadChat("/hitl-mfa-lab/")).toEqual([]);
    expect(calls.filter((c) => c.url === "/api/consent/respond")).toHaveLength(1);
  });

  it("the restored retry never saves an interrupted turn during its production evidence reveal", async () => {
    const { saveChat } = await import("./chatResume.js");
    const writes = [];
    const nativeSetItem = sessionStorage.setItem.bind(sessionStorage);
    const storage = vi.spyOn(sessionStorage, "setItem").mockImplementation((key, value) => {
      if (key === "agent-run.chat:/hitl-mfa-lab/") writes.push(...JSON.parse(value).turns);
      return nativeSetItem(key, value);
    });
    try {
      saveChat("/hitl-mfa-lab/", [{ id: 2, said: "Refund $300", text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", answeredHold: true, ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
      holdRetry = () => {};
      render(<App />);
      await waitFor(() => expect(holdRetry).toBeTypeOf("function"));
      await act(async () => { holdRetry(); });
      await within(screen.getByTestId("turns")).findByText(/Done: the transfer of \$300 executed after the human beat cleared it/, {}, { timeout: 10000 });
      expect(calls.filter((c) => c.url === "/api/transfer" && c.opts.headers?.["X-Hmlab-Retry"] === "1")).toHaveLength(1);
      expect(writes.length).toBeGreaterThan(1);
      expect(writes.filter((t) => t.ucId !== "consent-hitl" || t.outcome !== "PERMIT" || t.answeredHold !== true || t.interrupted), JSON.stringify(writes)).toEqual([]);
      expect(writes.at(-1)).toMatchObject({ outcome: "PERMIT", answeredHold: true });
    } finally {
      storage.mockRestore();
    }
  }, 15000);

  it("a restored approval ending in DENY persists that refusal instead of the original PERMIT", async () => {
    const { saveChat, loadChat } = await import("./chatResume.js");
    denyRestoredRetry = true;
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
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

  it("a failed restored approval shows its terminal error and restores as non-resumable interrupted text", async () => {
    const { saveChat } = await import("./chatResume.js");
    failRestoredApproval = true;
    saveChat("/hitl-mfa-lab/", [{ id: 2, you: promptOf(STORY.scenarios[1]), text: "Done: the transfer of $300 executed after the human beat cleared it.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "consent-hitl", steps: [hop(1), hop(2, "held"), { ...hop(4), kind: "hitl-receipt" }, hop(5)] }]);
    await start();
    await within(await screen.findByTestId("turns")).findByText(/saved approval could not be rebuilt/);
    expect(screen.queryByText(/Done: the transfer of \$300 executed after the human beat cleared it/)).toBeNull();
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1);
    cleanup();
    failRestoredApproval = false;
    calls = [];
    await start();
    await screen.findByText(/previous call had not finished/);
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
  });

  it("a completed policy denial restores its reply without another transfer", async () => {
    const { loadChat } = await import("./chatResume.js");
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
    await start();
    await within(screen.getByTestId("turns")).findByText(/exceeds the hard limit/);
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(0);
    expect(sessionStorage.getItem("agent-run.chat:/hitl-mfa-lab/")).toContain('"outcome":"DENY"');
    expect(screen.queryByTestId("verdict-banner")).toBeNull(); // a terminal refusal never replays to rebuild its Evidence
    await waitFor(() => expect(screen.getByTestId("composer-input")).toBeEnabled());
    await screen.findByTestId("start-over");
  });

  it("a finished Mock turn waits for its scenario before rebuilding evidence once", async () => {
    resolveStoryRead = () => {};
    const { saveChat } = await import("./chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 3, you: promptOf(STORY.scenarios[0]), text: "Done: the transfer of $120 executed.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "permit-low-value" }]);
    render(<App />);
    await screen.findByText(/Done: the transfer of \$120 executed/);
    await waitFor(() => expect(typeof resolveStoryRead).toBe("function"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/info")).toBe(true));
    expect(calls.some((c) => c.url === "/api/transfer")).toBe(false);
    await act(async () => { resolveStoryRead(); });
    await screen.findByTestId("evidence-column");
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1));
    await waitFor(() => expect(document.querySelectorAll("[data-hop-index]").length).toBeGreaterThan(0));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1);
  });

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
    const { saveChat } = await import("./chatResume.js");
    saveChat("/hitl-mfa-lab/", [{ id: 3, you: promptOf(STORY.scenarios[0]), text: "Done: the transfer of $120 executed.", who: "Agent", status: "done", outcome: "PERMIT", ucId: "permit-low-value" }]);
    await start();
    await waitFor(() => expect(screen.getByTestId("turns")).toHaveTextContent("Done: the transfer of $120 executed."));
    expect(calls.some((c) => c.opts.method === "POST")).toBe(false);
    expect(screen.queryByText("Working on it…")).toBeNull();
  });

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

describe("Real gateway routing and evidence (fully stubbed)", () => {
  beforeEach(() => { mock = false; });
  it("sends Real in Details, with no mock POST, mock approval, or stored token", async () => {
    await start();
    await askComposer(promptOf(STORY.scenarios[0]));
    await waitFor(() => expect(realBodies).toEqual([{ tool: "create_transfer", amount: 120 }]));
    expect(calls.some((c) => c.url === "/api/transfer")).toBe(false);
    await within(screen.getByTestId("turns")).findByText(/real AI Gateway returned HTTP 200 and the call completed/);
    expect(JSON.stringify(sessionStorage)).not.toMatch(/Bearer |kept on the server/);
  });

  it.each([
    { outcome: "refused", status: 403, decision: "REFUSED", verdict: "deny", amount: 300 },
    { outcome: "unknown", status: 502, decision: "UNKNOWN", verdict: "unknown", amount: 120 },
    { outcome: "held", status: 403, decision: "STEP_UP", verdict: "held", amount: 600 },
  ])("the $outcome gateway answer reaches Evidence, Decisions and Run file as Real ($decision)", async ({ outcome, status, decision, verdict, amount }) => {
    realOutcome = outcome;
    await start();
    await askComposer(`refund $${amount}`);
    await within(screen.getByTestId("turns")).findByText(
      outcome === "held" ? /the AI Gateway held it for human approval/ : outcome === "unknown" ? "upstream_unreachable" : /real AI Gateway refused the call/,
    );
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent(outcome === "held" ? "WAITING FOR APPROVAL" : decision);
    expect(realBodies).toEqual([{ tool: "create_transfer", amount }]);
    expect(calls.some((c) => c.url === "/api/transfer")).toBe(false);

    const writesBeforeInspection = calls.filter((c) => c.opts.method === "POST").length;
    fireEvent.click(screen.getByTestId("nav-runfile"));
    expect(await screen.findByTestId("run-file-source")).toHaveTextContent("REAL gateway");
    expect(screen.getByTestId("run-file-source")).not.toHaveTextContent("MOCK engine");
    expect(screen.getByTestId("run-file-source")).toHaveTextContent(`${outcome === "held" ? 2 : 1} hops`);
    fireEvent.click(screen.getByTestId("decisions-toggle"));
    expect(screen.getByTestId("run-decisions")).toHaveTextContent(`Recorded real hop · step ${outcome === "held" ? 2 : 1}`);
    expect(screen.getByTestId("run-decisions")).not.toHaveTextContent("Recorded mock hop");
    fireEvent.click(screen.getByTestId(`raw-event-step-${outcome === "held" ? 2 : 1}`));
    fireEvent.click(screen.getByTestId("raw-selected-json-raw"));
    expect(screen.getByTestId("raw-selected-json")).toHaveTextContent(`"verdict": "${verdict}"`);
    expect(screen.getByTestId("raw-selected-json")).toHaveTextContent(`"mock": false`);
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:real-run") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      fireEvent.click(screen.getByTestId("download-json"));
      expect(URL.createObjectURL).toHaveBeenCalledOnce();
      const exported = URL.createObjectURL.mock.calls[0][0];
      expect(JSON.parse(await readBlob(exported)).response).toEqual({ status, body: expect.objectContaining({ decision }) });
    } finally {
      click.mockRestore();
      if (createObjectURL) Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
      else delete URL.createObjectURL;
      if (revokeObjectURL) Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
      else delete URL.revokeObjectURL;
    }
    expect(calls.filter((c) => c.opts.method === "POST")).toHaveLength(writesBeforeInspection);
  });

  it("Story drives its scripted Real prompt and imported decisions stay read-only across all Evidence views", async () => {
    autoStory = { ...autoStory, steps: Object.fromEntries(Object.keys(autoStory.steps).map((key) => [key, { title: key, text: "Story text." }])) };
    const { rawStory } = await import("../../server/src/story.js");
    const scenarios = rawStory();
    globalThis.fetch = vi.fn((url, opts) => url.startsWith("/api/scenarios") ? Promise.resolve(new Response(JSON.stringify({ ...STORY, facts: scenarios.facts, bands: scenarios.bands }), { status: 200, headers: { "content-type": "application/json" } })) : fetchMock(url, opts));
    await start();
    fireEvent.click(screen.getByTestId("story-toggle-story"));
    expect(await screen.findByTestId("story-bar")).toBeInTheDocument();
    expect(screen.queryByTestId("story-simulated")).toBeNull();
    expect(screen.getByTestId("story-toggle-story")).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(screen.getByTestId("story-next")).toBeEnabled());
    if (document.querySelector(".story-slide")) fireEvent.click(screen.getByTestId("story-next")); // optional opening slide -> the mode bubble
    await waitFor(() => expect(document.querySelector(".story-bub")).toHaveTextContent("intro"));
    fireEvent.click(screen.getByTestId("story-next")); // navigation is read-only
    await waitFor(() => expect(screen.getByTestId("story-msg")).toHaveTextContent("Your turn: press the highlighted button"));
    expect(screen.queryByTestId("step-pick")).not.toBeNull();
    expect(calls.some((c) => c.url === "/api/privilege/real/call")).toBe(false);

    gateRealReplies = "held";
    await act(async () => { document.querySelector("[data-testid=step-pick] [data-scenario=privilege-pingid]").click(); });
    await waitFor(() => expect(screen.getByTestId("real-call")).toHaveTextContent("create_transfer, $150"));
    await waitFor(() => expect(screen.getByTestId("real-panel")).toHaveTextContent("Door gateway.example.invalid, tool create_transfer."));
    expect(realBodies).toEqual([]); // selecting the Real scenario is read-only
    expect(document.querySelector(".story-bub")).toHaveTextContent("pick"); // same single bubble before the Real call
    await act(async () => { fireEvent.click(screen.getByTestId("real-call")); });
    await waitFor(() => expect(realBodies).toEqual([{ tool: "create_transfer", amount: 150 }]));
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("PAUSED — the policy requires a human beat"));
    expect(await screen.findByTestId("real-approval")).toHaveValue("ins_1");
    expect(screen.getByTestId("gateway-trace")).toHaveTextContent("403");
    expect(calls.some((c) => c.url === "/api/transfer" || c.url.includes("/privilege/hitl/"))).toBe(false);
    await act(async () => { fireEvent.click(screen.getByTestId("story-next")); });
    await waitFor(() => expect(document.querySelector(".story-bub")).toHaveTextContent("hold"));
    expect(screen.getByTestId("story-next")).toBeEnabled();
    expect(screen.getByTestId("gateway-trace")).toHaveTextContent("403");
    fireEvent.click(screen.getByTestId("story-toggle-demo"));
    expect(within(screen.getByTestId("shell-bar")).getByTestId("mode-real")).toHaveAttribute("aria-pressed", "true");
    expect(calls.some((c) => c.url === "/api/mode")).toBe(false);
    expect(realBodies).toHaveLength(1);
    gateRealReplies = null;
    await askComposer(promptOf(STORY.scenarios[0]));
    await within(screen.getByTestId("turns")).findByText(/real AI Gateway returned HTTP 200/);
    const writesBeforeInspection = calls.filter((c) => c.opts.method === "POST").length;
    for (let index = 0; index < 2; index += 1) {
      fireEvent.click(screen.getByTestId("story-toggle-story"));
      fireEvent.click(screen.getByTestId("story-toggle-demo"));
    }
    fireEvent.click(screen.getByTestId("nav-runfile"));
    expect(await screen.findByTestId("verdict-banner")).toHaveTextContent("ALLOWED");
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:real-run") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      fireEvent.click(screen.getByTestId("download-markdown"));
      expect(URL.createObjectURL).toHaveBeenCalledOnce();
      const importedHops = [
        { ...hop(1), mock: false, kind: "tool-call", narrative: "The agent asks the gateway.", request: { method: "POST", url: "https://gw.example.invalid/door/mcp", body: { access_token: "eyJhbGciOiJSUzI1NiJ9…<masked>" } }, response: { status: 403, body: { decision: "STEP_UP" } } },
        { ...hop(2, "held"), mock: false, kind: "tool-held", narrative: "The gateway records a human-approval hold.", request: { text: "approval request" }, response: { status: 403, body: { decision: "STEP_UP" } } },
      ];
      const imported = new File([JSON.stringify({ format: "agent-run/1", source: "real", title: "Real unknown", turns: [], hops: importedHops, response: { status: 502, body: { real: true, decision: "UNKNOWN", reason: "upstream_unreachable" } } })], "real-unknown.json", { type: "application/json" });
      fireEvent.change(screen.getByTestId("import-run"), { target: { files: [imported] } });
      expect(await screen.findByTestId("import-notice")).toHaveTextContent("read-only");
      const replay = within(screen.getByTestId("run-file"));
      expect(replay.getByTestId("verdict-banner")).toHaveTextContent("UNKNOWN");
      expect(replay.getByTestId("run-file-source")).toHaveTextContent("Imported · read-only · Real unknown");
      const inspectHop = async (n) => {
        await waitFor(() => expect(replay.getByTestId("step-detail")).toHaveAttribute("aria-label", `Step ${n} detail`));
        expect(replay.getByTestId("sdp-narrative")).toHaveTextContent(importedHops[n - 1].narrative);
        expect(replay.getByTestId("sdp-status")).toHaveTextContent(importedHops[n - 1].verdict === "held" ? "held" : "done");
        expect(replay.getByTestId("step-detail")).toHaveTextContent("403");
        expect(replay.getByTestId("raw-event")).toHaveTextContent(importedHops[n - 1].kind);
        fireEvent.click(replay.getByTestId(`raw-event-step-${n}`));
        fireEvent.click(replay.getByTestId("raw-selected-json-raw"));
        expect(replay.getByTestId("raw-selected-json")).toHaveTextContent(`"n": ${n}`);
        expect(replay.getByTestId("raw-selected-json")).toHaveTextContent('"mock": false');
      };
      for (const view of ["sequence", "reel", "topology", "tokens", "flow"]) {
        fireEvent.click(replay.getByTestId(`evtab-${view}`));
        expect(replay.getByTestId("evpanel")).toHaveAttribute("data-view", view);
        for (const n of [1, 2]) {
          if (view === "topology") {
            await waitFor(() => expect(replay.getByTestId(`dk-label-h${n}`)).toBeInTheDocument());
            fireEvent.click(replay.getByTestId(`dk-label-h${n}`));
          } else {
            fireEvent.click(replay.getByTestId(view === "sequence" ? `row-${n}` : `frame-${n}`));
          }
          await inspectHop(n);
        }
        expect(replay.getByRole("button", { name: "Back to live runner" })).toBeInTheDocument();
      }
      fireEvent.click(replay.getByTestId("evtab-tokens"));
      await waitFor(() => expect(replay.getByTestId("token-card-1")).toHaveAttribute("data-kind", "masked"));
      expect(replay.getByTestId("token-card-1")).toHaveTextContent("Masked by the lab: not decoded on this page");
      expect(replay.getByTestId("tokens-view")).not.toHaveTextContent("eyJhbGciOiJSUzI1NiJ9");
      fireEvent.click(replay.getByTestId("decisions-toggle"));
      for (const n of [1, 2]) expect(replay.getByTestId("run-decisions")).toHaveTextContent(`Recorded real hop · step ${n}`);
    } finally {
      click.mockRestore();
      if (createObjectURL) Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
      else delete URL.createObjectURL;
      if (revokeObjectURL) Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
      else delete URL.revokeObjectURL;
    }
    expect(calls.filter((c) => c.opts.method === "POST")).toHaveLength(writesBeforeInspection);
    expect(realBodies).toEqual([{ tool: "create_transfer", amount: 150 }, { tool: "create_transfer", amount: 120 }]);
    expect(JSON.stringify(sessionStorage)).not.toMatch(/Bearer |kept on the server|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  });

  it("Play never repeats a viewer's manual Real call after the hold appears", async () => {
    autoStory = { ...autoStory, steps: Object.fromEntries(Object.keys(autoStory.steps).map((key) => [key, { title: key, text: "Story text." }])) };
    const { rawStory } = await import("../../server/src/story.js");
    const scenarios = rawStory();
    globalThis.fetch = vi.fn((url, opts) => url.startsWith("/api/scenarios") ? Promise.resolve(new Response(JSON.stringify({ ...STORY, facts: scenarios.facts, bands: scenarios.bands }), { status: 200, headers: { "content-type": "application/json" } })) : fetchMock(url, opts));
    gateRealReplies = "held";
    await start();
    fireEvent.click(screen.getByTestId("story-toggle-story"));
    await waitFor(() => expect(screen.getByTestId("story-next")).toBeEnabled());
    if (document.querySelector(".story-slide")) fireEvent.click(screen.getByTestId("story-next"));
    await waitFor(() => expect(document.querySelector(".story-bub")).toHaveTextContent("intro"));
    fireEvent.click(screen.getByTestId("story-next"));
    await waitFor(() => expect(document.querySelector(".story-bub")).toHaveTextContent("pick"));
    await act(async () => { document.querySelector("[data-testid=step-pick] [data-scenario=privilege-pingid]").click(); });
    await waitFor(() => expect(screen.getByTestId("real-panel")).toHaveTextContent("Door gateway.example.invalid, tool create_transfer."));
    await act(async () => { fireEvent.click(screen.getByTestId("real-call")); });
    await screen.findByTestId("real-approval");
    fireEvent.click(screen.getByTestId("real-stop-waiting")); // isolate Story from the legitimate three-second approval retry
    await act(async () => { fireEvent.click(screen.getByTestId("story-play")); });
    await waitFor(() => expect(document.querySelector(".story-bub")).toHaveTextContent("hold"), { timeout: 8000 });
    expect(screen.getByTestId("story-next")).toBeEnabled();
    expect(realBodies).toHaveLength(1);
    expect(calls.filter((c) => c.url === "/api/privilege/real/call")).toHaveLength(1);
    fireEvent.click(screen.getByTestId("story-toggle-demo"));
  }, 12000);

  it("renders held and refused answers and retries only a real approval id", async () => {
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
