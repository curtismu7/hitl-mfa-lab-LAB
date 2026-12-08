import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRealResponse, realAnswerBody } from '../src/app.js';
import { validateHop } from '../src/vendor/hopDetail.mjs';
import { catalog } from '../src/hopsOf.js';

const trace = (status = 200) => ({ source: 'real', request: { method: 'POST', url: 'https://gw.example/door/mcp', headers: { authorization: 'Bearer <token, 39 characters, kept on the server>', 'x-procyon-approval-id:': 'ins_1', traceparent: `00-${'a'.repeat(32)}-${'b'.repeat(16)}-01` }, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { arguments: { amount: 120 } } } }, response: { status, headers: { 'content-type': 'application/json' }, body: { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'done' }] } } }, decisions: [], record: null });

function hopsFor(verdict) {
  const trace = { source: 'real', request: { method: 'POST', url: 'https://gw.example/door/mcp', headers: { authorization: 'Bearer <token, 39 characters, kept on the server>', 'x-procyon-approval-id': 'ins_1', traceparent: `00-${'a'.repeat(32)}-${'b'.repeat(16)}-01` }, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { arguments: { amount: 120 } } } }, response: { status: verdict.http || 200, headers: {}, body: {} }, decisions: [], record: null };
  return buildRealResponse({ ...verdict, tool: 'create_transfer', trace }).demoHops;
}

test('Real allowed, refused, held and unknown are observed demo-hop/1, never mock evidence', () => {
  for (const outcome of ['executed', 'refused', 'held', 'unknown']) {
    const verdict = { outcome, basis: 'observed', http: outcome === 'executed' ? 200 : 403, message: 'answer', held: { instruction_id: 'ins_1' } };
    const hops = hopsFor(verdict);
    assert.equal(hops.length, outcome === 'held' ? 2 : 1);
    assert.equal(hops[0].mock, false);
    assert.equal(hops[0].traceparent.split('-')[1], 'a'.repeat(32));
    assert.equal(JSON.stringify(hops).includes('Bearer <token'), false);
    for (const hop of hops) assert.deepEqual(validateHop(hop, catalog, { tokens: 'redact' }), []);
  }
  assert.equal(hopsFor({ outcome: 'refused', http: 403, message: 'no' }).at(-1).verdict, 'deny');
  assert.equal(hopsFor({ outcome: 'held', http: 403, held: { instruction_id: 'ins_1' } }).at(-1).verdict, 'held');
  assert.equal(hopsFor({ outcome: 'unknown', http: 200, message: 'unclear' }).at(-1).verdict, 'error');
});

test('Real reply and approval card are gated by served outcome and never claim execution for an upstream error', () => {
  const body = realAnswerBody({ outcome: 'held', http: 403, held: { instruction_id: 'ins_1' }, trace: trace(403) });
  assert.equal(body.error, 'pending_approval');
  assert.equal(body.decision, 'STEP_UP');
  assert.equal(body.approval.instruction_id, 'ins_1');
  assert.equal(realAnswerBody({ outcome: 'executed', http: 200, trace: trace() }).decision, 'PERMIT');
  const unknown = realAnswerBody({ error: 'upstream_unreachable', status: 502, trace: trace(502) });
  assert.equal(unknown.decision, 'UNKNOWN');
  assert.equal(unknown.outcome, 'unknown');
  assert.match(unknown.reason, /does not say whether the call ran/);
  assert.equal(typeof realAnswerBody({ error: 'upstream_unreachable' }).error, 'string');
});
