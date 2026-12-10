import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCaptions, parseOverrides } from './story/captions.js';
import { buildAutoStory, toApi } from './story/autoScript.js';
import { NAMES, storyPrompts, storyRuns, storySite } from './autoStoryData.js';

// Two documents, kept separate: /api/story serves the canonical generated walk; /api/video-captions serves the recorder's wording from
// video/captions.md. The shared parser is vendored plain JS (server/src/story/, pinned by web/src/story/story.sha256); this file is the
// lab's own glue: it reads the recorder file again whenever it changes and parses it. Nothing here makes a network call.

/** video/captions.md, two levels up from server/src/. */
export const CAPTIONS_PATH = fileURLToPath(new URL('../../video/captions.md', import.meta.url));

let cached = null;

/** The wording AND the SHA-256 of the exact bytes it was parsed from: one read of the file, so the two can never describe different contents. The parse
 *  is cached by hash, so an edit shows on the next request and an unchanged file is not re-parsed. A broken file throws a CaptionsError that names the problem. */
export function loadCaptionsWithHash(path = CAPTIONS_PATH) {
  const bytes = readFileSync(path);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (path === CAPTIONS_PATH && cached && cached.sha === sha256) return { captions: cached.parsed, sha256 };
  const parsed = parseCaptions(bytes.toString('utf8'));
  if (path === CAPTIONS_PATH) cached = { sha: sha256, parsed };
  return { captions: parsed, sha256 };
}

export const loadCaptions = (path = CAPTIONS_PATH) => loadCaptionsWithHash(path).captions;

export function resetCaptionsCache() { cached = null; }

/** GET /api/video-captions: the recorder's complete wording document and its source hash. */
export function storyResponse(path = CAPTIONS_PATH) {
  try {
    const { captions, sha256 } = loadCaptionsWithHash(path);
    return { status: 200, body: { ...captions, sourceSha256: sha256 } };
  } catch (e) {
    // A wording problem (CaptionsError) names itself so the editor can fix it. Anything else (a missing file) is logged here and never sent: its text holds the server's paths.
    if (e instanceof Error && e.name === 'CaptionsError') return { status: 500, body: { error: `Story wording could not be read: ${e.message}` } };
    console.error('story: captions.md could not be read:', e instanceof Error ? e.message : e);
    return { status: 500, body: { error: 'Story wording could not be read: the wording file is missing or unreadable.' } };
  }
}

// GET /api/story: the canonical generated walk. Legacy recorder steps are not silently
// reinterpreted as walk keys; only an explicitly marked auto-Story override file is applied.
// An unmarked file is the recorder's wording, so the generated shared words stand.
export function autoStoryResponse(story, cast, { captionsPath = CAPTIONS_PATH } = {}) {
  const marked = /(?:^|\r?\n)<!--[\s\S]*?auto-story-overrides\s*:\s*true[\s\S]*?-->/i.test(readFileSync(captionsPath, 'utf8'));
  const overrides = marked ? parseOverrides(readFileSync(captionsPath, 'utf8')) : null;
  const prompts = storyPrompts(story.scenarios);
  const built = buildAutoStory({ site: storySite(story), prompts, runs: storyRuns(story.scenarios, { cast }), mode: 'mock', overrides, names: NAMES });
  return toApi(built, overrides);
}
