import { describe, expect, it, vi, afterEach } from "vitest";
import { parseRunFile, runJson, runMarkdown, downloadRun } from "./runEvidence.js";

const hop = { n: 1, kind: "tool-call", verdict: "ok", from: "agent", to: "gateway", title: "Call", request: {}, response: {} };
const run = { title: "Refund", turns: [{ you: "Refund", who: "Agent", outcome: "PERMIT", text: "Done" }], hops: [hop], status: 200, body: { decision: "PERMIT", amount: 120 } };

describe("local run evidence files", () => {
  afterEach(() => vi.useRealTimers());
  it("round-trips hops and the exact HTTP decision without executing anything", () => {
    const parsed = parseRunFile(runJson(run));
    expect(parsed.hops).toEqual([hop]);
    expect(parsed.response).toEqual({ status: 200, body: run.body });
  });
  it.each(["REFUSED", "UNKNOWN"])("round-trips a Real %s response and retains its provenance", (decision) => {
    const real = { ...run, source: "real", body: { real: true, outcome: decision === "REFUSED" ? "refused" : "unknown", decision, reason: "Gateway result" } };
    const parsed = parseRunFile(runJson(real));
    expect(parsed.source).toBe("real");
    expect(parsed.response.body.decision).toBe(decision);
    expect(runMarkdown(real)).toContain("Real AI Gateway");
    expect(runMarkdown(real)).not.toContain("lab's mock engine");
  });
  it("does not invent a response for a canonical five-view JSON download", () => {
    expect(parseRunFile(JSON.stringify({ format: "agent-run/1", hops: [hop], turns: [] })).response).toBeNull();
  });
  it.each([
    ["nonsense", /valid JSON/],
    [JSON.stringify({}), /supported agent run/],
    [JSON.stringify({ format: "agent-run/1", hops: [], turns: [] }), /supported agent run/],
    [JSON.stringify({ format: "agent-run/1", hops: [{ ...hop, n: -1 }], turns: [] }), /supported agent run/],
    [JSON.stringify({ format: "agent-run/1", hops: [hop, hop], turns: [] }), /duplicate/],
    [JSON.stringify({ format: "agent-run/1", hops: [hop], turns: [], response: { status: 999, body: {} } }), /response/],
    [JSON.stringify({ format: "agent-run/1", hops: [{ ...hop, n: 1.5 }], turns: [] }), /supported agent run/],
  ])("rejects a malformed or fabricated file %#", (text, message) => expect(() => parseRunFile(text)).toThrow(message));
  it("writes readable Markdown, not a fabricated live result", () => {
    const md = runMarkdown(run);
    expect(md).toContain("HTTP status: 200");
    expect(md).toContain("Refund");
    expect(md).toContain("tool-call");
    expect(md).toContain('"decision": "PERMIT"');
  });
  it("downloads the supplied bytes and releases the object URL", () => {
    vi.useFakeTimers();
    const create = vi.fn(() => "blob:local-run"), revoke = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    downloadRun("{}\n", "run.json", "application/json");
    expect(create).toHaveBeenCalledOnce(); expect(click).toHaveBeenCalledOnce();
    vi.runAllTimers(); expect(revoke).toHaveBeenCalledWith("blob:local-run");
  });
});
