# HITL Console auto-Story spec

**Status:** draft  **Owner:** curtismu7  **Tier:** 2

## Goal
Finish the Console-first conversion by replacing the handwritten live Story with the canonical generated walk. Preserve the agent's labelled mock policy decisions and approvals, and keep the Transfer gate and its real-call control outside the generated walk.

## Acceptance criteria
1. `GET /api/story` returns `auto-story/1` from `toApi(buildAutoStory(...))` for three tagged scenarios: `$120` PERMIT, `$300` human consent resolved to one retry, and `$2500` DENY. All hops use the existing policy, trace and `hopsOf` functions; no Transfer request, receipt store mutation or network call occurs.
2. Console supplies the shared kit with tagged prompts, `site.story`, send/answer/run state and `modeKnown`. Console opens the Story, Details contains its evidence and exit restores the starting view without a remount or rerun.
3. Story's one Demo | Story control appears only on Agent run, including Console. Mock Play can approve through the existing human-beat endpoint once; Real never auto-approves. Unknown server mode does not start Story.
4. `GET /api/video-captions` retains the existing recorder wording, cache/reload behavior and source hash. `video/captions.py`, `video/take.py` scripts, parity and caption-order checks remain valid and read that separate endpoint.
5. The handwritten `StoryRoot`, `storyScript` and `storyWiring` leave application startup after the generated walk is covered. Old recorder-data modules remain only where needed for video checks; the enforced Y1 check does not report them.
6. Focused regressions and the full local gate pass; Chromium verifies Story, approvals, refusal, Console/Details, pop-outs and Reset at 1600×1000 and 375×812 in light/dark. PR #118 receives independent exact-diff review and green exact-head CI before merge.
7. An accepted hold awaiting its retry never spotlights a previous prompt's answer: only its open approval Beat or an answer newly created by that retry is a target. A legacy consumer without auto-Story keeps `?story=1` on Details with its Story control.

## Unhappy paths AND protected behavior
Preserve unknown-band fallback, denial precedence, duplicate approval protection, single-use amount-bound receipts, blocked presets during unanswered calls, 1:2 details split / 320px minimum / saved sizes, phone stacking, pop-outs, Transfer gate and `Send the real call`. No live tenant or gateway request, no new credentials, no edits to drafts #114/#116 or the diagram PR overlap.

## Verification plan
Run Node 26 server, web, integration/video tests, pins, UI-pattern checks, build and doctor (separating an occupied healthy port). Inspect real Chromium screenshots and console/network errors. Commit the canonical kit first, re-vendor that revision, then independently review the exact HITL diff. Merge and deployment wait for repair, review and owner go in this conversation.
