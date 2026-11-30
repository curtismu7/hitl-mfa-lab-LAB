# Agent run tab for hitl-mfa-lab (runner pattern) spec

**Status:** draft   **Owner:** curtismu7
**Guide:** `/Users/cmuir/Development/agent-run-wt/agent-ui/docs/AGENT-RUN-ADOPTION-GUIDE.md` (this lab is a named pilot, §2/§8)

## Goal
Add the shared "Agent run" tab as the first and default tab of hitl-mfa-lab (runner pattern: use-case picker + one Run button, holds pause inside the turn), so the lab looks and behaves like every other agent demo. Lab panels and human beats are kept, not rebuilt.

## Acceptance criteria (each a runnable check)
1. "Agent run" is the default tab for an empty hash; every old tab (Transfer gate, Diagram, Talk track) still opens, and old hashes (`#gate`, `#scenario-*`) land where they did. (vitest, guide §11)
2. The engine serves valid `demo-hop/1` hops: for each decision (PERMIT, HITL, STEP_UP p1mfa, STEP_UP pingid-push, STEP_UP ciba, STEP_UP privilege, DENY) `validateHop(h, catalog, { tokens: "raw" })` returns `[]` in Mock, and the old `run.hops` field is byte-identical (server node --test).
3. A run plays hop by hop in the Sequence view with the hold pausing the reveal (`live.held`), resuming when the human beat answers (same run key). Real-mode PRIVILEGE uses the same shape with redacted tokens.
4. The reply is derived from the run's hops and verdict — nothing invented (test: DENY hops → "REFUSED"/"could not complete").
5. The lab's own panels (GatewayTrace, RunObservability, TokenReel data) stay mounted as `children` of `EvidenceColumn`; human-beat components (PolicyGate modals, PhoneDialog, mock PingID phone) are reused where the approval card mounts.
6. Pin test for vendored `agent-run/` passes; `agent-run.test.jsx` (28 vendored tests) passes; whole web suite green.
7. Browser checklist (guide §12) done at 1600x950 and 375 wide, light+dark; screenshots in the PR.

## Unhappy paths (each checked)
- DENY run: verdict banner REFUSED, red edge, no tool result shown for a hop that never ran (guide §15).
- Hold never answered: status stays "Waiting for approval"; composer/Run disabled (`disabled: live.held`).
- Real-mode hold lapse: an ended hold shows as a hop with `verdict: "held"`/`error`, never a missing hop.
- 375px: no horizontal scroll; reduced motion shows all hops at once.

## Out of scope
- No changes to the existing Transfer gate tab's behaviour or tests (only its tab order moves).
- No new hop kinds beyond the catalog; no per-lab restyling (colours come from `standalone-ui.css` tokens + `agent-run.css`).
- The existing film/take.py flow is untouched.

## Protected / must not break
- Mock/Real toggle and `GET /api/info` contract (rule 26); `.env` secrets never rendered; Privilege real path unchanged.
- Vendored files byte-for-byte (pin test); no `.agentcol`/`.evcol` CSS of our own.
- The pre-existing diagram-kit pin mismatch (PR #69 vendored file vs stale `.sha256`) is a known failure, not made worse.

## Verification plan
Server: `node --test` for the hopsOf mapper. Web: `vitest run` full suite. Browser: Playwright against `https://local.ping-devops.com:8443/hitl-mfa-lab/` (never 127.0.0.1), both modes. Owner says go before deploy.
