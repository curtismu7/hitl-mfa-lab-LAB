// Story wiring (2026-11-30 fixes): the walk-through opens the Transfer gate tab, waits for the page to have DRAWN each run, announces one run per viewer action,
// and turns every page action video/take.py makes between two bubbles into a prompt step.
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen } from "@testing-library/react";
import { createHost, buildSteps, openGateTab } from "./storyWiring.js";
import { Hops } from "./components/PolicyGate.jsx";
import { STEPS } from "./storyScript.js";

const CAPTIONS = { steps: { sample_closing_lead: { text: "l" }, sample_closing_bullet: { text: "b" } } };
const fire = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));

beforeEach(() => { document.body.innerHTML = ""; window.location.hash = ""; });
afterEach(() => { vi.useRealTimers(); });

describe("waitForRun resolves only after the page has drawn the run (STORY-2)", () => {
  it("waits the settle time after the run ends", async () => {
    vi.useFakeTimers();
    const host = createHost({ settleMs: 400 });
    const m = host.mark();
    let done = null;
    host.waitForRun(m, 60000).then((r) => { done = r; });
    fire("hmlab:run-start"); fire("hmlab:run-end", { ok: true });
    await vi.advanceTimersByTimeAsync(399);
    expect(done).toBeNull();
    await vi.advanceTimersByTimeAsync(2);
    expect(done).toEqual({ ok: true });
    host.dispose();
  });

  it("a run that begins while the page settles (the retry after an approval) is waited for too", async () => {
    vi.useFakeTimers();
    const host = createHost({ settleMs: 400 });
    const m = host.mark();
    let done = null;
    host.waitForRun(m, 60000).then((r) => { done = r; });
    fire("hmlab:run-start"); fire("hmlab:run-end", { ok: true });   // the approver's decision
    await vi.advanceTimersByTimeAsync(100);
    fire("hmlab:run-start");                                         // the retry starts
    await vi.advanceTimersByTimeAsync(2000);                         // slow: past the first settle
    expect(done).toBeNull();
    fire("hmlab:run-end", { ok: true });
    await vi.advanceTimersByTimeAsync(399);
    expect(done).toBeNull();
    await vi.advanceTimersByTimeAsync(2);
    expect(done).toEqual({ ok: true });
    host.dispose();
  });

  it("an approval response faster than 400ms cannot finish before a slow retry starts (review reproduction)", async () => {
    vi.useFakeTimers();
    const host = createHost({ settleMs: 400 });
    const m = host.mark();
    let done = null;
    host.waitForRun(m, 60000).then((r) => { done = r; });
    const { workspaceFetch } = await import("./workspace.js");
    window.fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200 }) // decision response: retry has not begun
      .mockImplementationOnce(() => new Promise(() => {})); // slow retry response
    workspaceFetch("/api/consent/respond", { method: "POST", body: "{}" });
    await vi.advanceTimersByTimeAsync(100);
    workspaceFetch("/api/transfer", { method: "POST", body: "{}", headers: { "X-Hmlab-Retry": "1" } }); // invoked but still unanswered at the old 400ms cutoff
    await vi.advanceTimersByTimeAsync(350);
    expect(done).toBeNull();
    expect(host.runInFlight()).toBe(true);
    expect(done).toBeNull();
    host.dispose();
  });

  it("a failed run or a Reset still resolves at once, with its reason", async () => {
    vi.useFakeTimers();
    const host = createHost({ settleMs: 400 });
    let done = null;
    host.waitForRun(host.mark(), 60000).then((r) => { done = r; });
    fire("hmlab:reset");
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toMatchObject({ ok: false });
    host.dispose();
  });
});

describe("one viewer action announces one run (STORY-2)", () => {
  it("start fires on invocation and end fires exactly once for success or rejection", async () => {
    const { workspaceFetch } = await import("./workspace.js");
    for (const reject of [false, true]) {
      const events = [];
      const host = createHost({ settleMs: 0 });
      host.onRun(() => events.push(`${host.runInFlight() ? "busy" : "idle"}:${host.mark().ends}`));
      window.fetch = vi.fn(() => (reject ? Promise.reject(new Error("offline")) : Promise.resolve({ ok: true, status: 200 })));
      const pending = workspaceFetch("/api/transfer", { method: "POST", body: "{}" });
      expect(host.mark()).toMatchObject({ starts: 1, ends: 0 });
      await pending.catch(() => {});
      await Promise.resolve();
      expect(host.mark()).toMatchObject({ starts: 1, ends: 1 });
      expect(host.runInFlight()).toBe(false);
      host.reset();
      expect(host.runHops()).toEqual([]);
      expect(host.mark()).toEqual({ starts: 0, ends: 0 });
      fire("hmlab:run-end", { ok: true }); // a later sibling answer cannot reopen the proof
      expect(host.runHops()).toEqual([]);
      expect(host.runInFlight()).toBe(false);
      await Promise.resolve();
      expect(host.mark().ends).toBe(1);
      host.dispose();
    }
  });


  it("the scenario's setup write (POST /api/policy) is a step for the run record but not a run", async () => {
    const { setPolicy } = await import("./api.js");
    const events = [];
    const on = (n) => window.addEventListener(n, () => events.push(n));
    ["hmlab:run-start", "hmlab:run-end", "hmlab-step"].forEach(on);
    window.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ bands: {} }) });
    await setPolicy({ bands: {} });
    await new Promise((r) => setTimeout(r, 0));
    expect(events.filter((e) => e === "hmlab:run-start")).toHaveLength(0);
    expect(events.filter((e) => e === "hmlab:run-end")).toHaveLength(0);
    expect(events.filter((e) => e === "hmlab-step")).toHaveLength(1);
  });
});

describe("the gate tab (STORY-1)", () => {
  it("switchTab sets the hash, and leaves a scenario hash on the gate tab alone", () => {
    const host = createHost();
    host.switchTab("gate");
    expect(window.location.hash).toBe("#gate");
    window.location.hash = "scenario-privilege-pingid";
    host.switchTab("gate");
    expect(window.location.hash).toBe("#scenario-privilege-pingid");
    host.dispose();
  });

  it("every step that points at the gate carries tab gate and buildSteps passes it on", () => {
    const gateTargets = STEPS.filter((s) => s.type === "bubble" && s.key !== "intro");
    for (const s of gateTargets) expect(s.tab, s.key).toBe("gate");
    const host = createHost();
    const built = buildSteps({ captions: CAPTIONS, host });
    for (const s of gateTargets) expect(built.find((b) => b.key === s.key).tab, s.key).toBe("gate");
    host.dispose();
  });

  it("openGateTab opens the tab and resolves when the first target is on the page; it never hangs when it is not", async () => {
    vi.useFakeTimers();
    let ready = null;
    openGateTab({ tries: 10, delayMs: 100 }).then((r) => { ready = r; });
    expect(window.location.hash).toBe("#gate");
    await vi.advanceTimersByTimeAsync(250);
    expect(ready).toBeNull();
    document.body.innerHTML = '<div data-testid="step-pick"></div>';
    await vi.advanceTimersByTimeAsync(150);
    expect(ready).toBe(true);
    document.body.innerHTML = "";
    let gaveUp = null;
    openGateTab({ tries: 3, delayMs: 100 }).then((r) => { gaveUp = r; });
    await vi.advanceTimersByTimeAsync(500);
    expect(gaveUp).toBe(false);
  });
});

describe("every page action take.py makes between two bubbles is a prompt step (STORY-3)", () => {
  const step = (k) => STEPS.find((s) => s.key === k);
  it("Approve in HITL Requests, Approve on the phone and the boundary call are presses, in Mock", () => {
    expect(step("instruction").prompt.press.selector).toBe("[data-testid=privilege-approve]");
    expect(step("approve").prompt.press.selector).toBe("[data-testid=pingid-approve]");
    expect(step("executed").prompt.press.selector).toBe("[data-testid=call-run]");
    for (const k of ["instruction", "approve", "executed"]) expect(step(k).prompt.modes, k).toEqual(["mock"]);
  });
  it("only the Mock phone boundary caption dismisses an open approval sheet through its own control", () => {
    const dismiss = vi.fn();
    const modalQuery = { querySelector: (s) => s === '[data-testid=privilege-modal]' ? { querySelectorAll: () => [{ textContent: 'Dismiss', disabled: false, click: dismiss }] } : null };
    const host = createHost({ doc: modalQuery });
    host.closeHeldSheet();
    expect(dismiss).toHaveBeenCalledOnce();
    for (const [mode, width, closes] of [['mock', 390, true], ['mock', 1440, false], ['real', 390, false]]) {
      const current = { ...host, mode: () => mode, closeHeldSheet: vi.fn() };
      const boundary = buildSteps({ captions: CAPTIONS, host: current, win: { innerWidth: width } }).find((s) => s.key === 'boundary');
      if (closes) { expect(boundary.before).toBe(current.closeHeldSheet); boundary.before(); expect(current.closeHeldSheet).toHaveBeenCalledOnce(); }
      else expect(boundary.before).toBeUndefined();
    }
    host.dispose();
  });

  it("the push bubble waits for the phone to appear", () => {
    expect(step("push").trigger).toBe("frame");
  });
  it("Real prompts only the gate's own call before its hold; its approval stays in the real console", () => {
    const real = buildSteps({ captions: CAPTIONS, host: { ...createHost(), mode: () => "real" } });
    const prompts = real.filter((s) => s.prompt).map((s) => s.prompt.press.selector);
    expect(prompts).toEqual(["[data-testid=real-call]"]);
    expect(step("pick").prompt.press.selector).toBe("[data-testid=step-pick] [data-scenario=privilege-pingid]");
    expect(real.find((s) => s.key === "pick").prompt.press.prepare).toEqual([{ press: "[data-testid=step-pick] [data-scenario=privilege-pingid]" }]);
    for (const k of ["instruction", "approve", "executed"]) expect(real.find((s) => s.key === k).prompt, k).toBeUndefined();
    const mock = buildSteps({ captions: CAPTIONS, host: createHost() });
    expect(mock.filter((s) => s.prompt).some((s) => s.prompt.press.selector === "[data-testid=real-call]")).toBe(false);
    expect(mock.find((s) => s.key === "pick").prompt.press.selector).toBe("[data-testid=step-pick] [data-scenario=privilege-pingid]");
    for (const k of ["instruction", "approve", "executed"]) expect(mock.find((s) => s.key === k).prompt, k).toBeTruthy();
  });

  it("Play selects the Real chip before pressing the gate's call", async () => {
    document.body.innerHTML = '<div data-testid="step-pick"><button data-scenario="privilege-pingid"></button></div><button data-testid="real-call"></button>';
    const selected = vi.fn(); const called = vi.fn();
    document.querySelector("[data-scenario=privilege-pingid]").addEventListener("click", selected);
    document.querySelector("[data-testid=real-call]").addEventListener("click", () => {
      called();
      fire("hmlab:run-start"); fire("hmlab:run-end", { ok: true });
    });
    const host = createHost({ mode: () => "real" });
    const pick = buildSteps({ captions: CAPTIONS, host }).find((s) => s.key === "pick");
    await host.send(pick);
    expect(selected).toHaveBeenCalledOnce();
    expect(called).toHaveBeenCalledOnce();
    expect(selected.mock.invocationCallOrder[0]).toBeLessThan(called.mock.invocationCallOrder[0]);
    host.dispose();
  });

  it("the boundary press opens the panel, enters 600, declares the Privilege step-up and presses Call", async () => {
    document.body.innerHTML = `<details data-testid="step-try"><summary>Try</summary>
      <input type="number" data-testid="call-amount" value="150" />
      <select data-testid="call-declared"><option value="">none</option><option value="privilege">privilege</option></select>
      <button data-testid="call-run">Call as the agent</button></details>`;
    const seen = [];
    const amount = document.querySelector("[data-testid=call-amount]");
    amount.addEventListener("input", () => seen.push(["amount", amount.value]));
    const sel = document.querySelector("[data-testid=call-declared]");
    sel.addEventListener("change", () => seen.push(["declared", sel.value]));
    document.querySelector("[data-testid=call-run]").addEventListener("click", () => seen.push(["click", `${amount.value}/${sel.value}/${document.querySelector("details").open}`]));
    const host = createHost();
    vi.useFakeTimers();
    const sent = host.send(step("executed"));
    let settled = false;
    void sent.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([["amount", "600"], ["declared", "privilege"], ["click", "600/privilege/true"]]);
    expect(settled).toBe(false);
    fire('hmlab:run-start'); fire('hmlab:run-end', { ok: true });
    await vi.advanceTimersByTimeAsync(401);
    expect(await sent).toEqual({ ok: true });
    expect(seen).toEqual([["amount", "600"], ["declared", "privilege"], ["click", "600/privilege/true"]]);
    host.dispose();
  });
});

describe("the live Story effects describe the gate walk (S5)", () => {
  it("the audit target is an inner label, not the full-width hop summary", () => {
    render(React.createElement(Hops, { traceId: "trace", hops: [{ n: 1, label: "Agent attempts", request: {}, response: {} }] }));
    expect(screen.getByText("1. Agent attempts")).toHaveClass("hop-label");
    const host = createHost();
    expect(buildSteps({ captions: CAPTIONS, host }).find((s) => s.key === "audit").target()).toHaveClass("hop-label");
    host.dispose();
  });

  it("proof reads the gate's own hops, hides after Reset and measures the shell header", async () => {
    document.body.innerHTML = '<header></header><div data-testid="hops"></div>';
    let detail = { hops: [{ id: "agent-policy", ran: true, decision: "refused", origin: "simulated" }] };
    const host = createHost();
    vi.spyOn(document.querySelector("header"), "getBoundingClientRect").mockReturnValue({ bottom: 64 });
    fire("hmlab:gate-proof", detail);
    expect(host.runHops()).toEqual(detail.hops);
    expect(host.headerBottom()).toBe(64);
    fire("hmlab-step");
    expect(host.runHops()).toEqual(detail.hops);
    host.reset();
    expect(host.runHops()).toEqual([]);
    expect(host.mark()).toEqual({ starts: 0, ends: 0 });
    fire("hmlab:run-end", { ok: true });
    expect(host.runHops()).toEqual([]); // a sibling answer cannot bring the previous run back
    fire("hmlab:gate-proof", detail);
    expect(host.runHops()).toEqual(detail.hops);
    fire("hmlab:run-start");
    expect(host.runHops()).toEqual([]);
    fire("hmlab:gate-proof", detail);
    fire("hmlab:run-end", { ok: true });
    await Promise.resolve();
    expect(host.runHops()).toEqual(detail.hops);
    fire("hmlab:gate-proof", { hops: [] });
    expect(host.runHops()).toEqual([]);
    detail = { hops: [] };
    fire("hmlab:gate-proof", detail);
    expect(host.runHops()).toEqual(detail.hops);
    fire("hmlab-reset");
    expect(host.runHops()).toEqual([]);
    host.dispose();
    fire("hmlab:gate-proof", { hops: [1] });
    expect(host.runHops()).toEqual([]);
  });

  it("the gate chapters are consecutive and selected bubbles use the live spotlight", () => {
    const words = STEPS.filter((s) => s.type === "bubble").map((s) => s.scene?.label);
    expect(words).toEqual(["Setup", "Setup", "Setup", "Setup", "Hold", "Action", "Action", "Action", "Decision", "Decision", "Decision", "Audit"]);
    expect(STEPS.filter((s) => s.spot).map((s) => s.key)).toEqual(["pick", "hold", "push", "retry", "boundary"]);
    // Point to the expanded hop's title beside the explanation, not its wide request pane.
    expect(STEPS.find((s) => s.key === "audit").target.selector).toBe("[data-testid=hops] .hop-label");
    expect(STEPS.find((s) => s.key === "audit").place).toBe("bl");
    const host = createHost({ doc: { querySelector: () => null } });
    const steps = buildSteps({ captions: CAPTIONS, host });
    for (const source of STEPS.filter((s) => s.spot)) expect(steps.find((s) => s.key === source.key).spot).toBe(true);
    host.dispose();
  });

  it("an empty proof event and an Agent-run step cannot restore stale hops", () => {
    document.body.innerHTML = '<div data-testid="hops"></div>';
    const host = createHost();
    fire("hmlab:gate-proof");
    expect(host.runHops()).toEqual([]);
    fire("hmlab:gate-proof", { hops: [{ id: "gate-1", ran: true, decision: null }] });
    expect(host.runHops()).toHaveLength(1);
    fire("hmlab-step", { hops: [{ id: "background", ran: false }] });
    expect(host.runHops()).toHaveLength(1);
    document.querySelector("[data-testid=hops]").remove();
    expect(host.runHops()).toEqual([]);
    host.dispose();
  });

  it("a missing gate leaves Story with an actionable error instead of presenting over the wrong tab", async () => {
    const { startStoryOnGate } = await import("./StoryRoot.jsx");
    const story = { start: vi.fn() };
    const pending = startStoryOnGate(story, { tries: 2, delayMs: 1 });
    await expect(pending).rejects.toThrow("Transfer gate did not open. Exit Story and try again.");
    expect(story.start).not.toHaveBeenCalled();
    const clean = vi.fn();
    await expect(startStoryOnGate(story, { shouldStart: () => false, reset: clean, tries: 1, delayMs: 1 })).rejects.toThrow("Transfer gate did not open");
    expect(clean).toHaveBeenCalledTimes(2); // ignore events before the tab switch and before the failed-start message
    expect(story.start).not.toHaveBeenCalled();
  });
});

describe("compact phone retains the existing push and approval beats with ordinary controls", () => {
  it("both widths preserve the original captions with no app-only caption composition", () => {
    for (const innerWidth of [390, 1440]) {
      const host = createHost();
      const built = buildSteps({ captions: CAPTIONS, host, win: { innerWidth } });
      for (const key of ["push", "approve"]) {
        expect(built.find((s) => s.key === key).sampleKey).toBe(`sample_${key}`);
        // The shared engine selects the Mock wording from this unchanged sampleKey.
        expect(built.find((s) => s.key === key).transform).toBeUndefined();
        expect(built.find((s) => s.key === key).actionTarget).toBeUndefined();
      }
      host.dispose();
    }
  });
});

describe("compact phone evidence targets (owner visual review)", () => {
  const cases = {
    hold: { selector: '[data-testid=privilege-queue]', desktop: '[data-testid=privilege-modal]', real: '[data-testid=gateway-trace] details.gw-ex' },
    push: { selector: '[data-testid=pingid-phone-screen] .phone__msg', desktop: '[data-testid=pingid-phone-screen]', real: '[data-testid=real-waiting]' },
    retry: { selector: '[data-testid=receipt]', desktop: '[data-testid=verdict]', real: '[data-testid=gateway-trace] details.gw-ex:last-of-type' },
    boundary: { selector: '[data-testid=block]', desktop: '[data-testid=verdict]', real: '[data-testid=verdict]' },
  };
  for (const key of Object.keys(cases)) {
    it(`${key} points at its narrated text, not a whole dialog or verdict card`, () => {
      const host = createHost();
      const source = STEPS.find((s) => s.key === key);
      expect(source.target).toEqual(cases[key]);
      expect(source.prefer).toBe("left");
      const built = buildSteps({ captions: CAPTIONS, host }).find((s) => s.key === key);
      const { selector, desktop, real = selector } = cases[key];
      const element = () => document.body.appendChild(document.createElement('div'));
      const elements = new Map([[selector, element()], [desktop, element()], [real, element()]]);
      const width = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390);
      const query = vi.spyOn(document, 'querySelector').mockImplementation((value) => elements.get(value) || null);
      try {
        expect(built.target()).toBe(elements.get(selector));
        width.mockReturnValue(1440);
        expect(built.target()).toBe(elements.get(desktop));
      } finally { width.mockRestore(); query.mockRestore(); }
      host.dispose();
    });
  }
});

describe("Real phone target preservation", () => {
  it("boundary points at its former verdict at both widths", () => {
    const host = { ...createHost(), mode: () => "real" };
    const built = buildSteps({ captions: CAPTIONS, host }).find((s) => s.key === "boundary");
    const verdict = document.body.appendChild(document.createElement("div"));
    const query = vi.spyOn(document, "querySelector").mockImplementation((selector) => selector === "[data-testid=verdict]" ? verdict : null);
    const width = vi.spyOn(window, "innerWidth", "get");
    try {
      for (const innerWidth of [390, 1440]) { width.mockReturnValue(innerWidth); expect(built.target()).toBe(verdict); }
    } finally { query.mockRestore(); width.mockRestore(); host.dispose(); }
  });
});

describe("partial compact target rendering", () => {
  it("never falls back to the intersecting desktop panel on a phone", () => {
    const host = createHost();
    const step = STEPS.find((s) => s.key === "hold");
    const built = buildSteps({ captions: CAPTIONS, host }).find((s) => s.key === "hold");
    const desktop = document.body.appendChild(document.createElement("div"));
    const width = vi.spyOn(window, "innerWidth", "get").mockReturnValue(390);
    const query = vi.spyOn(document, "querySelector").mockImplementation((selector) => selector === step.target.desktop ? desktop : null);
    try { expect(built.target()).toBeNull(); }
    finally { width.mockRestore(); query.mockRestore(); host.dispose(); }
  });
});

describe("the verdict bubble reads the heading, not the run-together text (STORY-7b)", () => {
  it("verdict1 shows the heading line only, then the receipt", () => {
    document.body.innerHTML = `<div data-testid="verdict"><strong class="verdict__word">PERMITTED — the policy allows this transfer; it executed</strong><p class="reason">amount-independent</p><p data-testid="receipt">Receipt <code>ins_1</code> presented — single-use.</p></div>`;
    const host = createHost();
    const built = buildSteps({ captions: CAPTIONS, host }).find((s) => s.key === "executed");
    const lines = built.lines();
    expect(lines[0]).toBe("PERMITTED — the policy allows this transfer; it executed");
    expect(lines[0]).not.toMatch(/amount-independent|Receipt/);
    expect(lines[1]).toMatch(/^receipt: Receipt/);
    host.dispose();
  });
});

// Criterion 28 (sweep): the shared ShellBar has no mode badge. The Story's first bubble and its "mode:" line point at the bar's Mock/Real
// segmented control and read the pressed button (video/take.py reads the same).
describe("the intro bubble points at the shared bar's Mode control", () => {
  it("targets mode-seg and reads its pressed button", () => {
    document.body.innerHTML = '<span data-testid="mode-seg"><button aria-pressed="false">Mock</button><button aria-pressed="true">Real</button></span>';
    const host = createHost();
    const intro = buildSteps({ captions: CAPTIONS, host }).find((s) => s.key === "intro");
    expect(document.querySelector(intro.target)).toBe(document.querySelector("[data-testid=mode-seg]"));
    expect(intro.lines()).toEqual(["mode: Real"]);
    host.dispose();
  });
});
