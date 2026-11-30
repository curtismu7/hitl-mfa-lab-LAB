import { useMemo, useState } from "react";
import PatternDiagram from "./PatternDiagram";
import { usePrefersReducedMotion } from "./ArrowAnimation";
import { diagramSteps, nowLine, toneOf } from "../liveFlow";

/** The run drawn on the lab's own diagram: the arrows walked so far are solid, the current one is bold, what comes next is dimmed.
 * Each new arrow is drawn in with a packet travelling it; Replay plays the run again. The diagram itself is unchanged: click a box for its details, drag, zoom. */
export default function LiveFlow({ pattern, trail, run, resetSignal, runKey = 0 }) {
  const [replay, setReplay] = useState(0);
  const reduce = usePrefersReducedMotion(); // nothing animates under reduced motion, so there is nothing to replay
  const { steps, current } = useMemo(() => diagramSteps(trail, run, pattern ? pattern.nodes.map((n) => n.id) : null), [trail, run, pattern]);
  const tone = toneOf(run);
  const drawn = useMemo(() => (pattern ? { ...pattern, steps, tone } : null), [pattern, steps, tone]);
  return (
    <>
      <p className="flow-now" role="status" aria-live="polite" data-testid="flow-now">{nowLine(run)}</p>
      {!reduce && <p className="flow-replay"><button type="button" data-testid="flow-replay" disabled={current < 0} onClick={() => setReplay((n) => n + 1)}>Replay the run</button></p>}
      {drawn ? <PatternDiagram pattern={drawn} resetSignal={resetSignal} liveStep={current} compact replaySignal={replay} runKey={runKey} /> : <p className="muted">Loading the diagram...</p>}
    </>
  );
}
