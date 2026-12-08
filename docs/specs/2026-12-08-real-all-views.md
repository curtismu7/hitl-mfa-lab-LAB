# Real mode in every view

**Status:** fresh full verification and browser proof pass; publication and exact committed-diff independent review pending; **BLOCKED: kit**  **Owner:** curtismu7  **Tier:** 2

## Goal

Apply the existing UI-standard rule — Real is wired and stub-tested in every view touched — across Agent, Decision/Evidence, Run file, Decisions and Story. Preserve the published preparation unchanged; this is an isolated follow-up on `fix/real-all-views`.

The authoritative layout is `2026-12-08-console-then-details.md`: **Console first**, then **Show details** opens the existing Agent + Evidence on the same agent, conversation and run, without rerunning or losing it. `docs/console-view-mock/index.html` is its behavior/appearance reference. **BLOCKED: kit:** the shared `ConsoleViews` is not on `main`, former kit PR #1162 is closed, and no committed replacement has been named, so this change performs no Console wiring.

## Acceptance criteria

1. In the mounted app, a Real Agent prompt sends only `/api/privilege/real/call`, with its scenario's tool and amount, never `/api/transfer`. The gateway's actual stubbed response supplies the same hops and decision to Evidence and Run file.
2. Whole-app tests cover Real PERMIT, REFUSED, STEP_UP and UNKNOWN. Run file says REAL gateway; Decisions lists Real recorded hops, not inferred decisions or Mock hops. Secrets in a disclosed request stay masked and chat storage retains no token or header.
3. Run-file inspection, read-only import, Decision inspection and Story selection perform no transfer, Real approval, or mode-changing request. A Real reload restores text only and never repeats a POST (existing regression retained).
4. Story keeps the selected Real mode; only its scripted prompts can call the existing Real route. Selecting the Real scenario is read-only; a separate prompt presses the gate's own **Send the real call** button before the hold wait. Real holds never use the Mock approval endpoints.
5. Once a committed shared kit is explicitly named, Console is the initial UI and **Show details** opens Agent + Evidence without replacing the shared run record. The adapter preserves the record's provenance, outcomes, hops, response, traces and disclosed tokens; it starts no request and fabricates no token or decision.
6. Focused suites, full local gate and fresh isolated Mock/stubbed-Real browser runs pass. The exact committed diff receives independent review. No merge, deployment or live Real action is taken.

## Unhappy paths

- Real REFUSED, UNKNOWN and STEP_UP remain distinct; none becomes success or Mock evidence.
- A Real hold waits for the owner and retries only its disclosed approval id; the UI cannot approve it.
- A malformed/read-only run file cannot execute a request or replace evidence with a guessed outcome.
- A mode switch reloads explicitly; restoring a previous conversation in Real sends nothing.

## Out of scope

Hand-built Console JSX/CSS, any `ConsoleViews` wiring before a committed shared kit is named, editing a vendored kit, guessing or copying an unpublished kit API, live credentials/gateway/PingID/tenant calls, Privilege object changes, merge, deployment or submodule movement. The current Console-first standard replaces the earlier Agent + Evidence-only interpretation, Agent + Decision and consumer-view layouts; it does not replace the existing five Evidence views or Decision.

## Verification plan

Prove the mounted UI path rather than merely rendering `RunFileTab` with a hand-labelled `source: "real"` fixture. Add whole-app Real response/provenance and read-only-action regressions, plus explicit Story mode coverage. Run focused tests and the sequential local gate with fresh isolated environment configuration, then review the exact committed diff. Live Real remains an owner-only final check; its execution is not claimed here.

## Verification record — 2026-12-08

- The detached base `9a31662` passes the earlier 29 focused `agentRunPersistence.test.jsx` tests with only that change's test file supplied. These are contract/regression assertions, not a claimed failing-first production defect. This follow-up's two-file Story production change is covered by the recording-parity contract; its one-bubble design was retained after a duplicate-bubble regression was corrected during local gates.
- Fresh local sequential gate on the current working tree with an isolated HOME and nonexistent `STANDALONE_ENV`: **208 server tests; 1,326 web tests in 68 files; 37 script tests**. All pass. Production build passes with 736 modules on Node v26.8.2; only the existing chunk-size warnings. All 14 doctor checks pass with Mock and port 7689. A fresh focused run passes **58/58**: 29 persistence and 29 Story-wiring tests. The explicit Story server bridge passes and includes the video's **14 checks (12 Real, 10 Mock)**. The script comment-only clarification after this gate has the focused and Story-bridge checks rerun below; no code differs.
- Scoped standards, with the worktree supplied by absolute path: criteria 24–28 pass; criterion 29 is the expected report-only ConsoleViews note. Direct-path `check-ui-patterns.mjs` analyzes all four UI pages and reports four clean, zero drift; an incorrect `--root`/`--app final-ui-conversion` invocation analyzed zero pages and is not evidence. Fleet chat guard has no findings. Pin-history and canonical standalone stylesheet checks pass. The broader CSS check retains inherited findings in vendored/lab files (2 colour-literal, 3 `prefers-color-scheme`, 2 `!important`); this diff changes no CSS and does not waive or repair them. No separate recording checker was found in the repo or shared scripts; the Story/video parity assertion is the applicable verification.
- Fresh production-build Chromium Mock browser proof passes 38 checks: Agent and all five shared Evidence views; Run file Decisions and raw events; export/import without execution; Story entry/exit; permit and terminal-refusal persistence; 1600px/375px light/dark layouts. Screenshots are outside the repo under `/private/var/folders/mr/z8wwjmr13c30csw2p9btb1q00000gp/T/opencode/hitl-real-views-browser/` and were visually inspected. No browser page errors or unrelated console errors; the one expected console resource error is the deliberate transfer HTTP 403. No Real, approval, PingID or mode-changing request was sent. Completed Mock permits deliberately make one local Mock transfer to rebuild Evidence after reload; terminal refusals restore text without another transfer. Real restoration remains text-only and is covered by the whole-app stubbed tests.
- The verified current tree consists of locally committed `31dbb64` plus the five-file review-repair working tree. Exact committed-diff independent review, draft-only publication if authorized, and owner-only live Real verification remain outstanding. No fresh browser run of the Real path is claimed: Real evidence is fully stubbed in the mounted-app tests.
- Current focused coverage: **58/58** across the two suites. Story selects the Real chip without sending, then its single `pick` bubble prompts on `real-call`; the structured stub yields HTTP 403 and a PAUSED hold. Imported two-hop replay checks narrative, `held`/`done`, HTTP 403, raw events and Decisions across all five shared views, with the explicitly masked synthetic JWT listed but never decoded or persisted. Exported JSON includes the original HTTP status/decision using the suite's `FileReader` Blob fallback.
- **BLOCKED: kit:** shared `ConsoleViews` is absent from `main`, former kit PR #1162 is closed and no committed replacement is named. Console integration and its browser proof remain blocked and unclaimed; no Console JSX/CSS or vendored files have been changed. PR #114 stays open, draft and unmerged; no credentials, tenant changes, deployment or submodule movement are authorized or performed.
