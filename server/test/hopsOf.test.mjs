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

// Standard criterion 22 (owner 2026-12-02): every step title a viewer reads is plain English, never code. The catalog title for a
// tool-call is "tools/call", so the lab sets its own. Every label trace.js can emit is checked, so a new label without a title fails here.
import { readFileSync } from 'node:fs';
import { resolvedHops } from '../src/trace.js';
const looksLikeCode = (t) => /^(GET|POST|PUT|PATCH|DELETE)\b/.test(t) || /^[a-z]+\/[a-z]/i.test(t) || /\w\(/.test(t) || /[a-z]_[a-z]/.test(t) || /\b[A-Z]+_[A-Z]+\b/.test(t);
test('criterion 22: every hop of every decision has a plain-English title, not its kind', () => {
  const runs = decisions.map(([, args]) => ({ hops: buildHops(args), decision: args.decision }));
  for (const gate of ['HITL', 'STEP_UP']) {
    const args = base('PERMIT', { receipt: 'rcpt_1', step_up_method: gate === 'STEP_UP' ? 'p1mfa' : null });
    const executed = buildHops(args);
    runs.push({ hops: resolvedHops(args, gate, executed), decision: 'PERMIT', resolved: true });
  }
  for (const run of runs) for (const h of hopsOf(run, { mode: 'mock' })) {
    assert.ok(h.title && h.title !== h.kind, `hop ${h.n} (${h.kind}) has no title of its own: ${h.title}`);
    assert.ok(!looksLikeCode(h.title), `hop ${h.n} title looks like code: ${h.title}`);
  }
});
test('criterion 22: every label trace.js can emit maps to a plain title', () => {
  const labels = [...readFileSync(new URL('../src/trace.js', import.meta.url), 'utf8').matchAll(/label: '((?:[^'\\]|\\.)+)'/g)].map((m) => m[1].replace(/\\'/g, "'"));
  assert.ok(labels.length >= 15, `found ${labels.length} labels`);
  for (const label of labels) {
    const [h] = hopsOf({ hops: [{ n: 1, from: 'agent', to: 'policy', label, request: 'r', response: 's' }, { n: 2, from: 'policy', to: 'agent', label: 'x', request: 'r', response: 's' }], decision: 'PERMIT' }, { mode: 'mock' });
    assert.ok(!looksLikeCode(h.title), `${label} -> ${h.title}`);
    assert.notEqual(h.title, h.kind, `${label} -> ${h.title}`);
  }
});

// Catalog text names the lab's own actors (sweep handoff step b4; shared/hop-detail README, Rules): hopsOf passes NAMES for every
// lane it uses, so a catalog line with {from}/{to} reads "the refunds agent", never a lane label this lab does not have.
import { NAMES } from '../src/hopsOf.js';
import { enrichHop } from '../src/vendor/hopDetail.mjs';
test('b4: NAMES covers every lane hopsOf emits, and fills {from}/{to} with the lab\'s own actors', () => {
  const runs = decisions.map(([, args]) => ({ hops: buildHops(args), decision: args.decision }));
  const lanes = new Set(runs.flatMap((run) => hopsOf(run, { mode: 'mock' }).flatMap((h) => [h.from, h.to])));
  for (const lane of lanes) assert.ok(NAMES[lane], `lane ${lane} has no name`);
  const filled = enrichHop({ n: 1, kind: 'prompt', label: 'x', from: 'agent', to: 'authorize', verdict: 'ok' }, catalog, {}, { names: NAMES });
  const text = JSON.stringify([filled.title, filled.fact, filled.spec]);
  assert.doesNotMatch(text, /\{(from|to|From|To)\}/);
  assert.doesNotMatch(text, /the BFF|Mock IdP/);
  for (const run of runs) for (const h of hopsOf(run, { mode: 'mock' })) assert.doesNotMatch(JSON.stringify([h.fact, h.spec]), /\{(from|to|From|To)\}/, `hop ${h.n}`);
});
