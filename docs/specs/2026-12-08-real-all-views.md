# Real mode in every view

**Status:** locally verified; exact committed-diff review pending  **Owner:** curtismu7  **Tier:** 2

## Goal

Apply the existing UI-standard rule — Real is wired and stub-tested in every view touched — across Agent, Decision/Evidence, Run file, Decisions, Story and the eventual shared Agent + Decision Console. Preserve the published preparation unchanged; this is an isolated follow-up on `fix/real-all-views`.

## Acceptance criteria

1. In the mounted app, a Real Agent prompt sends only `/api/privilege/real/call`, with its scenario's tool and amount, never `/api/transfer`. The gateway's actual stubbed response supplies the same hops and decision to Evidence and Run file.
2. Whole-app tests cover Real PERMIT, REFUSED, STEP_UP and UNKNOWN. Run file says REAL gateway; Decisions lists Real recorded hops, not inferred decisions or Mock hops. Secrets in a disclosed request stay masked and chat storage retains no token or header.
3. Run-file inspection, read-only import, Decision inspection and Story selection perform no transfer, Real approval, or mode-changing request. A Real reload restores text only and never repeats a POST (existing regression retained).
4. Story keeps the selected Real mode; only its scripted prompts can call the existing Real route. Real holds never use the Mock approval endpoints.
5. The future shared Agent + Decision Console uses `AgentRunTab`'s existing `onRecord` record unchanged. `consoleData.js` preserves that record's provenance, outcomes, hops, response, traces and disclosed tokens; it starts no request and fabricates no token or decision.
6. Focused suites, full local gate and a fresh isolated Mock browser run pass. The exact committed diff receives independent review. No merge, deployment or live Real action is taken.

## Unhappy paths

- Real REFUSED, UNKNOWN and STEP_UP remain distinct; none becomes success or Mock evidence.
- A Real hold waits for the owner and retries only its disclosed approval id; the UI cannot approve it.
- A malformed/read-only run file cannot execute a request or replace evidence with a guessed outcome.
- A mode switch reloads explicitly; restoring a previous conversation in Real sends nothing.

## Out of scope

Hand-built Console JSX/CSS, editing a vendored kit, guessing or copying the unpublished Agent + Decision API, live credentials/gateway/PingID/tenant calls, Privilege object changes, merge, deployment or submodule movement. The coordinated Agent + Decision kit replaces the earlier four-column proposal when it is published.

## Verification plan

Prove the mounted UI path rather than merely rendering `RunFileTab` with a hand-labelled `source: "real"` fixture. Add whole-app Real response/provenance and read-only-action regressions, plus explicit Story mode coverage. Run focused tests and the sequential local gate with fresh isolated environment configuration, then review the exact committed diff. Live Real remains an owner-only final check; its execution is not claimed here.

## Verification record — 2026-12-08

- The detached base `9a31662` passes all 29 focused `agentRunPersistence.test.jsx` tests with only this change's test file supplied. These are contract/regression assertions for existing behavior, not a claimed failing-first production defect. No production file changed.
- Fresh local sequential gate with an isolated HOME and nonexistent `STANDALONE_ENV`: 208 server tests; 1,325 web tests in 68 files; 37 script tests; 29 focused persistence tests. All pass. Production build passes with 736 modules on Node v26.8.2; only the existing chunk-size warnings. All 14 doctor checks pass with Mock and port 7689.
- Scoped standards: criteria 24–28 pass; criterion 29 is the expected report-only ConsoleViews note. Four UI pages pass the enforced checks; legacy advisory T5/S1 findings remain unchanged. Chat guard has no findings; the recording check passes with no recordings folder.
- Fresh production-build Chromium Mock browser proof passes 38 checks: Agent and all five shared Evidence views; Run file Decisions and raw events; export/import without execution; Story entry/exit; permit and terminal-refusal persistence; 1600px/375px light/dark layouts. Screenshots are outside the repo under `/private/var/folders/mr/z8wwjmr13c30csw2p9btb1q00000gp/T/opencode/hitl-real-views-browser/` and were visually inspected. No browser page errors or unrelated console errors; the one expected console resource error is the deliberate transfer HTTP 403. No Real, approval, PingID or mode-changing request was sent. Completed Mock permits deliberately make one local Mock transfer to rebuild Evidence after reload; terminal refusals restore text without another transfer. Real restoration remains text-only and is covered by the whole-app stubbed tests.
- Exact committed-diff independent review, publication and live Real owner verification remain outstanding. The coordinated ConsoleViews kit PR #1162 is still an open draft: Console integration and its browser proof remain blocked and unclaimed. PR #114 stays open, draft and unmerged; no credentials, tenant changes, deployment or submodule movement are authorized or performed.
