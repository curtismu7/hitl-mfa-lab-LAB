# Real mode for all scenarios — spec

**Status:** built   **Owner:** Curt

## Goal
In Real mode, EVERY scenario's agent call goes to the owner's real Privilege gateway door with its real amount (previously only PRIVILEGE did). The lab still never calls PingID or PingOne: human beats (OTP, mock phone push, CIBA, consent receipts) stay simulated and labelled.

## Design
- `createPrivilegeReal.call({ approvalId, tool, args })`: per-call `tool` (must equal `HMLAB_REAL_TOOL`) and `args` (validated object, replaces `HMLAB_REAL_ARGS` for that call).
- `POST /api/privilege/real/call` body gains `tool` and `amount`: `amount` (number, 0..LIMITS.amount) merges into args as `amount`; `tool` must match the configured tool (409 `bad_tool` otherwise). Empty body = previous behaviour.
- Web: `isReal(sid)` is true for every scenario while mode is Real. Selecting a chip arms the real panel with that scenario's amount; "Send the real call" sends `{ tool, amount }`. The retry loop and approval-id input are unchanged.
- REPLAY/BOUND: their receipt mechanics are mock-only; in Real they send their plain call (same amount as their mock call) and the panel says the receipt lessons are simulated.

## Acceptance criteria
1. `call({ tool: 'other' })` → RealError `bad_tool`, 409, and no network request leaves the lab.
2. `call({ args: { amount: 300 } })` sends `params.arguments = { amount: 300 }` to the door (stub test).
3. `POST /api/privilege/real/call { amount: 600 }` → args `{ ...envArgs, amount: 600 }`; `amount: 'x'` → 400.
4. Web test: in Real mode every scenario chip shows the real panel; the mock AgentCall editor is replaced.
5. Full suites green: `npm test` (server + web + scripts) on Node 26.

## Unhappy paths
- Tool mismatch → 409, nothing sent. Amount out of range/non-number → 400. Real unconfigured → 409 (unchanged). Hold/refuse/executed classification unchanged.

## Out of scope
Real CIBA/OTP for the human beats; any new env vars; PingOne/PingID calls.

## Protected
Key never in any response/trace (assertClean/scrubDeep paths untouched); netguard allowlist unchanged; mock mode byte-identical.

## Verification
`npm test` in the worktree; UI build; browser check of the real panel per chip in Mock mode (real toggle disabled without env) plus component tests.
