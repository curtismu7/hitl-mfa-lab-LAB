// The agent's steps inside its reply (owner 2026-12-02; spec docs/specs/2026-12-02-turn-steps.md). Each case failed on main before the change.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import AgentColumn from "./AgentColumn";
import TurnSteps from "./TurnSteps";

afterEach(cleanup);
const agent = { initials: "AI", name: "Refunds agent", actingFor: "Jordan" };
const hops = [
  { n: 1, from: "agent", to: "gateway", kind: "tool-call", title: "Call the tool", verdict: "ok", request: { method: "POST", url: "https://gw.example/mcp/tool" } },
  { n: 2, from: "gateway", to: "authorize", kind: "policy-check", title: "Ask policy", verdict: "ok" },
  { n: 3, from: "authorize", to: "hitl", kind: "tool-held", title: "Hold", verdict: "held" },
];
const turn = (extra) => ({ id: 1, you: "Refund $300", ...extra });

describe("the agent's steps inside its reply", () => {
  test("S1 a turn with steps lists one item per hop inside the agent's reply", () => {
    render(<AgentColumn agent={agent} turns={[turn({ who: "Agent", text: "This one needs your OK.", outcome: "HOLD", steps: hops })]} />);
    const list = screen.getByTestId("turn-steps");
    expect(list.closest(".turn__agent")).toBeTruthy();
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByTestId("turn-step-3")).toBeTruthy();
  });
  test("S2 each item shows its number, title and who talked to whom", () => {
    render(<TurnSteps steps={hops} />);
    const one = screen.getByTestId("turn-step-1");
    expect(one).toHaveTextContent("1");
    expect(one).toHaveTextContent("Call the tool");
    expect(one).toHaveTextContent("Agent to Gateway");
    expect(screen.getByTestId("turn-step-3")).toHaveTextContent("Authorize to Human approval");
  });
  test("S3 the recorded call is shown in compact form; a hop with no call shows none", () => {
    render(<TurnSteps steps={hops} />);
    expect(screen.getByTestId("turn-step-1")).toHaveTextContent("POST /mcp/tool");
    expect(within(screen.getByTestId("turn-step-2")).queryByTestId("turn-step-call")).toBeNull();
  });
  test("S4 the verdict is a word, never colour alone", () => {
    render(<TurnSteps steps={hops} />);
    expect(screen.getByTestId("turn-step-1")).toHaveTextContent("done");
    expect(screen.getByTestId("turn-step-3")).toHaveTextContent("held");
  });
  test("S5 the list shows while the agent works, and stays after the answer", () => {
    const { rerender } = render(<AgentColumn agent={agent} turns={[turn({ working: true, steps: hops.slice(0, 1) })]} />);
    expect(within(screen.getByTestId("turn-steps")).getAllByRole("listitem")).toHaveLength(1);
    rerender(<AgentColumn agent={agent} turns={[turn({ working: true, steps: hops.slice(0, 2) })]} />);
    expect(within(screen.getByTestId("turn-steps")).getAllByRole("listitem")).toHaveLength(2);
    rerender(<AgentColumn agent={agent} turns={[turn({ who: "Agent", text: "Done.", outcome: "PERMIT", steps: hops })]} />);
    expect(within(screen.getByTestId("turn-steps")).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("Done.");
  });
  test("S6 no steps, or an empty list: no list, the turn looks as before", () => {
    const { rerender } = render(<AgentColumn agent={agent} turns={[turn({ who: "Agent", text: "Hi." })]} />);
    expect(screen.queryByTestId("turn-steps")).toBeNull();
    rerender(<AgentColumn agent={agent} turns={[turn({ who: "Agent", text: "Hi.", steps: [] })]} />);
    expect(screen.queryByTestId("turn-steps")).toBeNull();
  });
  test("S7 a secret in a recorded call stays hidden", () => {
    render(<TurnSteps steps={[{ n: 1, from: "agent", to: "idp", title: "Token", request: { method: "POST", url: "https://id.example/token?client_secret=sk-REAL-9" } }]} />);
    expect(screen.getByTestId("turn-steps").textContent).not.toContain("sk-REAL-9");
  });
  test("S8 unknown actors, a note hop and a hop with no title still read", () => {
    render(<TurnSteps steps={[{ n: 1, from: "policy", to: "policy", kind: "policy-note", verdict: "obligation" }, { n: 2, from: "x-svc", to: "agent", title: "Answer", verdict: "weird" }]} />);
    expect(screen.getByTestId("turn-step-1")).toHaveTextContent("policy-note");
    expect(screen.getByTestId("turn-step-1")).not.toHaveTextContent("policy to policy");
    expect(screen.getByTestId("turn-step-1")).toHaveTextContent("needs approval");
    expect(screen.getByTestId("turn-step-2")).toHaveTextContent("x-svc to Agent");
    expect(screen.getByTestId("turn-step-2")).toHaveTextContent("weird");
  });
  test("S9 a request recorded as text shows one line in a step: the method and path, never the headers or body", () => {
    render(<TurnSteps steps={[
      { n: 1, from: "agent", to: "authorize", title: "tools/call", request: { text: "POST https://gateway.example/mcp/tool\nAuthorization: <hidden>\ntraceparent: 00-abc\n{\"jsonrpc\":\"2.0\"}" } },
      { n: 2, from: "authorize", to: "authorize", title: "tools/call", request: { text: "evaluateAmountPolicy(amount: 120,\ndeclaredStepUp: null)" } },
    ]} />);
    expect(within(screen.getByTestId("turn-step-1")).getByTestId("turn-step-call").textContent).toBe("POST /mcp/tool");
    expect(within(screen.getByTestId("turn-step-2")).getByTestId("turn-step-call").textContent).toBe("evaluateAmountPolicy(amount: 120,");
  });
});
