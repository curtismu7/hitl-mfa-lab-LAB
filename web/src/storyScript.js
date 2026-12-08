// The Story script: one entry per caption key, in the order the recorded video walks the lab (video/take.py). Pure data, no DOM: the page wiring turns each
// entry into an engine step (a selector, a press prompt, a live line). The wording is in video/captions.md; test/story.test.js checks the two agree, and
// that the order, the numbered-bubble counts and the fixed holds equal take.py's.
//
//   target   a CSS selector | { selector } an element | { selector, desktop, real } small narrated text on a phone, larger region on desktop
//            A bubble whose target is not there is skipped.
//   press    the page's own button the viewer (or Play) presses: { selector, prepare? } (prepare: [{ open } | { fill, value } | { select, value } | { press }] done first)
//   realPrompt  the different prompt the same bubble uses in Real (one bubble and one caption in both modes)
//   tab      the page's tab the step lives on: the host opens it
//   prompt.modes  the modes the press applies to (default both)
//   modes    ['mock'] / ['real']: shown only in that mode. sampleKey: the Mock wording key.
//   lines    the name of a live value the page reads for the bubble's fact lines (the page wiring)
// Hold times for Play for me are not here: they come from the wording and the shared hold.js (the video's own formulas), except `fixedSecs`.

const REAL_STEP = 'privilege-pingid';   // the PRIVILEGE scenario chip, the one the video walks

export const STEPS = [
  { key: 'intro', type: 'bubble', trigger: 'load', target: '[data-testid=mode-seg]', prefer: 'below', lines: 'mode1', sampleKey: 'sample_intro' },

  // The gate steps all live on the Transfer gate tab (the lab's default tab is Agent run): `tab` makes the engine open it (the host sets the hash), and StoryRoot opens
  // it before the first step. Every page action video/take.py makes between two bubbles is a prompt step here, so Next and Play for me never narrate a result the
  // page does not show. A prompt belongs to the step whose hold ends with the press: Play presses at the end of that bubble, then the next step waits for the run.
  // In Real the approval happens in the owner's own console, so `promptModes: ['mock']` keeps those presses to the Mock take.

  // the real take's prologue: two mock use cases on the page's own gate, shown in the film (and in a live Real Story walk) before the Privilege door
  { key: 'consent_video', tab: 'gate', type: 'bubble', trigger: 'load', target: '[data-testid=consent-modal]', prefer: 'left', modes: ['real'] },
  { key: 'mfa_video', tab: 'gate', type: 'bubble', trigger: 'load', target: '[data-testid=mfa-modal]', prefer: 'left', modes: ['real'] },
  { key: 'pick', tab: 'gate', type: 'bubble', trigger: 'frame', target: '[data-testid=step-pick]', prefer: 'below', lines: 'scenario', sampleKey: 'sample_pick',
    prompt: { press: { selector: `[data-testid=step-pick] [data-scenario=${REAL_STEP}]` } },
    // Selecting the Real chip is read-only. The gate's own call button supplies the run that hold waits for.
    // Real presses that button after selecting the chip; Mock keeps its chip-only prompt and neither adds a video bubble.
    realPrompt: { press: { selector: '[data-testid=real-call]', prepare: [{ press: `[data-testid=step-pick] [data-scenario=${REAL_STEP}]` }] } }, fixedSecs: null },
  { key: 'hold', tab: 'gate', type: 'bubble', trigger: 'run-done', target: { selector: '[data-testid=privilege-queue]', desktop: '[data-testid=privilege-modal]', real: '[data-testid=gateway-trace] details.gw-ex' }, prefer: 'left', lines: 'hold', sampleKey: 'sample_hold' },
  // take.py: after the instruction bubble it presses Approve in HITL Requests, which opens the PingID phone
  { key: 'instruction', tab: 'gate', type: 'bubble', trigger: 'run-done', target: { selector: '[data-testid=privilege-queue]', real: '[data-testid=real-approval]' }, prefer: 'left', lines: 'instructionId', sampleKey: 'sample_instruction',
    prompt: { press: { selector: '[data-testid=privilege-approve]' }, modes: ['mock'] } },
  { key: 'push', tab: 'gate', type: 'bubble', trigger: 'frame', target: { selector: '[data-testid=pingid-phone-screen] .phone__msg', desktop: '[data-testid=pingid-phone-screen]', real: '[data-testid=real-waiting]' }, prefer: 'left', lines: 'push', sampleKey: 'sample_push' },
  // take.py: it taps Approve on the mock phone after this bubble; the decision and the automatic retry are the two writes the next step waits for
  { key: 'approve', tab: 'gate', type: 'bubble', trigger: 'load', target: { selector: '[data-testid=pingid-phone-screen]', real: '[data-testid=real-waiting]' }, prefer: 'left', lines: 'approve', sampleKey: 'sample_approve',
    prompt: { press: { selector: '[data-testid=pingid-approve]' }, modes: ['mock'] } },
  { key: 'retry', tab: 'gate', type: 'bubble', trigger: 'run-done', target: { selector: '[data-testid=receipt]', desktop: '[data-testid=verdict]', real: '[data-testid=gateway-trace] details.gw-ex:last-of-type' }, prefer: 'left', lines: 'retryId', sampleKey: 'sample_retry' },
  // take.py: after the executed bubble it opens "try your own call", enters 600, declares the Privilege step-up and presses Call: the boundary run
  { key: 'executed', tab: 'gate', type: 'bubble', trigger: 'run-done', target: '[data-testid=verdict]', prefer: 'below', lines: 'verdict1', sampleKey: 'sample_executed',
    prompt: { press: { selector: '[data-testid=call-run]', prepare: [
      { open: '[data-testid=step-try]' },
      { fill: '[data-testid=call-amount]', value: '600' },
      { select: '[data-testid=call-declared]', value: 'privilege' },
    ] }, modes: ['mock'] } },
  { key: 'boundary', tab: 'gate', type: 'bubble', trigger: 'run-done', target: { selector: '[data-testid=block]', desktop: '[data-testid=verdict]', real: '[data-testid=verdict]' }, prefer: 'left', lines: 'boundary', sampleKey: 'sample_boundary' },
  { key: 'audit', tab: 'gate', type: 'bubble', trigger: 'load', target: { selector: '[data-testid=hops] .hop-label', real: '[data-testid=gateway-trace]' }, place: 'bl', sampleKey: 'sample_audit' },

  // the slides the video shows between the bubbles
  { key: 'real_vs_sim', type: 'slide', trigger: 'load' },
  { key: 'retry_rule', type: 'slide', trigger: 'load' },

  // ---- the end
  { key: 'closing', type: 'slide', trigger: 'load' },
];

// Add the live spotlight and chapter fields here, not in the vendored engine (shared/story live-effects S5).
const CHAPTERS = { setup: { key: 'setup', label: 'Setup' }, hold: { key: 'hold', label: 'Hold' }, action: { key: 'action', label: 'Action' }, decision: { key: 'decision', label: 'Decision' }, audit: { key: 'audit', label: 'Audit' } };
const EFFECTS = {
  intro: { scene: CHAPTERS.setup },
  consent_video: { scene: CHAPTERS.setup }, mfa_video: { scene: CHAPTERS.setup },
  pick: { scene: CHAPTERS.setup, spot: true }, hold: { scene: CHAPTERS.hold, spot: true },
  instruction: { scene: CHAPTERS.action }, push: { scene: CHAPTERS.action, spot: true }, approve: { scene: CHAPTERS.action },
  retry: { scene: CHAPTERS.decision, spot: true }, executed: { scene: CHAPTERS.decision }, boundary: { scene: CHAPTERS.decision, spot: true },
  audit: { scene: CHAPTERS.audit },
};
for (const step of STEPS) Object.assign(step, EFFECTS[step.key] || {});

// The sample take's first page: a slide a mode shows before the opening (rule 29: it carries the header too).
export const SAMPLE_NOTE = { key: 'sample_note', type: 'slide', trigger: 'load', modes: ['mock'], before: 'opening' };

// Mock wording the script uses that is not a step of its own: the closing slide's two replaced lines (the simulated run never claims a live one).
export const EXTRA_SAMPLE_KEYS = ['sample_closing_lead', 'sample_closing_bullet'];

export function scriptKeys() {
  const steps = STEPS.filter((s) => s.type === 'bubble').map((s) => s.key);
  // The engine shows the opening and closing slides by key 'opening'/'closing'; sample_note is a mode slide the script carries too.
  const slides = ['opening', 'closing', ...STEPS.filter((s) => s.type === 'slide').map((s) => s.key), SAMPLE_NOTE.key];
  return {
    steps, slides,
    sampleKeys: [...STEPS.map((s) => s.sampleKey).filter(Boolean), ...EXTRA_SAMPLE_KEYS],
  };
}
