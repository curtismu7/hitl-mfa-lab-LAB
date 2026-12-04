import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Background, BackgroundVariant, Controls, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import StepperBar from "../diagram-kit/controls/StepperBar.jsx";
import { useRunStepper } from "../diagram-kit/controls/useRunStepper.js";
import { REFIT_EVENT, useFitOnResize } from "../hooks/useFitOnResize";
import "./PatternDiagram.css";
import { ArrowNoLabel, EdgeLabels, FitOpen, Passport, PassportActions } from "../diagram-kit/DiagramKit.jsx";
import { boxPassport, sidePoint } from "../diagram-kit/diagramKit.js";
import "../diagram-kit/diagram-kit.css";
import { speedMs } from "../diagram-kit/controls/stepper.js";
import Json from "./JsonPane";
import ArrowAnimation from "./ArrowAnimation";

const FIT = { padding: 0.08 };
const HANDLES = [["t", Position.Top], ["b", Position.Bottom], ["l", Position.Left], ["r", Position.Right]];

function Box({ data }) {
  return (
    <div className={`pat-node pat-node--${data.kind}${data.on ? " pat-node--on" : ""}${data.passport ? " dk-open" : ""}`} data-testid={`pat-node-${data.id}`}>
      {HANDLES.map(([k, pos]) => (
        <span key={k}>
          <Handle id={`s-${k}`} type="source" position={pos} className="pat-handle" />
          <Handle id={`t-${k}`} type="target" position={pos} className="pat-handle" />
        </span>
      ))}
      {data.label}
      {data.passport && <Passport p={data.passport} JsonView={Json} />}
    </div>
  );
}
const nodeTypes = { box: Box };

// The arrow draws the curve only: every label is drawn by EdgeLabels, above the boxes, placed clear of the other labels and the boxes.
const edgeTypes = { arrow: ArrowNoLabel };

// Steps that run along the same pair of boxes in opposite directions get opposite nudges (-16 and +16 px).
export function labelOffsets(steps) {
  return steps.map((s, i) => {
    if (steps.slice(0, i).some((o) => o.from === s.to && o.to === s.from)) return 16;
    return steps.slice(i + 1).some((o) => o.from === s.to && o.to === s.from) ? -16 : 0;
  });
}

// Pick the sides of the two boxes that face each other, so an arrow leaves toward its target.
function sides(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? ["r", "l"] : ["l", "r"]) : (dy > 0 ? ["b", "t"] : ["t", "b"]);
}

// Is another box sitting on the straight line between the two boxes of this arrow?
export function blockedBy(nodes, positions, s) {
  const p = positions[s.from], q = positions[s.to];
  if (!p || !q || p.x === q.x) return false;
  const [lo, hi] = p.x < q.x ? [p.x, q.x] : [q.x, p.x];
  return nodes.some((n) => {
    const o = positions[n.id];
    if (n.id === s.from || n.id === s.to || !o || o.x <= lo || o.x >= hi) return false;
    return Math.abs(o.y - (p.y + ((q.y - p.y) * (o.x - p.x)) / (q.x - p.x))) < 50;
  });
}

function Canvas({ pattern, graph, positions, onMove, stepper, open, setOpen, compact, replaySignal, runKey, cancelKey }) {
  const ref = useRef(null);
  useFitOnResize(ref, FIT);
  const active = stepper.step >= 0 ? pattern.steps[stepper.step] : null;
  const nodes = pattern.nodes.map((n) => ({
    id: n.id, type: "box", position: positions[n.id], draggable: true, zIndex: n.id === open ? 10 : undefined, // an expanded box sits above its neighbours
    data: { id: n.id, label: n.label, kind: n.kind, on: !!active && (active.from === n.id || active.to === n.id), passport: n.id === open ? boxPassport(graph, n.id) : null },
  }));
  const offs = labelOffsets(pattern.steps);
  const edges = pattern.steps.map((s, i) => {
    let [a, b] = sides(positions[s.from], positions[s.to]);
    // A reply along the same pair of boxes leaves from the side instead, so the two arrows and labels do not overlap.
    if (pattern.steps.slice(0, i).some((o) => o.from === s.to && o.to === s.from)) [a, b] = a === "l" || a === "r" ? ["b", "b"] : ["r", "r"];
    // Live view: an arrow whose straight line would run through another box goes round it (below), so it never reads as passing through that box.
    else if (compact && blockedBy(pattern.nodes, positions, s)) [a, b] = ["b", "b"];
    const cp = s.to === "rule";
    const now = stepper.step === i;
    const seen = stepper.step >= 0 && i <= stepper.step;
    return {
      id: `e${i}`, source: s.from, target: s.to, sourceHandle: `s-${a}`, targetHandle: `t-${b}`, type: "arrow",
      animated: now,
      className: `pat-edge${cp ? " pat-edge--cp" : ""}${now ? " pat-edge--now" : ""}${stepper.step >= 0 && !seen ? " pat-edge--dim" : ""}`,
      markerEnd: { type: MarkerType.ArrowClosed },
    };
  });
  // One label per arrow, in a layer above the boxes. A reply along the same pair of boxes starts a little above or below its partner (labelOffsets).
  const labels = pattern.steps.map((s, i) => ({
    id: `e${i}`, text: `${i + 1}. ${s.label}`, source: s.from, target: s.to, sourceHandle: edges[i].sourceHandle, targetHandle: edges[i].targetHandle,
    active: stepper.step === i, dim: stepper.step >= 0 && !(i <= stepper.step), prefer: offs[i],
  }));
  // What an expanded box can do: open the box at the far end of an arrow, close itself, and make a link that opens this page with the box expanded.
  const actions = useMemo(() => ({
    open: (id) => setOpen(id), close: () => setOpen(null),
    link: (id) => { const u = new URL(window.location.href); u.searchParams.set("box", id); return u.toString(); },
  }), [setOpen]);
  return (
    <div ref={ref} className="pat-canvas" data-testid="pattern-canvas" data-now-pulsing={pattern.pulsing ? "true" : undefined}>
      <PassportActions.Provider value={actions}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} fitView fitViewOptions={FIT} nodesConnectable={false} minZoom={0.3} zoomOnScroll={!compact} preventScrolling={!compact}
          onNodeClick={(_, n) => setOpen((o) => (o === n.id ? null : n.id))} onPaneClick={() => setOpen(null)}
          onNodeDragStop={(_, n) => onMove(n.id, n.position)} onNodeDrag={(_, n) => onMove(n.id, n.position)} proOptions={{ hideAttribution: true }}>
          <Background variant={BackgroundVariant.Dots} gap={18} />
          <Controls showInteractive={false} />
          <EdgeLabels items={labels} pointFor={(box, handle) => sidePoint(box, String(handle).split("-")[1])} fallback={{ w: 150, h: 56 }} />
          <FitOpen open={open} closePadding={FIT.padding} />
          <ArrowAnimation steps={pattern.steps} step={stepper.step} tone={pattern.tone} stepMs={speedMs(stepper.speed || "1")} replaySignal={replaySignal} runKey={runKey} cancelKey={cancelKey} hidePacket={!!open} />
        </ReactFlow>
      </PassportActions.Provider>
    </div>
  );
}

// liveStep (a number) puts the diagram in live mode: the caller drives which arrow is current (the Transfer gate tab draws the run as it happens),
// and the Simulate bar, title and notes are left to the caller. compact makes the canvas shorter. Without them nothing changes.
// Every arrow that appears (live run or Simulate) is drawn in with a packet travelling it (ArrowAnimation). replaySignal (a number the caller bumps) plays
// the arrows walked so far again; runKey (bumped for each new run) replays from the first arrow even when the new run walks the same arrows;
// pattern.tone ("ok" | "deny" | "wait") colours the newest arrow.
export default function PatternDiagram({ pattern, resetSignal = 0, liveStep = null, compact = false, replaySignal = 0, runKey = 0 }) {
  const initial = useMemo(() => Object.fromEntries(pattern.nodes.map((n) => [n.id, { x: n.x, y: n.y }])), [pattern]);
  const [positions, setPositions] = useState(initial);
  const reset = useCallback(() => { setCancelKey((k) => k + 1); setPositions(initial); setOpen(null); setTimeout(() => window.dispatchEvent(new Event(REFIT_EVENT)), 0); }, [initial]);
  const hopSteps = useMemo(() => pattern.steps.filter((s) => !s.ghost).map((s, i) => ({ ...s, n: i + 1, ...s.hop, kind: s.waiting ? "tool-held" : "tool-call", verdict: s.waiting ? "held" : "ok" })), [pattern.steps]);
  const walker = useRunStepper(hopSteps, null, reset);
  const live = liveStep !== null;
  const stepper = useMemo(() => (live ? { ...walker, step: liveStep, active: liveStep >= 0 } : walker), [live, liveStep, walker]);
  // The pattern as a graph (boxes and arrows) for the box details; a box's kind is its group. An arrow's hop (live runs only) is
  // the API call the expanded box shows: the run's raw request/response, as the server returned them.
  const graph = useMemo(() => ({
    nodes: pattern.nodes.map((n) => ({ id: n.id, label: n.label, group: n.kind })),
    edges: pattern.steps.map((st, i) => ({ id: `e${i}`, source: st.from, target: st.to, label: `${i + 1}. ${st.label}`, hop: st.hop ?? null })),
  }), [pattern]);
  const [open, setOpen] = useState(() => { const box = new URLSearchParams(window.location.search).get("box"); return box && pattern.nodes.some((n) => n.id === box) ? box : null; }); // a shared link's box
  const [cancelKey, setCancelKey] = useState(0); // Reset positions stops a running arrow animation
  const onMove = useCallback((id, p) => setPositions((cur) => ({ ...cur, [id]: { x: p.x, y: p.y } })), []);
  const step = stepper.step >= 0 ? pattern.steps[stepper.step] : null;
  // Reset restores box positions as well as the walkthrough and the view. The page-level Reset raises resetSignal.
  const seen = useRef(resetSignal);
  useEffect(() => { if (seen.current !== resetSignal) { seen.current = resetSignal; walker.reset(); } }, [resetSignal, walker.reset]);
  // Live and paused at a human beat: the current arrow pulses, so the diagram visibly says "waiting here, updating live".
  const pulsing = live && stepper.step >= 0 && !pattern.steps[stepper.step]?.ghost && !!pattern.steps[stepper.step]?.waiting;
  const drawn = useMemo(() => (pulsing ? { ...pattern, pulsing } : pattern), [pattern, pulsing]);
  return (
    <section className={`pat${compact ? " pat--compact" : ""}`} aria-label={pattern.title}>
      {!live && <h2 className="pat__title">{pattern.title}</h2>}
      {!live && <p className="intro">{pattern.intro}</p>}
      {!live && <StepperBar stepper={walker} live />}
      {live && <span hidden data-testid="diagram-pulsing">{pulsing ? "true" : "false"}</span>}
      {step && !live && (
        <article className="track__now" data-testid="pattern-now">
          <h3>Step {stepper.step + 1}: {step.label}</h3>
          <p>{step.say}</p>
        </article>
      )}
      <ReactFlowProvider>
        <Canvas pattern={drawn} graph={graph} positions={positions} onMove={onMove} stepper={stepper} open={open} setOpen={setOpen} compact={compact} replaySignal={replaySignal} runKey={runKey} cancelKey={cancelKey} />
      </ReactFlowProvider>
      {/* ui-pattern: allow P9 the shared StepperBar's go button is this view's red primary action (diagram-controls.css) */}
      {live ? <p className="keys">Drag any box. <button type="button" className="link" onClick={reset} data-testid="pattern-reset">Reset positions</button></p> : <p className="keys">Drag any box. Mock-issued token values; hosts are examples. Moved: {Object.keys(positions).filter((k) => positions[k].x !== initial[k].x || positions[k].y !== initial[k].y).length} box(es).</p>}
      {!live && <button type="button" className="link" onClick={reset} data-testid="pattern-reset">Reset positions</button>}
    </section>
  );
}
