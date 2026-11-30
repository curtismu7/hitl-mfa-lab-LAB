import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import GateSteps from "./GateSteps";
import { gateSteps } from "../gateSteps";
import { useCountdown } from "../useCountdown";

const hitl = { decision: "HITL", error: "mcp_hitl_required", amount: 300, hops: [] };
const model = (over = {}) => gateSteps({ run: hitl, beat: { kind: "hitl" }, issued: {}, ...over });

describe("GateSteps", () => {
  it("is an ordered list of five steps; exactly one carries aria-current=step; each shows a word", () => {
    render(<GateSteps model={model()} />);
    const list = screen.getByRole("list");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items.filter((li) => li.getAttribute("aria-current") === "step")).toHaveLength(1);
    expect(screen.getByTestId("gate-step-human")).toHaveAttribute("aria-current", "step");
    items.forEach((li) => expect(li.querySelector(".gate-steps__word").textContent.trim().length).toBeGreaterThan(0));
    expect(screen.getByTestId("gate-step-human")).toHaveTextContent("waiting for consent");
    expect(screen.getByTestId("gate-steps")).toHaveTextContent("Step 3 of 5, Human: waiting for consent.");
  });
  it("shows the shape state on every step as data-state (never colour alone: the CSS draws a shape per state)", () => {
    render(<GateSteps model={model()} />);
    expect(["request", "policy", "human", "receipt", "executed"].map((id) => screen.getByTestId(`gate-step-${id}`).dataset.state))
      .toEqual(["done", "done", "current", "pending", "pending"]);
  });
  it("no step is current once the run is finished", () => {
    const m = gateSteps({ run: { decision: "PERMIT", receipt: "r", receiptKind: "hitl", amount: 300 }, beat: null, issued: {} });
    render(<GateSteps model={m} />);
    expect(screen.queryByRole("listitem", { current: "step" })).toBeNull();
  });
  it("is not a live region (the Now line is the one announcer)", () => {
    const { container } = render(<GateSteps model={model()} />);
    expect(container.querySelector("[role=status],[aria-live]")).toBeNull();
  });
});

describe("countdown", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-01-01T00:00:00Z")); });
  afterEach(() => vi.useRealTimers());

  it("reads m:ss, ticks once a second, and says expired at zero (receipt step)", () => {
    const m = gateSteps({ run: hitl, beat: null, issued: { receipt: { id: "r1" } } }); // Receipt is the current step
    render(<GateSteps model={m} deadlines={{ receipt: Date.now() + 3000 }} />);
    const count = () => within(screen.getByTestId("gate-step-receipt")).getByTestId("gate-count");
    expect(count()).toHaveTextContent("expires in 0:03");
    act(() => { vi.advanceTimersByTime(1000); });
    expect(count()).toHaveTextContent("expires in 0:02");
    act(() => { vi.advanceTimersByTime(2000); });
    expect(count()).toHaveTextContent("expired");
    expect(count().dataset.expired).toBe("true");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(count()).toHaveTextContent("expired");
  });
  it("a human-window deadline shows on the Human step only while it is current", () => {
    render(<GateSteps model={model()} deadlines={{ human: Date.now() + 61000 }} />);
    expect(within(screen.getByTestId("gate-step-human")).getByTestId("gate-count")).toHaveTextContent("expires in 1:01");
    expect(within(screen.getByTestId("gate-step-receipt")).queryByTestId("gate-count")).toBeNull();
  });
  it("no deadline, no countdown", () => {
    render(<GateSteps model={model()} />);
    expect(screen.queryByTestId("gate-count")).toBeNull();
  });
  it("useCountdown recomputes from the clock, so a throttled tab does not drift", () => {
    let out;
    const deadline = Date.now() + 90000;
    const Probe = () => { out = useCountdown(deadline); return null; };
    render(<Probe />);
    expect(out.text).toBe("1:30");
    act(() => { vi.setSystemTime(Date.now() + 60000); vi.advanceTimersByTime(1000); });
    expect(out.text).toBe("0:29");
  });
});
