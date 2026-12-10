import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, copyFileSync, unlinkSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CAPTIONS_PATH, autoStoryResponse, loadCaptions, resetCaptionsCache, storyResponse } from '../src/storyRoute.js';
import { parity } from '../src/story/captions.js';
import { checkPin } from '../../scripts/story-checkPin.mjs';
import { readRecorderScript } from './recorderScript.js';

const root = new URL('../..', import.meta.url).pathname;

test('story: the vendored Story files match their pin (an edited copy fails CI)', () => {
  assert.deepEqual(checkPin(root), []);
});

test('auto story: three deterministic Mock runs from the real policy, without a Transfer request', async () => {
  const { buildStory } = await import('../src/story.js');
  const { DEFAULT_CAST } = await import('../src/cast.js');
  const { storyRuns } = await import('../src/autoStoryData.js');
  const story = buildStory(DEFAULT_CAST);
  const response = autoStoryResponse(story, DEFAULT_CAST);
  assert.equal(response.format, 'auto-story/1');
  assert.equal(response.overrides, null);
  assert.deepEqual(response.problems, []);
  assert.deepEqual(response.script.filter((s) => s.prompt?.text).map((s) => s.prompt.text), ['Refund $120', 'Refund $300', 'Refund $2,500']);
  const runs = storyRuns(story.scenarios, { cast: DEFAULT_CAST });
  assert.deepEqual(runs.map((r) => r.hops.at(-1).verdict), ['ok', 'ok', 'deny']);
  assert.equal(runs[1].hops[2].kind, 'tool-held');
  assert.equal(runs[1].hops[2].verdict, 'ok');
  assert.equal(runs[1].holdApproved, true);
  assert.deepEqual(storyRuns(story.scenarios, { cast: DEFAULT_CAST }), runs);
  assert.match(response.slides.simulated.header, /HITL MFA/);
  assert.ok(response.script.some((s) => s.key === 'hold-2' && s.prompt.hold));
  assert.ok(response.script.some((s) => s.key === 'sys-2-tool'));
  assert.equal('sourceSha256' in response, false);
});

test('auto story: explicitly marked overrides change words only and unknown keys are reported', async () => {
  const { buildStory } = await import('../src/story.js');
  const { DEFAULT_CAST } = await import('../src/cast.js');
  const dir = mkdtempSync(join(tmpdir(), 'hmlab-auto-story-'));
  const path = join(dir, 'captions.md');
  writeFileSync(path, '<!-- auto-story-overrides: true -->\n# Step: ask-1\n## Title\nChanged title\n## Text\nChanged words\n---\n# Step: not-a-step\n## Title\nUnknown\n## Text\nReported\n');
  const response = autoStoryResponse(buildStory(DEFAULT_CAST), DEFAULT_CAST, { captionsPath: path });
  assert.equal(response.steps['ask-1'].text, 'Changed words');
  assert.deepEqual(response.script.map((s) => s.key), autoStoryResponse(buildStory(DEFAULT_CAST), DEFAULT_CAST).script.map((s) => s.key));
  assert.deepEqual(response.unknownOverrides, ['not-a-step']);
  unlinkSync(path);
});

test('recorder: every caption key has a take.py step and every step has wording (the parity test)', () => {
  const script = readRecorderScript();
  const problems = parity(loadCaptions(), script.keys, { allowUnused: [] });
  assert.deepEqual(problems, []);
});

test('recorder: the parity check really fails when the wording and take.py drift', () => {
  const captions = loadCaptions();
  const keys = readRecorderScript().keys;
  const missing = { ...captions, steps: Object.fromEntries(Object.entries(captions.steps).filter(([k]) => k !== 'hold')) };
  assert.deepEqual(parity(missing, keys, { allowUnused: [] }), ['the demo has step "hold" but captions.md does not']);
  const extra = { ...keys, steps: [...keys.steps, 'brand_new'] };
  assert.deepEqual(parity(captions, extra, { allowUnused: [] }), ['the demo has step "brand_new" but captions.md does not']);
});

test('recorder: caption order and sample pairs match take.py exactly', () => {
  const video = readFileSync(`${root}video/take.py`, 'utf8');
  assert.match(video, /TOTAL = 12/);
  const realSection = video.slice(video.indexOf('# ---- the REAL take:'));
  const realOrder = ['intro', ...[...realSection.matchAll(/bubble\(\d+, STEPS\["([a-z_]+)"/g)].map((m) => m[1])];
  assert.deepEqual(readRecorderScript().bubbles, realOrder);
});

test('lab-owned copy names Ping products; only the explicitly parked shared lane labels stay old', async () => {
  const owned = [readFileSync(`${root}server/diagrams/hitl-mfa-flow.json`, 'utf8'), readFileSync(`${root}server/src/policyData.js`, 'utf8'), readFileSync(`${root}video/captions.md`, 'utf8')];
  for (const raw of owned) {
    assert.doesNotMatch(raw, /Privilege gateway|Agent [Gg]ateway|Mock IdP|\bbroker\b/);
    assert.doesNotMatch(raw, /\bH[12] 20[0-9][0-9]\b|\brelease tab\b/);
  }
  const { buildStory } = await import('../src/story.js');
  const { DEFAULT_CAST } = await import('../src/cast.js');
  const sad = buildStory(DEFAULT_CAST);
  assert.match(sad.scenarios.find((s) => s.id === 'privilege-pingid').lesson, /AI Gateway in PingOne Privilege/);
  assert.match(sad.talkTrack.find((t) => t.id === 'privilege-pingid').say, /AI Gateway in PingOne Privilege/);
  const diagram = JSON.parse(owned[0]);
  assert.match(diagram.nodes.find((n) => n.id === 'approver').label, /PingOne Privilege HITL Requests/);
  const lanes = readFileSync(`${root}web/src/evidence/lanes.js`, 'utf8');
  assert.match(lanes, /label: "Mock IdP"/); // PARKED standard 9.4-2: owner-approved shared-kit override, not a local edit
});

test('recorder: no caption carries a made-up fixed hold (only the video gives secs, and this take gives none)', () => {
  const video = readFileSync(`${root}video/take.py`, 'utf8');
  const fromVideo = [...video.matchAll(/bubble\("([a-z0-9_]+)"[^\n]*?\bsecs=([0-9.]+)/g)].map((m) => m[1]);
  assert.deepEqual(fromVideo, []);
});

test('story (rule 29): the first page the viewer sees, in Real and in Mock, has a header naming the demo', () => {
  const captions = loadCaptions();
  assert.ok(captions.opening.header, 'the Opening Slide has a header');
  assert.equal(captions.slides.sample_note.header, captions.opening.header, 'sample_note (the Mock first page) carries the header too');
});

test('story: the wording is public-safe (no internal hostnames, ids, keys or real hosts)', () => {
  const raw = readFileSync(CAPTIONS_PATH, 'utf8');
  for (const bad of [/ping-devops/i, /127\.0\.0\.1/, /localhost/i, /HMLAB_[A-Z_]+/, /api[_-]?key/i, /client[_-]?secret/i, /Bearer [A-Za-z0-9+/_-]{20,}/, /procyon\.(ai|local)/]) {
    assert.ok(!bad.test(raw), `the wording mentions ${bad}`);
  }
  // X-Procyon-Approval-Id is the lab's own public header name (README): allowed, but never a procyon.* host.
  assert.match(raw, /X-Procyon-Approval-Id/);
});

test('story: the route answers 200 with the wording and its hash', () => {
  resetCaptionsCache();
  const r = storyResponse();
  assert.equal(r.status, 200);
  assert.equal(r.body.opening.header, 'HITL MFA: the agent\'s sensitive action, approved on your phone');
  assert.match(r.body.sourceSha256, /^[0-9a-f]{64}$/);
  assert.equal(r.body.sourceSha256, storyResponse().body.sourceSha256);
});

test('story: an edit to captions.md shows on the next request without a restart', () => {
  resetCaptionsCache();
  const dir = mkdtempSync(join(tmpdir(), 'hmlab-story-'));
  const tmp = join(dir, 'captions.md');
  copyFileSync(CAPTIONS_PATH, tmp);
  const before = storyResponse(tmp).body;
  writeFileSync(tmp, readFileSync(CAPTIONS_PATH, 'utf8').replace('approved on your phone', 'approved on the phone'));
  const after = storyResponse(tmp).body;
  assert.equal(after.opening.header, 'HITL MFA: the agent\'s sensitive action, approved on the phone');
  assert.notEqual(before.sourceSha256, after.sourceSha256);
  unlinkSync(tmp);
});

test('story: a broken wording file is a 500 that names the problem and never a server path', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hmlab-story-'));
  const tmp = join(dir, 'captions.md');
  writeFileSync(tmp, '# Step: x\n## Title\nno text section\n');
  const r = storyResponse(tmp);
  assert.equal(r.status, 500);
  assert.match(r.body.error, /needs both a "## Title" and a "## Text" section/);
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
    assert.match(body.opening.header, /HITL MFA/);
    const before = await fetch(`${base}/api/runs`, { headers: { 'X-Workspace': 'story-proof' } }).then((r) => r.json());
    await fetch(`${base}/api/story`, { headers: { 'X-Workspace': 'story-proof' } });
    const after = await fetch(`${base}/api/runs`, { headers: { 'X-Workspace': 'story-proof' } }).then((r) => r.json());
    assert.deepEqual(after, before);
    const video = await fetch(`${base}/api/video-captions`);
    const captions = await video.json();
    assert.equal(captions.opening.header, 'HITL MFA: the agent\'s sensitive action, approved on your phone');
    assert.match(captions.sourceSha256, /^[0-9a-f]{64}$/);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('video: captions.py reads the running lab, not a private parser (the stale-wording check is in the route hash)', () => {
  const cap = readFileSync(`${root}video/captions.py`, 'utf8');
  assert.match(cap, /api\/video-captions/);
  assert.match(cap, /sourceSha256/);
  assert.ok(!/def _load\(\)/.test(cap), 'captions.py has no parser of its own');
});
