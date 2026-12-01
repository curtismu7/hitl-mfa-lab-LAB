import { act, cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const fitView = vi.hoisted(() => vi.fn());
const nodeEvents = vi.hoisted(() => []);
vi.mock("@xyflow/react", async (load) => {
  const actual = await load();
  return { ...actual, useReactFlow: () => ({ fitView }), ReactFlow: ({ children, nodes, onNodesChange, ...props }) => {
    nodeEvents.push({ nodes, onNodesChange });
    return <actual.ReactFlow nodes={nodes} onNodesChange={onNodesChange} {...props}>{children}</actual.ReactFlow>;
  } };
});
import FlowView from "./FlowView";
import FlowControls, { factorOf } from "./FlowControls";

const hops = [{ n: 1, from: "agent", to: "gateway", verdict: "held", title: "Approval required" }];
const controls = () => ({ revealed: 1, total: 3, speed: 650, toggle: vi.fn(), replay: vi.fn(), stepBack: vi.fn(), stepForward: vi.fn(), setSpeed: vi.fn() });
afterEach(cleanup);
describe("Flow view", () => {
  it("draws only the run's actual actors, takes hops from the given reveal slice and keeps one selected step", () => {
    render(<FlowView hops={hops} shown={hops} controls={controls()} onSelect={vi.fn()} />);
    expect(screen.getByTestId("tp-node-agent")).toBeTruthy();
    expect(screen.getByTestId("tp-node-gateway")).toHaveAttribute("data-state", "wait");
    expect(screen.queryByText("not invented")).toBeNull();
    cleanup();
    const future = [...hops, { n: 2, from: "gateway", to: "api", verdict: "skip" }, { n: 3, from: "gateway", to: "hitl", verdict: "skip" }];
    render(<FlowView hops={future} shown={hops} controls={controls()} />);
    expect(screen.queryByTestId("tp-node-api")).toBeNull();
    expect(screen.queryByTestId("tp-node-hitl")).toBeNull();
    expect(screen.getAllByRole("button", { name: /show details/ })).toHaveLength(2);
  });
  it("uses the kit selectors for its real hop ids and exposes responsive layout", async () => {
    render(<FlowView hops={hops} shown={hops} controls={controls()} />);
    expect(screen.getByTestId("flow-canvas")).toHaveAttribute("data-layout", "horizontal");
    expect(document.querySelector(".flow-detail")).toBeTruthy();
    expect(document.querySelector(".flow-packet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset positions" }));
    expect(document.querySelector(".flow-packet").style.opacity).toBe("0");
    expect(screen.getByRole("button", { name: "Reset positions" }).closest(".flow-view__controls")).toBeTruthy();
    await waitFor(() => expect(fitView).toHaveBeenCalled());
  });
  it("passes the real hop and the lab JsonPane to an expanded box", async () => {
    const JsonView = ({ value, label }) => <div data-testid={`flow-json-${label}`}>{JSON.stringify(value)}</div>;
    const calls = [{ ...hops[0], title: "Check grant", request: { body: { grant: "limited" } }, response: { body: { allowed: true } } }];
    render(<FlowView hops={calls} shown={calls} controls={controls()} JsonView={JsonView} />);
    fireEvent.click(screen.getByRole("button", { name: "Agent: show details" }));
    expect(await screen.findByTestId("dk-passport-sent")).toHaveTextContent("Sent · 1");
    expect(screen.getByTestId("dk-passport-sent")).toHaveTextContent("Check grant");
    fireEvent.click(await screen.findByRole("button", { name: "Check grant" }));
    expect(await screen.findByTestId("flow-json-Request")).toHaveTextContent("limited");
  });
  it("keeps one actor when a new hop starts and uses the layout's own fit control after reset", () => {
    const { rerender } = render(<FlowView hops={hops} shown={hops} controls={controls()} />);
    const agent = document.querySelector('[data-testid="tp-node-agent"]');
    const next = [...hops, { n: 2, from: "gateway", to: "api", verdict: "ok", title: "Issue the refund" }];
    rerender(<FlowView hops={next} shown={next} controls={controls()} />);
    expect(document.querySelector('[data-testid="tp-node-agent"]')).toBe(agent);
    const move = nodeEvents.at(-1);
    const agentStyle = () => document.querySelector('[data-testid="tp-node-agent"]').closest('[class*="react-flow__node"]').style.transform;
    act(() => move.onNodesChange([{ id: "agent", type: "position", dragging: true, position: { x: 345, y: 67 } }]));
    act(() => move.onNodesChange([{ id: "agent", type: "position", dragging: false, position: { x: 345, y: 67 } }]));
    expect(agentStyle()).toContain("translate(345px,67px)");
    rerender(<FlowView hops={next} shown={next} controls={controls()} />);
    expect(agentStyle()).toContain("translate(345px,67px)");
    fireEvent.click(screen.getByRole("button", { name: "Reset positions" }));
    expect(agentStyle()).not.toContain("translate(345px,67px)");
    expect(document.querySelector(".react-flow__controls-fitview")).toBeTruthy();
  });
  it("adds a newly revealed actor without moving a dragged one", () => {
    const { rerender } = render(<FlowView hops={hops} shown={hops} controls={controls()} />);
    const move = nodeEvents.at(-1);
    const styles = () => [...document.querySelectorAll('[data-testid^="tp-node-"]')].map((node) => [node.dataset.testid, node.closest('[class*="react-flow__node"]').style.transform]);
    act(() => move.onNodesChange([{ id: "agent", type: "position", dragging: true, position: { x: 345, y: 67 } }]));
    act(() => move.onNodesChange([{ id: "agent", type: "position", dragging: false, position: { x: 345, y: 67 } }]));
    const next = [...hops, { n: 3, from: "agent", to: "api", verdict: "ok", title: "Call the API" }];
    rerender(<FlowView hops={next} shown={next} controls={controls()} />);
    expect(styles()).toContainEqual(["tp-node-agent", "translate(345px,67px)"]);
    expect(styles().map(([id]) => id)).toContain("tp-node-api");
  });
  it("reduced motion hides replay/play but preserves stepping", () => {
    render(<FlowControls {...controls()} reducedMotion />);
    expect(screen.queryByTestId("flow-replay")).toBeNull();
    expect(screen.queryByTestId("flow-play")).toBeNull();
    fireEvent.click(screen.getByTestId("flow-prev"));
    fireEvent.change(screen.getByLabelText("Flow speed"), { target: { value: "2" } });
    expect(screen.getByTestId("flow-count")).toHaveTextContent("Step 1 of 3");
  });
  it("maps 0.5/1/2 factors to the hook's milliseconds", () => {
    const c = controls();
    render(<FlowControls {...c} />);
    fireEvent.change(screen.getByLabelText("Flow speed"), { target: { value: "0.5" } });
    expect(c.setSpeed).toHaveBeenCalledWith(1300);
    fireEvent.change(screen.getByLabelText("Flow speed"), { target: { value: "2" } });
    expect(c.setSpeed).toHaveBeenCalledWith(325);
    expect(factorOf(650)).toBe(1);
  });
});
