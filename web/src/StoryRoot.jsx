import React, { useEffect, useRef, useState } from "react";
import { createOverlay } from "./story/overlay.js";
import { createStory } from "./story/engine.js";
import StoryBar from "./story/StoryBar.jsx";
import { createHost, buildSteps, openGateTab } from "./storyWiring.js";

// Story mode, loaded only when the viewer turns Story on (the shell lazy-loads this file, so Demo mode never pays for it). It fetches the wording, builds
// the engine from the script and the page host, starts the walk-through, and tears everything down when it is switched off. A Mock/Real switch reloads the
// page (the lab's own contract), so there is no mid-story mode change to handle.

const storage = () => { try { return window.localStorage; } catch { return null; } };

/** A failed tab switch must not look like a Story running over an empty page. The error bar supplies the only safe exit. */
export async function startStoryOnGate(story, options = {}) {
  const { shouldStart = () => true, reset = () => {}, ...openOptions } = options;
  // The sibling Agent run may have a write in flight. It must not look like
  // this Story's run, so ignore all page events until the gate is ready.
  reset();
  try {
    if (!(await openGateTab(openOptions))) throw new Error("Transfer gate did not open. Exit Story and try again.");
    reset();
    if (shouldStart()) story.start();
  } catch (error) { reset(); throw error; }
}

export default function StoryRoot({ mode, onExit, prefix = "hmlab" }) {
  const [story, setStory] = useState(null);
  const [error, setError] = useState("");
  const hostRef = useRef(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    let live = true;
    let parts = null;
    document.documentElement.classList.add("story-on");
    fetch("/api/story", { headers: { Accept: "application/json" } })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
        return body;
      })
      .then((captions) => {
        if (!live) return;
        const host = createHost({ mode: () => modeRef.current });
        const overlay = createOverlay();
        const s = createStory({ steps: buildSteps({ captions, host }), captions, overlay, host, store: storage(), prefix });
        let wasActive = false;
        s.subscribe((st) => { if (wasActive && !st.active && live) onExit(); wasActive = st.active; });
        const gate = document.querySelector('[data-testid=hops]');
        if (gate) host.reset();
        hostRef.current = host;
        parts = { host, overlay, s };
        setStory(s);
      })
      .catch((e) => { if (live) setError(e.message || "The Story wording could not be loaded."); });
    return () => {
      live = false;
      document.documentElement.classList.remove("story-on");
      if (parts) {   // exit first: it clears the overlay; then everything is released
        const { s, host, overlay } = parts;
        s.exit().finally(() => { s.destroy(); host.dispose(); overlay.destroy(); });
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- one story per time Story is switched on

  // The lab opens on Agent run, but the walk-through points at the Transfer gate: open that tab and wait for its first target before the first step.
  const started = useRef(false);
  const gone = useRef(false);   // Exit pressed (or the page left) while the tab was opening: do not start a story that was torn down
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  useEffect(() => {
    if (!story || started.current) return;
    started.current = true;
    startStoryOnGate(story, { shouldStart: () => !gone.current, reset: () => hostRef.current?.reset() })
      .catch((e) => { if (!gone.current) setError(e.message || "Story could not open the Transfer gate."); });
  }, [story]);

  if (error) {
    return (
      <div className="story-bar" role="alert" data-testid="story-error">
        <span className="story-msg">Story could not start: {error}</span>
        {/* ui-pattern: allow P9 Story error-fallback chrome: the Exit button is the only escape from a failed Story, never a page primary (shared/story run, owner 2026-11-24) */}
        <button type="button" onClick={onExit}>Exit</button>
      </div>
    );
  }
  return story ? <StoryBar story={story} mock={mode === "mock"} /> : null;
}
