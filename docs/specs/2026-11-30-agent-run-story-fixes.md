# Agent run tab and Story fixes spec

**Status:** built   **Owner:** curtismu7   **Tier:** 2 (colleagues use this lab)

## Goal
The Agent run tab shows one honest run: the Sequence draws live, the reel strip never sits under it, a retry after a hold joins the same run, the verdict follows the call's HTTP status, and the tab says it is the mock engine. Story walks the Transfer gate tab, waits for what the page has drawn, and presses every page action the video makes.

## Decisions (owner, 2026-11-30)
- The Agent run tab always runs the mock engine (`POST /api/transfer`) and says so (`MOCK engine`, hops `mock:true`), whatever the Mock | Real switch says. Real stays on the Transfer gate tab.
- `web/src/story/` is not re-vendored here (a fleet pass does it). `web/src/agent-run/` is re-vendored from AI-DEMO-Standalone main.

## Acceptance criteria (each a runnable check)
1. Vendored `agent-run/` equals AI-DEMO-Standalone main byte for byte and its pin test passes; under Sequence there is no `aside.reel-vertical` (vendored `agent-run.test.jsx`, browser).
2. Every hold hop of `demoHops` has verdict `held` (consent, device MFA, PingID push, CIBA phone, Privilege hold) and none is left as `obligation`; the retry that a human beat cleared is the whole path with the hold resolved, so the hook (same run key) resumes after the hold (`server/test/agent-run-holds.test.js`; browser: arrow count never drops after Approve).
3. The Approve and Decline box appears only when the reveal reaches the held hop (`AgentRunTab.test.jsx`; browser samples every 150 ms).
4. While the run draws, the evidence header reads `<use case> · n of N hops · MOCK engine`.
5. A 4xx answer is never ALLOWED or "Done"; `ciba_required` is a HOLD with an approval path (`replyOf` tests, browser: CIBA is WAITING FOR APPROVAL until Approve).
6. Approve clears each beat through the lab's own endpoints: consent respond; device MFA challenge then verify with `challengeId` and `otp`; PingID push start, respond, poll (the poll mints the credit); CIBA bc-authorize then respond; Privilege decide. A retry held again keeps the box. Decline tells the gate and runs nothing.
7. `/api/transfer` hops are `mock:true` in Real too (server test with a Real config).
8. REPLAY shows its lesson on this tab (after the approved call is drawn, the same call is sent again and the spent receipt is challenged again). BOUND is not offered on this tab: the server binds receipts by kind, so a $300 consent receipt can never discharge the $600 device-MFA step-up and the "amount-bound" lesson cannot be shown with the lab's endpoints. It stays on the Transfer gate tab.
9. Story: opens `#gate` and waits for the first target before the first step; gate steps carry `tab: 'gate'`; `waitForRun` resolves only after the page has settled with no run in flight; one chip press announces one run; Approve in HITL Requests, Approve on the phone and the boundary call are prompt steps (Mock only); the verdict line reads the heading (`storyWiring.test.js`, `server/test/story.test.js` parity, browser Play walk 10 of 10).

## Unhappy paths
- Reduced motion: the reveal is instant up to the hold; tests run in that mode.
- A beat endpoint fails: the retry still runs and is held again, the box stays.
- Story opened while another tab is shown, and the gate tab never renders: the Story starts after about 4 s anyway and the engine skips or stalls honestly.
- Real mode Story: no presses are added (the approval is in the real console).

## Out of scope
`shared/story` (owned by another session), the Real gateway path, the owner's running container (rebuilt by the owner), the Story counter overlapping a long title (shared overlay).

## Protected / must not break
Legacy `hops` field of `/api/transfer` (unchanged for the hold and the retry), the Transfer gate tab, Mock | Real contract, the Story parity tests.

## Verification plan
Server `node --test test/*.test.js`, web `vitest run`, root scripts and `.ts` tests, build, doctor, a browser run in Mock on a free port, Play walk light and dark at 1600 and 375, `video/take.py` with `REHEARSE=1`. The owner merges and rebuilds the container.
