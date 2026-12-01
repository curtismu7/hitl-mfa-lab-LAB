// The attribution check allows one named commit (a co-author line naming the owner, added by GitHub's squash merge of #88) and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SRC = fs.readFileSync(fileURLToPath(new URL('./check-no-ai-attribution.sh', import.meta.url)), 'utf8');
const ALLOWED = '67d1661490780767350828c4f55791c354b89eca';
// Built in two parts, so this file never matches the check's own pattern.
const credit = (who) => `Co-${'authored'}-by: ${who} <x@example.invalid>`;

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'attr-'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  const commit = (msg) => { git('commit', '-q', '--allow-empty', '-m', msg); return git('rev-parse', 'HEAD'); };
  const check = (script = SRC) => { const f = path.join(dir, 'check.sh'); fs.writeFileSync(f, script); const r = spawnSync('bash', [f], { cwd: dir, encoding: 'utf8' }); fs.rmSync(f); return r; };
  return { commit, check };
}

test('exactly one commit is allowed, by its full hash', () => {
  assert.deepEqual(SRC.match(/\b[0-9a-f]{40}\b/g), [ALLOWED]);
});

test('a clean history passes, and a credit in any other commit still fails', () => {
  const r = repo(); r.commit('clean'); assert.equal(r.check().status, 0);
  const h = r.commit(`work\n\n${credit('Somebody Else')}`);
  const out = r.check(); assert.equal(out.status, 1); assert.match(out.stdout, new RegExp(`commit ${h.slice(0, 7)}`));
});

test('the allowed hash is skipped, and only that one', () => {
  const r = repo(); const h = r.commit(`squash\n\n${credit('The Owner')}`);
  const script = SRC.replace(ALLOWED, h); assert.notEqual(script, SRC);
  assert.equal(r.check(script).status, 0, 'the named commit passes');
  r.commit(`later\n\n${credit('The Owner')}`);
  assert.equal(r.check(script).status, 1, 'the same line in a later commit fails');
});
