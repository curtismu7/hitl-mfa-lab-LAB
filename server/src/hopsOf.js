// hopsOf: map the lab's own mock hops (trace.js shape) to demo-hop/1 (shared/hop-detail/README.md).
// Same decisions, same text; nothing invented. The old `run.hops` field stays in the API response untouched.
import { readFileSync } from 'node:fs';
import { enrichHop, validateHop } from './vendor/hopDetail.mjs';

export const catalog = JSON.parse(readFileSync(new URL('./vendor/hop-catalog.json', import.meta.url), 'utf8'));

// Lab actor ids -> lane ids shared/evidence/lanes.js knows.
const ACTOR = { agent: 'agent', policy: 'authorize', human: 'hitl', approver: 'hitl', pingid: 'idp', idp: 'idp', transfer: 'mcp' };
// The lab's own actor for each lane, so catalog text with {from}/{to} names them (shared/hop-detail README, Rules). The idp lane is the
// approval channel here (PingID push, device MFA, CIBA), a product name, so it takes no article.
export const NAMES = Object.freeze({
  agent: 'refunds agent',
  authorize: 'transfer gate',
  hitl: 'approver',
  idp: { label: 'PingID', article: '' },
  mcp: 'refund tool',
});

// The hop where the run waits for a person: every beat the Agent run tab pauses on (consent, device MFA, the PingID push, the CIBA phone, the Privilege hold).
// Its verdict is "held" so the reveal stops there; once the human beat has answered (run.resolved) the same hop reads "ok" and the reveal carries on.
const isHold = (h) => h.label.includes('HITL_CONSENT') || h.label.startsWith('STEP_UP') || h.label.startsWith('PingID: a push') || h.label.startsWith('HELD:')
  || h.label.startsWith('Out-of-band approval') || h.label.includes('held for human approval');

// Decision + hop position -> a catalog kind. Same decisions, same text; nothing invented.
function kindFor(h, run) {
  const last = run.hops[run.hops.length - 1];
  if (h === last) return run.decision === 'DENY' ? 'verdict' : 'tool-call';
  if (h.label.startsWith('Gate evaluates')) return 'policy-check';
  if (h.label.startsWith('STEP_UP') || h.label.startsWith('PingID: a push')) return 'step-up';
  if (isHold(h)) return 'tool-held';
  if (h.label.startsWith('PingID confirms')) return 'hitl-receipt';
  if (h.label.startsWith('CIBA: bc-authorize')) return 'ciba-authorize';
  if (h.label.startsWith('Agent polls')) return 'ciba-poll';
  if (h.label.startsWith('The approver answers') || h.label.startsWith('The human completes')) return 'hitl-receipt';
  if (h.label.startsWith('DENY outranks')) return 'verdict';
  if (h.label.startsWith('Receipt presented')) return 'tool-dispatched';
  return 'tool-call';
}

// Standard criterion 22: the title a viewer reads is plain English. The catalog's title is the protocol name (a tool-call reads "tools/call"),
// so the lab sets its own from the hop's label. The method, path or function stays on the call line (the request).
const TITLES = [
  ['Agent attempts the transfer', 'Call the refund tool'],
  ['Gate evaluates', 'Ask the policy'],
  ['HITL_CONSENT', 'Wait for your approval'],
  ['HELD:', 'The AI Gateway holds the call'],
  ['PingID confirms', 'PingID confirms the approver'],
  ['PingID: a push', 'Send a PingID push'],
  ['The approver answers on the phone', 'The approver answers on the phone'],
  ['The approver answers the consent prompt', 'The approver approves'],
  ['Agent polls', 'Check for the answer'],
  ['CIBA: bc-authorize', 'Ask for approval on your phone'],
  ['Out-of-band approval', 'Wait for approval on your phone'],
  ['STEP_UP', 'Ask for device MFA'],
  ['The human completes device MFA', 'Complete device MFA'],
  ['DENY outranks', 'The policy refuses'],
  ['Receipt presented', 'Retry: the refund runs'],
];
// A label with no entry keeps its own words without a SHOUTED_PREFIX: (the test reads every label trace.js can emit).
const titleFor = (label) => (TITLES.find(([start]) => label.startsWith(start))?.[1]) || label.replace(/^[A-Z_]+:\s*/, '').replace(/^./, (c) => c.toUpperCase());

function verdictFor(h, run) {
  if (run.decision === 'DENY' && h === run.hops[run.hops.length - 1]) return 'deny';
  if (isHold(h)) return run.resolved ? 'ok' : 'held';
  return 'ok';
}

// Raw request/response text -> { text } objects for enrichHop's redactor. HITL's gate records the bare refusal line after `decision: DENY`;
// Console quotes its exact structured value, never a guessed policy explanation.
const asBody = (text, h, run) => ({ text: String(text ?? ''), ...(h && run?.decision === 'DENY' && h.label.startsWith('DENY outranks')
  ? { body: { reason: String(text ?? '').split(/\r?\n/)[1] } } : {}) });

export function hopsOf(run, { mode = 'mock' } = {}) {
  return run.hops.map((h) => ({ ...enrichHop(
    {
      n: h.n,
      kind: kindFor(h, run),
      label: h.label,
      from: ACTOR[h.from] ?? h.from,
      to: ACTOR[h.to] ?? h.to,
      verdict: verdictFor(h, run),
      mock: mode !== 'real',
      traceparent: h.traceparent,
      request: asBody(h.request),
      response: asBody(h.response, h, run),
    },
    catalog,
    {},
    { tokens: mode === 'mock' ? 'raw' : 'redact', names: NAMES },
  ), title: titleFor(h.label) }));
}
