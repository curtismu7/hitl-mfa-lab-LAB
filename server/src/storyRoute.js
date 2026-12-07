import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE } from '../../web/src/site.js';
import { storyPromptOf, storyOutcomeOf } from '../../web/src/storyPrompts.js';
import { buildStory } from './story.js';
import { loadCast } from './cast.js';
import { classifyObligations, evaluateAmountPolicy } from './policy.js';
import { buildHops, newTrace, resolvedHops } from './trace.js';
import { hopsOf } from './hopsOf.js';
import { parseOverrides } from './story/captions.js';
import { buildAutoStory, toApi } from './story/autoScript.js';

// Auto Story (shared/story/README.md): the walk and its words come from the same site data, prompts, policy
// decisions and demo hops the lab itself uses. video/captions.md is deliberately untouched: it documents the
// published older video. Only these few word overrides are read at run time; Story never calls a Real gateway.
export const CAPTIONS_PATH = fileURLToPath(new URL('../../video/captions.md', import.meta.url));
export const OVERRIDES_PATH = fileURLToPath(new URL('../../story/captions.md', import.meta.url));

const AUTO_SITE = { story: SITE.story };

// Same visitor wording as web/src/AgentRunTab.promptOf. The tags choose the walk; the generated run decides its verdict.
export function storyPrompts(scenarios) {
  return (Array.isArray(scenarios) ? scenarios : []).map((sc) => {
    return { id: sc.id, text: storyPromptOf(sc), outcome: storyOutcomeOf(sc) };
  });
}

// Run one prompt through evaluateAmountPolicy and buildHops/resolvedHops, exactly as /api/transfer does. There is no
// HTTP request, store mutation, upstream client or clock-dependent challenge here. An approved held run is assembled
// by resolvedHops so the evidence retains the hold, the human answer and the one transfer that followed it.
function mockRun(sc, cast) {
  const amount = Number(sc.call.amount); const tool = sc.call.tool; const declaredStepUp = sc.declaredStepUp || null;
  const result = evaluateAmountPolicy({ amount, declaredStepUp });
  const obligation = result.obligation;
  const flags = obligation ? classifyObligations([obligation]) : { stepUpRequired: false, consentRequired: false };
  const trace = newTrace(); const issued = [];
  const spanLog = { ...trace, span: () => { const id = trace.span(); issued.push(id); return id; } };
  const privilege = declaredStepUp === 'privilege' ? { held: { id: 'story-hold', expiresAt: null }, header: 'X-Procyon-Approval-Id', policyId: 'story-policy', reason: 'Human approval required' } : null;
  const receipt = result.decision === 'HITL' || result.decision === 'STEP_UP' ? 'story-approved-once' : null;
  const args = { trace: spanLog, cast, decision: result.decision, obligation, reason: result.reason, tool, amount, step_up_method: declaredStepUp || obligation?.step_up_method, receipt, ciba: declaredStepUp === 'ciba' ? { status: 'pending' } : null, privilege };
  const held = buildHops(args);
  if (result.decision !== 'HITL' && result.decision !== 'STEP_UP') return hopsOf({ hops: held, decision: result.decision }, { mode: 'mock' });
  const approvedPrivilege = privilege ? { ...privilege, approval: { id: 'story-hold', method: 'push' } } : null;
  const finalArgs = { ...args, decision: 'PERMIT', privilege: approvedPrivilege, ciba: declaredStepUp === 'ciba' ? { status: 'approved', receiptId: 'story-approved-once' } : null };
  const executed = buildHops(finalArgs);
  const resolved = resolvedHops(args, result.decision, executed, issued);
  return hopsOf({ hops: resolved, decision: 'PERMIT', resolved: flags.stepUpRequired || flags.consentRequired }, { mode: 'mock' });
}

export const mockStoryRuns = (scenarios, cast) => {
  const tagged = storyPrompts(scenarios);
  const chosen = ['allowed', 'held', 'refused'].map((kind) => tagged.find((p) => p.outcome === kind)).filter(Boolean);
  return chosen.map((p) => mockRun(scenarios.find((sc) => sc.id === p.id), cast));
};

/** GET /api/story: generated Mock evidence plus words-only overrides and the exact override-file hash. */
export function storyResponse({ path = OVERRIDES_PATH, scenarios = null, cast = null, configFile = '/nonexistent/customer.config.json', vertical = 'airlines', site = AUTO_SITE } = {}) {
  try {
    const who = cast || loadCast(configFile, vertical);
    const sc = scenarios || buildStory(who).scenarios;
    const bytes = readFileSync(path);
    const overrides = parseOverrides(bytes.toString('utf8'));
    const sourceSha256 = createHash('sha256').update(bytes).digest('hex');
    const built = buildAutoStory({ site, prompts: storyPrompts(sc), runs: mockStoryRuns(sc, who), mode: 'mock', overrides });
    return { status: 200, body: { ...toApi(built, overrides), sourceSha256 } };
  } catch (e) {
    if (e instanceof Error && e.name === 'CaptionsError') return { status: 500, body: { error: `Story overrides could not be read: ${e.message}` } };
    console.error('story: overrides could not be generated:', e instanceof Error ? e.message : e);
    return { status: 500, body: { error: 'Story could not be generated: the override file is missing or unreadable.' } };
  }
}
