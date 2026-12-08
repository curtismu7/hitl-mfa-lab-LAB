import { describe, expect, it, vi } from "vitest";
import { consolePrompts, consoleRunData } from "./consoleData.js";
import { promptOf as storyPromptOf } from "./AgentRunTab.jsx";
import { tokensOf } from "./agent-run/tokenChain.js";

const scenarios = [
  { id: "low", title: "Low", call: { tool: "create_transfer", amount: 120 }, expected: "PERMIT" },
  { id: "consent", title: "Consent", call: { tool: "create_transfer", amount: 300 }, expected: "HITL" },
  { id: "mfa", title: "MFA", call: { tool: "create_transfer", amount: 600 }, expected: "STEP_UP" },
  { id: "privilege", title: "Privilege", call: { tool: "create_transfer", amount: 150 }, declaredStepUp: "privilege", expected: "STEP_UP" },
  { id: "deny", title: "Deny", call: { tool: "create_transfer", amount: 2500 }, expected: "DENY" },
  { id: "replay", title: "Replay", call: { tool: "create_transfer", amount: 120, replay: true }, expected: "PERMIT" },
];
const jwt = (payload) => `eyJhbGciOiJub25lIn0.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.`;
const hops = [
  { n: 1, kind: "tool-call", verdict: "ok", traceparent: `00-${"a".repeat(32)}-${"b".repeat(16)}-01`, request: { headers: { authorization: `Bearer ${jwt({ iss: "https://idp.example", sub: "passenger", jti: "mock-jti" })}` } }, response: { text: "ok" }, mock: true },
];

describe("Console data preparation", () => {
  it("keeps every exact scenario prompt in its existing categories and invents nothing", () => {
    const result = consolePrompts(scenarios);
    expect(result.map((group) => group.label)).toEqual(["Runs on its own", "A person decides", "Refused, or asked again"]);
    expect(result.map((group) => group.items.map((item) => item.text))).toEqual([
      [storyPromptOf(scenarios[0])],
      [storyPromptOf(scenarios[1]), storyPromptOf(scenarios[2]), storyPromptOf(scenarios[3])],
      [storyPromptOf(scenarios[4]), storyPromptOf(scenarios[5])],
    ]);
    expect(result.flatMap((group) => group.items).map((item) => item.id)).toEqual(scenarios.map((scenario) => scenario.id));
  });

  it("assigns each shipped replay and receipt-bound scenario exactly once", () => {
    const shipped = [
      ...scenarios.slice(0, 5),
      { id: "receipt-replay", title: "Replay", call: { tool: "create_transfer", amount: 300, replay: true }, expected: "HITL" },
      { id: "receipt-amount-bound", title: "Amount bound", call: { tool: "create_transfer", amount: 600, reuseReceiptFor: 300 }, expected: "STEP_UP" },
    ];
    const result = consolePrompts(shipped);
    expect(result.flatMap((group) => group.items).map((item) => item.id)).toEqual(shipped.map((scenario) => scenario.id));
    expect(result.find((group) => group.label === "Refused, or asked again").items.map((item) => item.id)).toEqual(["deny", "receipt-replay", "receipt-amount-bound"]);
    expect(result.find((group) => group.label === "A person decides").items.map((item) => item.id)).not.toContain("receipt-replay");
  });

  it("keeps the exact run record, trace and token evidence without making a request", () => {
    globalThis.fetch = vi.fn();
    const record = { title: "Mock transfer", source: "mock", turns: [{ you: "Refund $120", outcome: "PERMIT" }], hops, response: { status: 200, body: { decision: "PERMIT" } } };
    const result = consoleRunData(record, scenarios);
    expect(result.hops).toBe(record.hops);
    expect(result.turns).toBe(record.turns);
    expect(result.response).toBe(record.response);
    expect(result.traceIds).toEqual(["a".repeat(32)]);
    expect(result.tokens).toEqual(tokensOf(hops));
    expect(result.tokens[0].payload.jti).toBe("mock-jti");
    expect(result.promptGroups.flatMap((group) => group.items)).toHaveLength(scenarios.length);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("keeps an empty run explicit and never invents a token", () => {
    expect(consoleRunData(null, scenarios)).toMatchObject({ hops: [], turns: [], response: null, traceIds: [], tokens: [], hasRun: false, tokenMessage: "No run yet, so there are no tokens to show." });
    expect(consolePrompts([])).toEqual([]);
    expect(consolePrompts(null)).toEqual([]);
  });

  it("keeps malformed containers inert and says when a completed run has no tokens", () => {
    for (const record of [{ hops: [null] }, { hops: [[]] }, { hops: Array(1) }, { turns: [null] }, { turns: [[]] }, { turns: Array(1) }, { response: [] }, { response: null }]) {
      expect(() => consoleRunData(record, scenarios)).not.toThrow();
      expect(consoleRunData(record, scenarios)).toMatchObject({ hasRun: false, hops: [], turns: [], response: null, tokens: [], tokenMessage: "No run yet, so there are no tokens to show." });
    }
    expect(consoleRunData({ hops: [{ n: 1, request: {}, response: {} }] }, scenarios)).toMatchObject({ hasRun: true, tokens: [], tokenMessage: "This run disclosed no tokens." });
    expect(consoleRunData({ response: { status: 200 } }, scenarios)).toMatchObject({ hasRun: true, tokens: [], tokenMessage: "This run disclosed no tokens." });
  });

  it("preserves Real refusal, hold and UNKNOWN rather than rewriting them to success", () => {
    for (const [decision, status, verdict] of [["REFUSED", 403, "deny"], ["STEP_UP", 403, "held"], ["UNKNOWN", 502, "error"]]) {
      const realHops = [{ n: 1, kind: "tool-call", verdict, mock: false, traceparent: `00-${"c".repeat(32)}-${"d".repeat(16)}-01`, request: { headers: { authorization: "Bearer <token, 42 characters, kept on the server>" } }, response: { status, body: { decision } } }];
      const result = consoleRunData({ source: "real", hops: realHops, turns: [], response: { status, body: { real: true, decision } } }, scenarios);
      expect(result.source).toBe("real");
      expect(result.response.body.decision).toBe(decision);
      expect(result.hops[0].mock).toBe(false);
      expect(result.hops[0].verdict).toBe(verdict);
      expect(result.traceIds).toEqual(["c".repeat(32)]);
      expect(JSON.stringify(result)).not.toContain("rawSecret");
    }
  });
});
