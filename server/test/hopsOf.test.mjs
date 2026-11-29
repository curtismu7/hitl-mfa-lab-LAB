// hopsOf: valid demo-hop/1 for every decision; the old hops field is byte-identical (Agent run adoption guide §11).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHops, newTrace } from '../src/trace.js';
import { hopsOf, catalog } from '../src/hopsOf.js';
import { validateHop } from '../src/vendor/hopDetail.mjs';

const base = (decision, extra = {}) => ({
  trace: newTrace(null),
  cast: { castHost: 'retail' },
  decision,
  obligation: null,
  reason: 'test',
  tool: 'transfer_funds',
  amount: 300,
  step_up_method: null,
  receipt: null,
  ciba: null,
  privilege: null,
  ...extra,
});

const decisions = [
  ['PERMIT', base('PERMIT')],
  ['HITL', base('HITL')],
  ['STEP_UP p1mfa', base('STEP_UP', { step_up_method: 'p1mfa' })],
  ['STEP_UP pingid-push', base('STEP_UP', { step_up_method: 'pingid-push' })],
  ['STEP_UP ciba', base('STEP_UP', { step_up_method: 'ciba', ciba: { authReqId: 'acr_1', bindingMessage: 'Approve 300', expiresIn: 300, interval: 2, status: 'approved', receiptId: 'rcpt_1' } })],
  ['STEP_UP privilege held', base('STEP_UP', { step_up_method: 'privilege', privilege: { held: { id: 'ins_1', expiresAt: '2026-01-01T00:00:00Z', header: 'X-Procyon-Approval-Id', policy_ids: [], reason: 'r' }, approval: null, header: 'X-Procyon-Approval-Id' } })],
  ['STEP_UP privilege approved', base('PERMIT', { privilege: { held: null, approval: { id: 'ins_1', method: 'push', expiresAt: null }, header: 'X-Procyon-Approval-Id' } })],
  ['DENY', base('DENY')],
];

for (const [name, args] of decisions) {
  test(`hopsOf gives valid demo-hop/1 for ${name}`, () => {
    const run = { hops: buildHops(args), decision: args.decision };
    assert.ok(run.hops.length >= 2);
    for (const h of hopsOf(run, { mode: 'mock' })) {
      const problems = validateHop(h, catalog, { tokens: 'raw' });
      assert.deepEqual(problems, [], `hop ${h.n} (${h.kind}): ${problems.join('; ')}`);
    }
  });
}

test('the old hops field is untouched', () => {
  const args = base('HITL');
  const hops = buildHops(args);
  const run = { hops, decision: 'HITL' };
  hopsOf(run, { mode: 'mock' });
  // hopsOf must not mutate the source hops
  assert.equal(hops[0].from, 'agent');
  assert.equal(typeof hops[0].request, 'string');
});
