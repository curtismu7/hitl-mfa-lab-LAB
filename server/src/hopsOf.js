// hopsOf: map the lab's own mock hops (trace.js shape) to demo-hop/1 (shared/hop-detail/README.md).
// Same decisions, same text; nothing invented. The old `run.hops` field stays in the API response untouched.
import { readFileSync } from 'node:fs';
import { enrichHop, validateHop } from './vendor/hopDetail.mjs';

export const catalog = JSON.parse(readFileSync(new URL('./vendor/hop-catalog.json', import.meta.url), 'utf8'));

// Lab actor ids -> lane ids shared/evidence/lanes.js knows.
const ACTOR = { agent: 'agent', policy: 'authorize', human: 'hitl', approver: 'hitl', pingid: 'idp', idp: 'idp', transfer: 'mcp' };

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

function verdictFor(h, run) {
  if (run.decision === 'DENY' && h === run.hops[run.hops.length - 1]) return 'deny';
  if (isHold(h)) return run.resolved ? 'ok' : 'held';
  return 'ok';
}

// Raw request/response text -> { text } objects for enrichHop's redactor.
const asBody = (text) => ({ text: String(text ?? '') });

export function hopsOf(run, { mode = 'mock' } = {}) {
  return run.hops.map((h) => enrichHop(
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
      response: asBody(h.response),
    },
    catalog,
    {},
    { tokens: mode === 'mock' ? 'raw' : 'redact' },
  ));
}
