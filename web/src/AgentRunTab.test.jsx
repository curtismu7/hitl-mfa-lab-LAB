// Agent run tab adoption (guide §11): default tab, old tabs and hashes, reply derived from the run.
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { replyOf } from "./AgentRunTab.jsx";
import AgentRunTab from "./AgentRunTab.jsx";
import { useRevealedHops } from "./agent-run/useRevealedHops.js";

vi.mock("./api", () => ({ runTool: vi.fn() }));
import { runTool } from "./api";

const scenario = (id, title, call, declaredStepUp = null) => ({ id, title, call, declaredStepUp, expected: "PERMIT", lesson: "l", bands: "{}" });
const story = { scenarios: [scenario("consent-hitl", "HITL: $300", { tool: "create_transfer", amount: 300 }), scenario("deny-ceiling", "DENY: $2500", { tool: "create_transfer", amount: 2500 })], banner: "b", intro: "i", talkTrack: [], verticals: ["retail"], hosted: false };

const hop = (n, kind, verdict = "ok") => ({ n, kind, from: "agent", to: "policy", label: `hop ${n}`, title: kind, narrative: `hop ${n}`, fact: "f", verdict, mock: true, request: { text: "r" }, response: { text: "s" }, spec: { refs: [] } });

beforeEach(() => { window.location.hash = ""; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("replyOf derives the reply from the run", () => {
  it("DENY", () => {
    expect(replyOf({ decision: "DENY", reason: "over the ceiling" })).toMatchObject({ outcome: "DENY" });
    expect(replyOf({ decision: "DENY" }).text).toMatch(/could not complete/i);
  });
  it("HOLD (pending_approval)", () => {
    expect(replyOf({ error: "pending_approval", decision: null })).toMatchObject({ outcome: "HOLD" });
  });
  it("PERMIT with a receipt", () => {
    expect(replyOf({ decision: "PERMIT", amount: 300, receipt: "rcpt_1" })).toMatchObject({ outcome: "PERMIT" });
  });
});

describe("AgentRunTab", () => {
  it("renders the use-case picker, run composer and evidence column", async () => {
    render(<AgentRunTab story={story} mode="mock" resetSignal={0} />);
    expect(screen.getByTestId("agent-column")).toBeTruthy();
    expect(screen.getByTestId("evidence-column")).toBeTruthy();
    expect(screen.getByText("DENY: $2500")).toBeTruthy();
  });

  it("a run fills the evidence column with the run's demoHops", async () => {
    runTool.mockResolvedValue({ ok: true, status: 200, body: { decision: "PERMIT", amount: 300, demoHops: [hop(1, "tool-call"), hop(2, "verdict")] } });
    render(<AgentRunTab story={story} mode="mock" resetSignal={0} />);
    fireEvent.click(screen.getByTestId("composer-run"));
    await waitFor(() => expect(screen.getByTestId("evidence-count").textContent).toMatch(/2 hops/));
  });

  it("a hold pauses inside the turn and shows the approval card", async () => {
    runTool.mockResolvedValue({ ok: false, status: 428, body: { decision: "STEP_UP", error: "mcp_step_up_required", reason: "needs MFA", demoHops: [hop(1, "step-up", "obligation")] } });
    render(<AgentRunTab story={story} mode="mock" resetSignal={0} />);
    fireEvent.click(screen.getByTestId("composer-run"));
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    expect(screen.getByTestId("approval").textContent).toMatch(/Waiting for you/i);
  });
});
