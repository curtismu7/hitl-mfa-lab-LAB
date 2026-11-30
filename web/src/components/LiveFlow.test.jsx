import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import LiveFlow from "./LiveFlow";

const pattern = { id: "t", title: "t", nodes: [{ id: "agent", label: "AI agent", x: 0, y: 0, kind: "actor" }, { id: "policy", label: "Gate", x: 300, y: 0, kind: "policy" }], steps: [] };
const trail = [{ from: "agent", to: "policy", label: "Agent attempts the transfer", say: "Agent attempts the transfer" }];
const run = { decision: "PERMIT", hops: [{ from: "agent", to: "policy", label: "Agent attempts the transfer" }] };
const reduceMotion = (on) => vi.spyOn(window, "matchMedia").mockImplementation((q) => ({ matches: on && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));

describe("LiveFlow Replay", () => {
  afterEach(() => vi.restoreAllMocks());
  it("offers Replay once a run is on screen", () => {
    if (!window.matchMedia) window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    reduceMotion(false);
    render(<LiveFlow pattern={pattern} trail={trail} run={run} resetSignal={0} />);
    expect(screen.getByTestId("flow-replay")).toBeEnabled();
  });
  it("hides Replay under reduced motion, where nothing animates", () => {
    if (!window.matchMedia) window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    reduceMotion(true);
    render(<LiveFlow pattern={pattern} trail={trail} run={run} resetSignal={0} />);
    expect(screen.queryByTestId("flow-replay")).toBeNull();
  });
});
