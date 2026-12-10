// The generated Story's three Mock runs. These are pure previews of the policy and evidence,
// not Transfer requests: no workspace, receipt, challenge, run log or network call is touched.
import { DEFAULT_BANDS, evaluateAmountPolicy } from './policy.js';
import { buildHops, newTrace, resolvedHops } from './trace.js';
import { hopsOf, NAMES } from './hopsOf.js';

const WALK = [
  { id: 'permit-low-value', outcome: 'allowed' },
  { id: 'consent-hitl', outcome: 'held' },
  { id: 'deny-ceiling', outcome: 'refused' },
];

export function storyPrompts(scenarios) {
  return WALK.flatMap(({ id, outcome }) => {
    const sc = scenarios.find((s) => s.id === id);
    return sc ? [{ id, text: `Refund $${Number(sc.call.amount).toLocaleString('en-US')}`, outcome }] : [];
  });
}

const deterministicRandom = () => {
  let n = 0;
  return (size) => Buffer.alloc(size, ++n);
};

function mockRun(sc, cast, bands, rand) {
  const { tool, amount } = sc.call;
  const declaredStepUp = sc.declaredStepUp || null;
  const result = evaluateAmountPolicy({ amount, bands, declaredStepUp });
  const trace = newTrace(undefined, rand);
  const approved = result.decision === 'HITL';
  const decision = approved ? 'PERMIT' : result.decision;
  const receipt = approved ? 'hitl-receipt-story' : null;
  const issued = [];
  const spanLog = { ...trace, span: () => { const id = trace.span(); issued.push(id); return id; } };
  const args = { trace: spanLog, cast, decision, obligation: result.obligation, reason: result.reason, tool, amount, step_up_method: declaredStepUp || result.obligation?.step_up_method, receipt, ciba: null, privilege: null };
  const hops = buildHops(args);
  return { hops: hopsOf({ hops: approved ? resolvedHops(args, result.decision, hops, issued) : hops, decision, resolved: approved }, { mode: 'mock' }), holdApproved: approved ? true : undefined };
}

export function storyRuns(scenarios, { cast, bands = DEFAULT_BANDS, rand = deterministicRandom() } = {}) {
  return storyPrompts(scenarios).map(({ id }) => mockRun(scenarios.find((s) => s.id === id), cast, bands, rand));
}

export function storySite(story) {
  return { story: { header: 'HITL MFA: agent refunds, and the human decisions that gate them', lead: story.intro } };
}

export { NAMES };
