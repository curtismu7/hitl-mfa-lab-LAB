import { describe, expect, it } from "vitest";
import { gateSteps, nowState } from "./gateSteps";

const states = (m) => m.steps.map((s) => s.state);
const ids = (m) => m.steps.map((s) => s.id);
const held = (error, extra = {}) => ({ decision: error === "mcp_hitl_required" ? "HITL" : "STEP_UP", error, tool: "create_transfer", amount: 300, hops: [], ...extra });

describe("gateSteps: five steps derived from the run, the open beat and what the human minted", () => {
  it("always has the same five steps in the same order, and every step has a word", () => {
    for (const run of [null, held("mcp_hitl_required"), { decision: "DENY" }, { decision: "PERMIT" }]) {
      const m = gateSteps({ run, beat: null, issued: {} });
      expect(ids(m)).toEqual(["request", "policy", "human", "receipt", "executed"]);
      expect(m.total).toBe(5);
      m.steps.forEach((s) => expect(String(s.word).length).toBeGreaterThan(0));
    }
  });
  it("no run yet: everything pending, nothing current", () => {
    const m = gateSteps({ run: null, beat: null, issued: {} });
    expect(states(m)).toEqual(["pending", "pending", "pending", "pending", "pending"]);
    expect(m.index).toBe(-1);
  });
  it("PERMIT with no human beat skips Human and Receipt", () => {
    const m = gateSteps({ run: { decision: "PERMIT", amount: 100 }, beat: null, issued: {} });
    expect(states(m)).toEqual(["done", "done", "skipped", "skipped", "done"]);
  });
  it("DENY stops at Policy and nothing after it was reached", () => {
    const m = gateSteps({ run: { decision: "DENY", amount: 2500 }, beat: null, issued: {} });
    expect(states(m)).toEqual(["done", "stopped", "pending", "pending", "pending"]);
    expect(m.index).toBe(1);
  });
  it.each([
    ["mcp_hitl_required", "hitl", /consent/],
    ["ciba_required", "ciba", /CIBA/],
    ["pending_approval", "privilege", /approver/],
  ])("%s held with its dialog open: Human is the one current step", (error, kind, word) => {
    const m = gateSteps({ run: held(error), beat: { kind }, issued: {} });
    expect(states(m)).toEqual(["done", "done", "current", "pending", "pending"]);
    expect(m.index).toBe(2);
    expect(m.steps[2].word).toMatch(word);
  });
  it("MFA and PingID push are worded differently", () => {
    const mfa = gateSteps({ run: held("mcp_step_up_required", { step_up_method: "p1mfa" }), beat: { kind: "mfa" }, issued: {} });
    const push = gateSteps({ run: held("mcp_step_up_required", { step_up_method: "pingid-push" }), beat: { kind: "mfa" }, issued: {} });
    expect(mfa.steps[2].word).toMatch(/device code/);
    expect(push.steps[2].word).toMatch(/PingID/);
  });
  it("a dismissed dialog leaves Human current and says so", () => {
    const m = gateSteps({ run: held("mcp_hitl_required"), beat: null, issued: {} });
    expect(m.steps[2].state).toBe("current");
    expect(m.steps[2].word).toMatch(/dismissed/);
  });
  it("a receipt minted but not yet spent: Human done, Receipt current", () => {
    const m = gateSteps({ run: held("mcp_hitl_required"), beat: null, issued: { receipt: { id: "r1" } } });
    expect(states(m)).toEqual(["done", "done", "done", "current", "pending"]);
    expect(m.steps[3].word).toMatch(/retrying/);
  });
  it("the retry answered with the receipt: all five done, the receipt is spent", () => {
    const m = gateSteps({ run: { decision: "PERMIT", receipt: "r1", receiptKind: "hitl", amount: 300 }, beat: null, issued: { receipt: { id: "r1" } } });
    expect(states(m)).toEqual(["done", "done", "done", "done", "done"]);
    expect(m.steps[3].word).toMatch(/spent/);
    expect(m.index).toBe(-1);
  });
  it.each(["consent_denied", "push_denied", "ciba_denied", "approval_rejected"])("%s stops at Human", (error) => {
    const m = gateSteps({ run: held(error), beat: null, issued: {} });
    expect(states(m)).toEqual(["done", "done", "stopped", "pending", "pending"]);
  });
  it("a real hold lapsing stops at Human", () => {
    const m = gateSteps({ run: held("pending_approval", { real: true }), beat: null, issued: {}, realLapsed: true });
    expect(m.steps[2].state).toBe("stopped");
    expect(m.steps[2].word).toMatch(/lapsed/);
  });
  it("a real hold waiting is Human current without any dialog", () => {
    const m = gateSteps({ run: held("pending_approval", { real: true }), beat: null, issued: {} });
    expect(m.steps[2].state).toBe("current");
    expect(m.steps[2].word).toMatch(/real PingID/);
  });
  it("the summary line names the step and its word", () => {
    const m = gateSteps({ run: held("mcp_hitl_required"), beat: { kind: "hitl" }, issued: {} });
    expect(m.summary).toBe("Step 3 of 5, Human: waiting for consent.");
  });
});

describe("nowState: the word on the Now line", () => {
  it("Idle before a run, Working while a call is in flight, Held at a beat, Done on permit, Stopped on deny", () => {
    expect(nowState(null, false)).toEqual({ tone: "neutral", word: "Idle" });
    expect(nowState(null, true)).toEqual({ tone: "info", word: "Working" });
    expect(nowState(held("mcp_hitl_required"), false)).toEqual({ tone: "wait", word: "Held" });
    expect(nowState({ decision: "PERMIT" }, false)).toEqual({ tone: "ok", word: "Done" });
    expect(nowState({ decision: "DENY" }, false)).toEqual({ tone: "deny", word: "Stopped" });
    expect(nowState(held("consent_denied"), false)).toEqual({ tone: "deny", word: "Stopped" });
    expect(nowState({ error: "real_refused", decision: "REFUSED" }, false)).toEqual({ tone: "deny", word: "Stopped" });
  });
});
