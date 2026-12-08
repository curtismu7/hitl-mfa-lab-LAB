import { hopsOf } from './hopsOf.js';

const tracePart = (trace, which) => (which === 'request' ? trace?.request : trace?.response) || { text: which === 'request' ? 'no request recorded' : 'no response received' };
const amountOf = (verdict) => verdict?.trace?.request?.body?.params?.arguments?.amount ?? null;

// The browser gets the same redacted answer the server received, plus the lab's evidence mapping of exactly that answer.
// A gateway reply has no mock per-hop breakdown: one real call is one hop, except its observed hold is shown as a second hop.
export function realAnswerBody(verdict) {
  const amount = amountOf(verdict);
  const tool = verdict.tool || verdict.trace?.request?.body?.params?.name || null;
  const held = verdict.outcome === 'held';
  const base = { real: true, tool, amount, http: verdict.http || verdict.status || null, outcome: verdict.outcome || null, basis: verdict.basis || 'observed', ...(verdict.trace ? { trace: verdict.trace } : {}) };
  if (held) return { ...base, decision: 'STEP_UP', error: 'pending_approval', reason: 'the real AI Gateway held this call for human approval', ...(verdict.held ? { held: verdict.held } : {}), approval: { ...(verdict.held || {}), status: 'pending_approval' } };
  if (verdict.outcome === 'executed') return { ...base, decision: 'PERMIT', ...(verdict.approvalPresented ? { approval: { id: verdict.approvalPresented, status: 'used' } } : {}) };
  if (verdict.outcome === 'refused') return { ...base, decision: 'REFUSED', error: 'real_refused', reason: verdict.message || `the gateway refused the call (${verdict.http})` };
  return { ...base, outcome: 'unknown', decision: 'UNKNOWN', error: verdict.error || 'real_outcome_unknown', reason: verdict.message || `the gateway reply does not say whether the call ran (HTTP ${verdict.http || 'unknown'})` };
}

export function buildRealResponse(verdict) {
  const body = realAnswerBody(verdict);
  const trace = verdict.trace;
  const held = verdict.outcome === 'held';
  const first = { n: 1, from: 'agent', to: 'policy', label: held && !verdict.approvalPresented ? 'Agent attempts the transfer' : verdict.outcome === 'executed' ? 'The AI Gateway allows the call' : verdict.outcome === 'refused' ? 'The AI Gateway refuses the call' : 'The AI Gateway reply is inconclusive', traceparent: trace?.request?.headers?.traceparent || null, request: tracePart(trace, 'request'), response: tracePart(trace, 'response') };
  const hops = [first];
  if (held) hops.push({ n: 2, from: 'policy', to: 'approver', label: `HELD: the AI Gateway queues a human-approval request (${verdict.basis || 'observed'})`, traceparent: trace?.request?.headers?.traceparent || null, request: `The gateway's observed reply held this call; no local approval decision was made.\n${verdict.held?.instruction_id ? `instruction_id: ${verdict.held.instruction_id}` : ''}`, response: tracePart(trace, 'response') });
  const demoHops = hopsOf({ hops, decision: body.decision === 'REFUSED' || body.decision === 'UNKNOWN' ? 'DENY' : body.decision }, { mode: 'real' });
  // labels unknown to hopsOf still get truthful local verdicts; hopsOf determines held labels by its documented contract.
  if (verdict.outcome === 'refused') demoHops[demoHops.length - 1].verdict = 'deny';
  if (!held && verdict.outcome !== 'executed' && verdict.outcome !== 'refused') demoHops[demoHops.length - 1].verdict = 'error';
  return { ...body, demoHops };
}
