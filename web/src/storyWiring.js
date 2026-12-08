// Story wiring: the lab's own glue between the shared Story engine (web/src/story/, vendored) and this page. It turns the script (storyScript.js) into
// engine steps and gives the engine a `host` that reads and drives the page: the run events, the press prompts, the live fact lines. It never edits the
// page's own markup; it clicks the page's own buttons with script-made events (isTrusted is false, so Play for me is not mistaken for the viewer's input).
//
// The page announces runs with hmlab:run-start and hmlab:run-end ({ ok }) — workspace.js fires them around every announced write (a scenario run,
// an agent call, a human beat, a viewer's real call). Quiet real retries are not new runs. ok is false only when the request itself failed; a DENY
// or a hold (428/403) completes as data, so it is a run that ended ok.

import { STEPS, SAMPLE_NOTE } from './storyScript.js';
import { WAIT_TIMEOUT_MS } from './story/engine.js';

// Set a form control the way the page's own React handlers hear it: the native setter, then the event a viewer's input fires.
function setValue(el, value, event, Ctor) {
  const set = Object.getOwnPropertyDescriptor(Ctor.prototype, 'value').set;
  set.call(el, value);
  el.dispatchEvent(new Event(event, { bubbles: true }));
}

/** Open the Transfer gate tab and wait for its first target (the lab opens on Agent run). Resolves true when the page shows it, false after about tries x delayMs. */
export async function openGateTab({ win = window, doc = document, tries = 40, delayMs = 100 } = {}) {
  if (win.location.hash !== '#gate' && !win.location.hash.startsWith('#scenario-')) win.location.hash = 'gate';
  for (let i = 0; i < tries; i += 1) {
    if (doc.querySelector('[data-testid=step-pick]')) return true;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return Boolean(doc.querySelector('[data-testid=step-pick]'));
}

const text = (el) => (el && el.textContent ? el.textContent.trim() : '');

/** The first sentence, never cut mid-word (the video's first_sentence). */
export function firstSentence(s, limit = 150) {
  let t = String(s || '').trim().split('\n')[0] || '';
  const cut = t.indexOf('. ');
  if (cut > 0) t = t.slice(0, cut + 1);
  if (t.length <= limit) return t;
  const head = t.slice(0, limit);
  const sp = head.lastIndexOf(' ');
  return `${sp > 0 ? head.slice(0, sp) : head}...`;
}

export function createHost({ win = window, doc = document, mode = () => 'mock', settleMs = 400 } = {}) {
  const runs = { starts: 0, ends: 0, lastOk: true };
  // The gate and Agent run are sibling tabs. Read evidence only from the gate Story is walking, using its explicit, minimal
  // proof publication. Ordinary workspace steps carry no such detail and cannot make another tab's hops appear as this one's.
  let gateHops = [];
  const waiters = new Set();
  const timers = new Set();
  const watchers = new Set();
  // The gate publishes after its own state render; run-start invalidates the preceding run synchronously. No guessed timer
  // can substitute for that publication: a second run with the same number of hops is still a new proof.
  const onProof = (e) => {
    if (!q('[data-testid=hops]')) return;
    gateHops = e.detail?.hops || [];
    watchers.forEach((f) => f());
  };
  const readHops = () => q('[data-testid=hops]') ? gateHops : [];
  const header = () => doc.querySelector('header');
  const onStart = () => { runs.starts += 1; gateHops = []; watchers.forEach((f) => f()); };
  const onEnd = (e) => {
    runs.ends += 1; runs.lastOk = e.detail ? e.detail.ok !== false : true;
    for (const w of [...waiters]) w(runs.lastOk);
  };
  // A Reset empties the page: a step waiting for a run is told so.
  const onReset = () => { gateHops = []; for (const w of [...waiters]) w(false, 'The page was reset. Press Next to carry on, or Exit.'); };
  win.addEventListener('hmlab:run-start', onStart);
  win.addEventListener('hmlab:run-end', onEnd);
  win.addEventListener('hmlab:reset', onReset);
  win.addEventListener('hmlab:gate-proof', onProof);

  const q = (sel) => doc.querySelector(sel);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const host = {
    reset() {
      runs.starts = 0; runs.ends = 0; runs.lastOk = true; gateHops = [];
      for (const w of [...waiters]) w(false, 'The Story restarted. Press Next to carry on, or Exit.');
      watchers.forEach((f) => f());
    },
    mode,
    query: q,
    runHops: readHops,
    headerBottom: () => header()?.getBoundingClientRect().bottom ?? 0,
    mark: () => ({ starts: runs.starts, ends: runs.ends }),
    runStarted: (m) => runs.starts > m.starts,
    runInFlight: () => runs.starts > runs.ends,
    onRun: (cb) => { watchers.add(cb); return () => watchers.delete(cb); },
    // A run ends when its fetch Response arrives, before the page has parsed and drawn it, and a viewer action can be two writes (the approver's decision, then
    // the automatic retry). So a finished run resolves only after settleMs with no run in flight: the page has drawn what the next bubble points at.
    waitForRun(m, timeoutMs) {
      return new Promise((resolve) => {
        let settle = null;
        const finish = (r) => { clearTimeout(t); clearTimeout(settle); timers.delete(t); timers.delete(settle); waiters.delete(check); resolve(r); };
        const done = (ok, reason) => {
          if (!ok) { finish({ ok: false, reason: reason || 'The run failed. Press Next to carry on, or Exit.' }); return; }
          clearTimeout(settle); timers.delete(settle);
          settle = setTimeout(() => { timers.delete(settle); if (runs.starts > runs.ends) return; finish({ ok: true }); }, settleMs);   // another run began meanwhile: its end calls check again
          timers.add(settle);
        };
        const check = (ok, reason) => { if (reason || runs.ends > m.ends) done(ok, reason); };
        const t = setTimeout(() => finish({ ok: false, reason: 'The run did not finish in time. Press Next to carry on, or Exit.' }), timeoutMs);
        timers.add(t);
        if (runs.ends > m.ends) { done(runs.lastOk); return; }
        waiters.add(check);
      });
    },
    prefill() { /* no free-text question in this lab: a prompt step points at the page's own button */ },
    async send(step) {
      const started = host.mark();
      const press = step.prompt?.press ?? step.press;
      if (!press) throw new Error('the step has no button to press');
      const sel = typeof press === 'string' ? press : press.selector;
      // The page may still be rendering what the press needs: wait for each element a moment.
      const find = async (selector) => {
        for (let i = 0; ; i += 1) {
          const el = q(selector);
          if (el && !el.disabled) return el;
          if (i >= 20) throw new Error('the button is not available');
          await sleep(100);
        }
      };
      // What take.py does by hand before the press (open the panel, enter a value, pick an option), with the events a viewer's own input fires.
      for (const a of (typeof press === 'object' && press.prepare) || []) {
        if (a.open) { const d = await find(a.open); d.open = true; }
        else if (a.press) (await find(a.press)).click();
        else if (a.fill) setValue(await find(a.fill), a.value, 'input', win.HTMLInputElement);
        else if (a.select) setValue(await find(a.select), a.value, 'change', win.HTMLSelectElement);
      }
      const button = await find(sel);
      if (step.key === 'pick' && mode() === 'real') {
        button.click();
        // The shared engine does not await a press. Real Play must not advance to run-done before the request starts.
        return host.waitForRun(started, WAIT_TIMEOUT_MS);
      }
      if (step.key !== 'executed' || mode() !== 'mock') { button.click(); return; }
      // Play may advance immediately after this action. Keep the promise until
      // the boundary call has drawn its held sheet; boundary.before dismisses it.
      button.click();
      return host.waitForRun(started, WAIT_TIMEOUT_MS);
    },
    // Play awaits async host presses before it advances into a new sheet.
    // One page with tabs: the tab is the hash. A scenario hash (#scenario-x) is already the gate tab.
    switchTab(tab) { const h = win.location.hash; if (tab && h !== `#${tab}` && !(tab === 'gate' && h.startsWith('#scenario-'))) win.location.hash = tab; },
    assetUrl: () => null,   // no screenshot ships; a slide is text-only
    dispose() { win.removeEventListener('hmlab:run-start', onStart); win.removeEventListener('hmlab:run-end', onEnd); win.removeEventListener('hmlab:reset', onReset); win.removeEventListener('hmlab:gate-proof', onProof); timers.forEach(clearTimeout); timers.clear(); waiters.clear(); watchers.clear(); },
    _sleep: sleep, _settleMs: settleMs,
    closeHeldSheet() {
      const dialog = q('[data-testid=privilege-modal]');
      const dismiss = [...(dialog?.querySelectorAll('button') || [])].find((b) => b.textContent.trim() === 'Dismiss');
      if (dismiss && !dismiss.disabled) dismiss.click();
    },
  };
  return host;
}

// ---- finding what a bubble points at
// A step's target is mode-dependent: the mock beat shows the Privilege modal / phone; the real path shows the gateway trace / waiting panel.
// A press's own highlighted target may differ (Real pick highlights the enabled call, not its read-only scenario chip).
function targetFor(doc, t, host, compact = false, win = window) {
  if (!t) return null;
  if (typeof t === 'string') return t;
  if (t.selector) {
    const real = t.real && host.mode() === 'real' ? t.real : null;
    return () => {
      const present = (el) => el?.isConnected === false ? null : el;
      const full = present(doc.querySelector(real || t.selector));
      // The viewport is known here, not in the script's pure data. A phone focuses
      // the fact being narrated; desktop and Real keep their existing panel target.
      if (compact && !real && t.desktop) {
        // A missing fact is not a licence to highlight the whole tall panel:
        // that reintroduces the collision. The engine skips an absent target.
        return win.innerWidth < 600 ? full : present(doc.querySelector(t.desktop));
      }
      return full;
    };
  }
  return null;
}

// ---- the live fact lines a bubble shows (what the video's take read from the page)
function linesFor(doc, step) {
  switch (step.lines) {
    case 'mode1': return () => ['mode: ' + (text(doc.querySelector('[data-testid=mode-seg] [aria-pressed=true]')) || 'Mock')];
    case 'scenario': return () => ['scenario: ' + ([...doc.querySelectorAll('[data-testid=step-pick] button')].find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent.trim() || 'privilege-pingid')];
    case 'hold': return () => ['403 · -32600 · pending_approval'];
    case 'instructionId': return () => { const code = doc.querySelector('[data-testid=privilege-queue] td code') || doc.querySelector('[data-testid=real-approval]'); const v = code ? (code.value || code.textContent).trim() : ''; return v ? ['instruction id: ' + v] : []; };
    case 'push': return () => ['the PingID push is on the approver\'s phone'];
    case 'approve': return () => ['tap Approve on the phone'];
    case 'retryId': return () => { const code = doc.querySelector('[data-testid=privilege-queue] td code') || doc.querySelector('[data-testid=real-approval]'); const v = code ? (code.value || code.textContent).trim() : ''; return v ? ['X-Procyon-Approval-Id: ' + v] : []; };
    case 'verdict1': return () => { const verdict = doc.querySelector('[data-testid=verdict]'); const v = firstSentence(text(verdict && verdict.querySelector('.verdict__word')) || text(verdict)); const receipt = text(doc.querySelector('[data-testid=receipt]')); return [v, ...(receipt ? ['receipt: ' + receipt.slice(0, 80)] : [])].filter(Boolean); };
    case 'boundary': return () => ['a higher call under the same approval: still held'];
    default: return undefined;
  }
}

// Steps left out of the walk-through. None now.
export const NOT_YET = [];

/** The script as engine steps. `captions` is /api/story; it supplies the Mock closing slide's replacement lines. */
export function buildSteps({ captions, host, doc = document, win = window, script = STEPS, sampleNote = SAMPLE_NOTE, notYet = NOT_YET }) {
  const all = sampleNote ? [sampleNote, ...script] : script;
  return all.filter((s) => !notYet.includes(s.key)).map((s) => {
    const step = { key: s.key, tab: s.tab, type: s.type, trigger: s.trigger, modes: s.modes, sampleKey: s.sampleKey, prefer: s.prefer, place: s.place, fixedSecs: s.fixedSecs, frameTimeoutMs: s.frameTimeoutMs, spot: s.spot, scene: s.scene };
    if (s.key === 'boundary' && host.mode() === 'mock' && win.innerWidth < 600 && typeof host.closeHeldSheet === 'function') step.before = host.closeHeldSheet;
    const prompt = host.mode() === 'real' && s.realPrompt ? s.realPrompt : s.prompt;
    if (prompt && (!prompt.modes || prompt.modes.includes(host.mode()))) step.prompt = prompt;
    if (s.type === 'bubble') {
      step.target = targetFor(doc, s.target, host, true, win);
      const lines = linesFor(doc, s);
      if (lines) step.lines = lines;
    }
    if (s.key === 'closing') {   // the simulated run never claims a live one: its two replaced lines come from the Mock wording
      step.transform = (slide, m) => (m === 'mock'
        ? { ...slide, lead: captions.steps.sample_closing_lead.text, colA: { ...slide.colA, lines: [captions.steps.sample_closing_bullet.text, ...slide.colA.lines.slice(1)] } }
        : slide);
    }
    return step;
  });
}
