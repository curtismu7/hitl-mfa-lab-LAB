// The Agent run tab's evidence (demo-hop/1, `demoHops` on /api/transfer): every hold hop pauses the reveal (verdict "held"), and the retry after the human beat
// is the WHOLE path with the hold resolved, so the page's reveal hook (same run key) carries on after the hold instead of restarting or freezing.
// Owner decision (a): /api/transfer is the mock engine whatever the Mock | Real switch says, so its hops are always mock:true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helpers.js';

const BANDS = { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 };
let seq = 0;
const client = (url) => {
  const ws = `w-agentrun-${process.pid}-${(seq += 1)}`;
  const call = (path, body, headers = {}) => fetch(`${url}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', origin: new URL(url).origin, 'x-workspace': ws, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, body: await r.json() }));
  return { ws, call, ready: () => call('/api/policy', { bands: BANDS }) };
};
const heldIndexes = (hops) => hops.map((h, i) => (h.verdict === 'held' ? i : -1)).filter((i) => i >= 0);

// Each case: the first call, the human beat that clears it (through the lab's own endpoints, as the Transfer gate does), and the retry headers.
const CASES = {
  consent: {
    payload: { tool: 'create_transfer', amount: 300 },
    async beat(c, first) { await c.call('/api/consent/respond', { challengeId: first.body.challengeId, decision: 'approved' }); return {}; },
  },
  'mfa-step-up': {
    payload: { tool: 'create_transfer', amount: 600 },
    async beat(c) {
      const ch = await c.call('/api/mfa/challenge', { amount: 600 });
      await c.call('/api/mfa/verify', { challengeId: ch.body.challenge.id, otp: '123123' });
      return {};
    },
  },
  'pingid-push': {
    payload: { tool: 'create_transfer', amount: 150, step_up_method: 'pingid-push' },
    async beat(c) {
      const p = await c.call('/api/mfa/push', { amount: 150 });
      await c.call(`/api/mfa/push/${p.body.challenge.id}/respond`, { decision: 'approved' });
      await c.call(`/api/mfa/poll/${p.body.challenge.id}`); // the first poll after approval mints the credit
      return {};
    },
  },
  ciba: {
    payload: { tool: 'create_transfer', amount: 150, step_up_method: 'ciba' },
    async beat(c) {
      const a = await c.call('/api/ciba/bc-authorize', { amount: 150 });
      await c.call('/api/ciba/respond', { authReqId: a.body.auth_req_id, decision: 'approved' });
      return {};
    },
  },
  privilege: {
    payload: { tool: 'create_transfer', amount: 150, step_up_method: 'privilege' },
    async beat(c, first) {
      const id = first.body.approval.instruction_id;
      await c.call(`/api/privilege/hitl/${id}/decide`, { decision: 'approve', pingid: { method: 'push', result: 'approved' } });
      return { 'X-Procyon-Approval-Id': id };
    },
  },
};

for (const [name, spec] of Object.entries(CASES)) {
  test(`agent run holds: ${name} carries a held hop, and its retry is the whole path with the hold resolved`, async () => {
    await withServer(async (url) => {
      const c = client(url); await c.ready();
      const first = await c.call('/api/transfer', spec.payload);
      assert.ok([403, 428].includes(first.status), `held first (${first.status})`);
      const h1 = heldIndexes(first.body.demoHops);
      assert.equal(h1.length, 1, `exactly one hop pauses the reveal (verdicts: ${first.body.demoHops.map((h) => h.verdict)})`);
      assert.ok(!first.body.demoHops.some((h) => h.verdict === 'obligation'), 'no hold is left as an "obligation" the reveal would run past');
      const at = h1[0];

      // A retry that is held again (nothing was answered) keeps the same hold at the same place.
      const again = await c.call('/api/transfer', spec.payload, { 'X-Hmlab-Retry': '1' });
      assert.deepEqual(heldIndexes(again.body.demoHops), [at]);

      const headers = await spec.beat(c, first);
      const retryRes = await fetch(`${url}/api/transfer`, { method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(url).origin, 'x-workspace': c.ws, 'X-Hmlab-Retry': '1', ...headers }, body: JSON.stringify(spec.payload) });
      const retry = { status: retryRes.status, body: await retryRes.json() };
      const header = retryRes.headers.get('traceparent');
      assert.equal(retry.status, 200, `the retry executes (${retry.status} ${retry.body.error || ''})`);
      const hops = retry.body.demoHops;
      assert.deepEqual(heldIndexes(hops), [], 'the retry has no hold left, so the reveal resumes');
      assert.deepEqual(hops.slice(0, at + 1).map((h) => h.label), first.body.demoHops.slice(0, at + 1).map((h) => h.label), 'the hops already drawn keep their place and text');
      assert.ok(hops.length > at + 1, 'the retry adds hops after the hold');
      assert.match(hops[hops.length - 1].label, /^Receipt presented/);
      assert.deepEqual(hops.map((h) => h.n), hops.map((_, i) => i + 1), 'hops are numbered 1..N');
      assert.equal(hops[0].traceparent, header, 'the first hop carries the response header\'s traceparent');
      assert.equal(new Set(hops.map((h) => h.traceparent)).size, hops.length, 'every hop of the path has its own span id');
      if (name !== 'privilege') assert.match(hops[1].response.text, new RegExp(`decision: ${name === 'consent' ? 'HITL' : 'STEP_UP'}`), 'the gate hop still says what the gate decided before the human beat');
    });
  });
}

test('agent run: the CIBA hop that waits for the phone is a hold, so the run is never read as ALLOWED before the approval', async () => {
  await withServer(async (url) => {
    const c = client(url); await c.ready();
    const first = await c.call('/api/transfer', CASES.ciba.payload);
    assert.equal(first.body.error, 'ciba_required');
    const held = first.body.demoHops[heldIndexes(first.body.demoHops)[0]];
    assert.match(held.label, /Out-of-band approval/);
  });
});

test('agent run: /api/transfer hops are mock:true (the mock engine) even when the Mock | Real switch is on Real', async () => {
  const env = { STANDALONE_ENV: '/nonexistent/settings.env', HMLAB_REAL_URL: 'http://127.0.0.1:9/door/mcp', HMLAB_REAL_AGENT_KEY: 'agent-key-not-used-0123456789', HMLAB_REAL_TOOL: 'IndexMappingTool' };
  await withServer(async (url) => {
    const info = await (await fetch(`${url}/api/info`)).json();
    assert.equal(info.source, 'real', 'the lab starts in Real in this config');
    const c = client(url); await c.ready();
    const r = await c.call('/api/transfer', CASES.consent.payload);
    assert.ok(r.body.demoHops.length >= 3);
    for (const h of r.body.demoHops) assert.equal(h.mock, true, `hop ${h.n} is labelled mock`);
  }, { env });
});

test('agent run: the legacy `hops` field is unchanged for the hold and for the retry', async () => {
  await withServer(async (url) => {
    const c = client(url); await c.ready();
    const first = await c.call('/api/transfer', CASES.consent.payload);
    assert.deepEqual(first.body.hops.map((h) => h.label), ['Agent attempts the transfer', 'Gate evaluates the amount bands + agent context', 'HITL_CONSENT: the agent must pause for a human']);
    await CASES.consent.beat(c, first);
    const retry = await c.call('/api/transfer', CASES.consent.payload, { 'X-Hmlab-Retry': '1' });
    assert.deepEqual(retry.body.hops.map((h) => h.label), ['Agent attempts the transfer', 'Gate evaluates the amount bands + agent context', 'Receipt presented: the transfer executes']);
  });
});
