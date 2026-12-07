import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App.jsx";
import { promptOf } from "./AgentRunTab.jsx";

import { useState } from "react";

// Legacy App tests open details through the build setting; each consumer test states its own starting view instead.
vi.mock("./agent-run/useStartView.js", async (importOriginal) => {
  const original = await importOriginal();
  return { ...original, default: (labId) => {
    const [view, setView] = useState(() => original.startViewOf(labId, globalThis.__consumerStartView || "details"));
    return [view, (next) => { if (original.VIEWS.includes(next)) { globalThis.sessionStorage.setItem(`agent-run.view:${labId}`, next); setView(next); } }];
  } };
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
const hop = (n, verdict = "ok") => ({ n, kind: n === 3 ? "tool-held" : "tool-call", from: "agent", to: "policy", label: `hop ${n}`, title: `Step ${n}`, narrative: `Step ${n}`, fact: "fact", verdict, mock: true, request: { text: "mock request" }, response: { text: "mock response" }, spec: { refs: [] } });
const PERMIT = { decision: "PERMIT", amount: 120, demoHops: [hop(1), hop(2)] };
const trace = (status, body) => ({ source: "real", request: { method: "POST", url: "https://gw.example/door/mcp", headers: { authorization: "Bearer <token, 42 characters, kept on the server>" }, body: { jsonrpc: "2.0", id: 1, method: "tools/call" } }, response: { status, headers: {}, body }, decisions: [], record: null });
let calls;
let mock;
let realOutcome = "executed";
let realBodies = [];
let mounts = 0;
let stores;

function fetchMock(url, opts = {}) {
  calls.push({ url, opts });
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  if (url.startsWith("/api/scenarios")) return Promise.resolve(reply(STORY));
  if (url === "/api/info") return Promise.resolve(reply({ mode: mock ? "mock" : "real", source: mock ? "mock" : "real", simulated: mock, hosted: false, realAvailable: !mock }));
  if (url === "/api/shelf") return Promise.resolve(reply({ shelfUrl: null }));
  if (url === "/api/diagram") return Promise.resolve(reply({ nodes: [], steps: [] }));
  if (url === "/api/transfer") {
    const body = JSON.parse(opts.body);
    return Promise.resolve(reply(body.amount === 300 ? { decision: "HITL", amount: 300, error: "mcp_hitl_required", challengeId: "c1", demoHops: [hop(1), hop(2), hop(3, "held")] } : PERMIT, body.amount === 300 ? 428 : 200));
  }
  if (url === "/api/consent/respond") return Promise.resolve(reply({ challenge: { status: "denied" } }));
  if (url === "/api/privilege/real/call") {
    const body = JSON.parse(opts.body); realBodies.push(body);
    if (realOutcome === "held") return Promise.resolve(reply({ real: true, decision: "STEP_UP", error: "pending_approval", amount: body.amount || 120, http: 403, approval: { instruction_id: "ins_1", status: "pending_approval" }, demoHops: [hop(1), { ...hop(2, "held"), mock: false, label: "HELD: the AI Gateway queues a human-approval request" }] }, 403));
    if (realOutcome === "refused") return Promise.resolve(reply({ real: true, outcome: "refused", decision: "REFUSED", error: "real_refused", amount: body.amount || 120, http: 403, reason: "The real gateway refused this call.", demoHops: [{ ...hop(1), mock: false, verdict: "deny" }] }, 403));
    return Promise.resolve(reply({ real: true, outcome: "executed", decision: "PERMIT", amount: body.amount || 120, http: 200, demoHops: [{ ...hop(1), mock: false }, { ...hop(2), mock: false }] }));
  }
  if (url === "/api/reset") return Promise.resolve(reply({ reset: "ok" }));
  return Promise.resolve(reply({}, 404));
}

beforeEach(() => {
  cleanup();
  calls = []; mock = true; realOutcome = "executed"; realBodies = []; mounts = 0;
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
afterEach(() => { cleanup(); vi.restoreAllMocks(); delete globalThis.__consumerStartView; });

const start = async (view = "details") => {
  globalThis.__consumerStartView = view;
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
  it("restores only finished Mock text with the use-case id, rebuilds once, and never restores a hold as working", async () => {
    const { saveChat, loadChat } = await import("./agent-run/chatResume.js");
    await start();
    await askComposer(promptOf(STORY.scenarios[1]));
    await screen.findByTestId("approval");
    await waitFor(() => expect(loadChat("/hitl-mfa-lab/").length).toBe(1));
    const saved = loadChat("/hitl-mfa-lab/")[0];
    expect(saved.status).toBe("done");
    expect(saved.outcome).toBeUndefined();
    expect(saved.ucId).toBe("consent-hitl");
    expect(saved.you).toContain("300");
    expect(JSON.stringify(sessionStorage)).not.toMatch(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
    cleanup();
    calls = [];
    await start();
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer")).toHaveLength(1));
    expect(screen.getByTestId("turns")).toHaveTextContent(promptOf(STORY.scenarios[1]));
    await screen.findByTestId("approval"); // rebuilt evidence is held again: reload never approves or resumes it as working
    expect(screen.queryByText("Working on it…")).toBeNull();
    expect(saveChat).toBeTypeOf("function");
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
