import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DEFAULT_CAST } from '../src/cast.js';
import { buildAutoStory } from '../src/story/autoScript.js';
import { unreadable } from '../src/story/hold.js';
import { evaluateAmountPolicy } from '../src/policy.js';
import { CAPTIONS_PATH, OVERRIDES_PATH, mockStoryRuns, storyPrompts, storyResponse } from '../src/storyRoute.js';
import { SCENARIOS } from '../src/policyData.js';
import { checkPin } from '../../scripts/story-checkPin.mjs';

const root = new URL('../..', import.meta.url).pathname;
const prompts = storyPrompts(SCENARIOS);

test('story: the vendored Story files match their pin (an edited copy fails CI)', () => {
  assert.deepEqual(checkPin(root), []);
});

test('story: prompt tags and generated verdict slides equal the actual Mock policy outcomes', () => {
  const runs = mockStoryRuns(SCENARIOS, DEFAULT_CAST);
  const chosen = ['permit-low-value', 'consent-hitl', 'deny-ceiling'].map((id) => prompts.find((p) => p.id === id));
  assert.deepEqual(chosen.map((p) => p.outcome), ['allowed', 'held', 'refused']);
  const built = buildAutoStory({ site: { story: { header: 'HITL' } }, prompts, runs });
  const verdicts = chosen.map((prompt, i) => ({
    tag: prompt.outcome, policy: evaluateAmountPolicy(SCENARIOS.find((s) => s.id === prompt.id).call).decision,
    slide: built.doc.slides[`verdict-${i + 1}`].title,
  }));
  assert.deepEqual(verdicts, [
    { tag: 'allowed', policy: 'PERMIT', slide: 'Allowed' },
    { tag: 'held', policy: 'HITL', slide: 'Allowed' }, // the receipt-approved final run is allowed; its intermediate hold is in its hops
    { tag: 'refused', policy: 'DENY', slide: 'Refused' },
  ]);
});

test('story: generated Mock runs use the actual policy and hop mapping, and every override names a generated step', () => {
  const runs = mockStoryRuns(SCENARIOS, DEFAULT_CAST);
  assert.equal(runs.length, 3); // first allowed, held and refused prompts
  assert.deepEqual(runs.map((run) => run.map((hop) => hop.verdict).includes('held')), [false, false, false]);
  assert.ok(runs[1].some((hop) => hop.kind === 'hitl-receipt'));
  assert.equal(runs[2].at(-1).verdict, 'deny');
  for (const run of runs) for (const hop of run) assert.ok(hop.traceparent && hop.kind && hop.title && hop.mock === true);
  const built = buildAutoStory({ site: { story: { header: 'HITL MFA' } }, prompts, runs, overrides: storyResponse().body.overrides });
  assert.deepEqual(built.problems, []);
  assert.deepEqual(built.unknownOverrides, []);
  assert.deepEqual(built.unknownKinds, []);
  assert.deepEqual(built.chosen.map((p) => p.id), ['permit-low-value', 'consent-hitl', 'deny-ceiling']);
});

test('story: the chosen cases are decided by the actual policy and mapped to real evidence hops', () => {
  for (const id of ['permit-low-value', 'consent-hitl', 'deny-ceiling']) {
    const sc = SCENARIOS.find((s) => s.id === id);
    const expected = evaluateAmountPolicy({ amount: sc.call.amount, declaredStepUp: sc.declaredStepUp }).decision;
    const [run] = mockStoryRuns([sc], DEFAULT_CAST);
    assert.equal(run.at(-1).verdict, expected === 'DENY' ? 'deny' : 'ok');
    assert.match(String(run.map((hop) => hop.response.text || '').join('\n')), new RegExp(`decision: ${expected}`));
    assert.match(String(run[1].response.text || run[1].response.body || ''), new RegExp(expected));
  }
});

test('lab-owned copy names Ping products; only the explicitly parked shared lane labels stay old', async () => {
  const owned = [readFileSync(`${root}server/diagrams/hitl-mfa-flow.json`, 'utf8'), readFileSync(`${root}server/src/policyData.js`, 'utf8'), readFileSync(CAPTIONS_PATH, 'utf8')];
  for (const raw of owned) {
    assert.doesNotMatch(raw, /Privilege gateway|Agent [Gg]ateway|Mock IdP|\bbroker\b/);
    assert.doesNotMatch(raw, /\bH[12] 20[0-9][0-9]\b|\brelease tab\b/);
  }
  const { buildStory } = await import('../src/story.js');
  const sad = buildStory(DEFAULT_CAST);
  assert.match(sad.scenarios.find((s) => s.id === 'privilege-pingid').lesson, /AI Gateway in PingOne Privilege/);
  assert.match(sad.talkTrack.find((t) => t.id === 'privilege-pingid').say, /AI Gateway in PingOne Privilege/);
  const diagram = JSON.parse(owned[0]);
  assert.match(diagram.nodes.find((n) => n.id === 'approver').label, /PingOne Privilege HITL Requests/);
  const lanes = readFileSync(`${root}web/src/evidence/lanes.js`, 'utf8');
  assert.match(lanes, /label: "Mock IdP"/); // PARKED standard 9.4-2: owner-approved shared-kit override, not a local edit
});

test('story: the original published-video captions remain public-safe and are not the generated route source', () => {
  const raw = readFileSync(CAPTIONS_PATH, 'utf8');
  for (const bad of [/ping-devops/i, /127\.0\.0\.1/, /localhost/i, /HMLAB_[A-Z_]+/, /api[_-]?key/i, /client[_-]?secret/i, /Bearer [A-Za-z0-9+/_-]{20,}/, /procyon\.(ai|local)/]) assert.ok(!bad.test(raw), `the wording mentions ${bad}`);
  assert.match(raw, /X-Procyon-Approval-Id/);
  assert.notEqual(storyResponse().body.opening.header, 'HITL MFA: the agent\'s sensitive action, approved on your phone');
  assert.ok(storyResponse().body.script.some((step) => step.key === 'sys-2-approval'));
});

test('story: /api/story serves the generated auto walk, its overrides and a source hash', () => {
  const r = storyResponse();
  assert.equal(r.status, 200);
  assert.equal(r.body.format, 'auto-story/1');
  assert.equal(r.body.opening.header, 'HITL MFA: an agent\'s refund, approved by a person');
  assert.equal(r.body.overrides.steps.assistant.title, 'One conversation, three views');
  assert.match(r.body.sourceSha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(r.body.script.filter((s) => s.prompt?.text).map((s) => s.prompt.text), ['Refund $120', 'Refund $300', 'Refund $2,500']);
  assert.deepEqual(r.body.problems, []);
});

test('story: the generated default walk is readable at Normal', () => {
  const { status, body } = storyResponse();
  assert.equal(status, 200);
  assert.deepEqual(unreadable(body), []);
});

test('story: an edit to the small override file shows on the next request without a restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hmlab-story-'));
  const tmp = join(dir, 'captions.md');
  writeFileSync(tmp, '# Step: assistant\n## Title\nBefore\n');
  const before = storyResponse({ path: tmp }).body;
  writeFileSync(tmp, '# Step: assistant\n## Title\nAfter\n');
  const after = storyResponse({ path: tmp }).body;
  assert.equal(before.steps.assistant.title, 'Before');
  assert.equal(after.steps.assistant.title, 'After');
  assert.notEqual(before.sourceSha256, after.sourceSha256);
});

test('story: a broken override file is a 500 that names the problem and never a server path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hmlab-story-'));
  const tmp = join(dir, 'captions.md');
  writeFileSync(tmp, '# Step: x\n## Title\n');
  const r = storyResponse({ path: tmp });
  assert.equal(r.status, 500);
  assert.match(r.body.error, /overrides nothing/);
  assert.ok(!r.body.error.includes(tmp), 'no server path in the message');
});

test('story: the route is served by the app (GET /api/story) and a POST to it is not a write', async () => {
  const http = await import('node:http');
  const { createApp } = await import('../src/app.js');
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  server.on('request', createApp({ port, env: { MODE: 'mock' }, logLine: () => {} }));
  const base = `http://127.0.0.1:${port}`;
  try {
    const get = await fetch(`${base}/api/story`);
    assert.equal(get.status, 200);
    const body = await get.json();
    assert.equal(body.format, 'auto-story/1');
    const post = await fetch(`${base}/api/story`, { method: 'POST', headers: { origin: base }, body: '{}' });
    assert.equal(post.status, 404);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('video: captions.py still reads the running lab and the original captions file is packaged separately from auto Story', () => {
  const cap = readFileSync(`${root}video/captions.py`, 'utf8');
  assert.match(cap, /api\/story/);
  assert.match(cap, /sourceSha256/);
  assert.ok(!/def _load\(\)/.test(cap), 'captions.py has no parser of its own');
  const docker = readFileSync(`${root}Dockerfile`, 'utf8');
  assert.match(docker, /COPY story\/captions.md story\/captions.md/);
  assert.doesNotMatch(docker, /COPY video\/captions.md/);
});

test('story: the default override file is present', () => {
  assert.ok(readFileSync(OVERRIDES_PATH, 'utf8').includes('# Step: assistant'));
});
