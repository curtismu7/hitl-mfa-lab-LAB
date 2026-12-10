# HITL MFA Lab: Console first, then Agent + Evidence

**Tier:** 2 · **Scope owner:** curtismu7 · **Branch:** `fix/console-ui-standard-final`

## What and for whom

Give a presenter the current standard two-stage UI. Agent run opens in the shared Console: the lab's request-flow diagram, presets, one Chat, recorded Agent activity and actual Active Tokens. **Show details** opens the existing Agent + Evidence surface with all five views. The Transfer gate, Diagram and Run file tabs remain lab routes.

The confirmed baseline deviation is structural: Agent run renders `AgentRunLayout` directly, with no shared `ConsoleViews` or Show details control. Baseline Chromium reproduced that at desktop and 375 px. Its initial Evidence assertion failure was a stale `.evidence` test selector, not a UI defect; `[data-testid=evidence-column]` is visible and the existing five-view controls and consent approval work.

## Implementation boundary

- Keep the one existing `AgentRunTab` engine, turn history, draft, reveal controller, human beats and run record mounted across both views. Use the current canonical `ConsoleViews`, `AgentSlot`, shared token viewer and layout; no second run engine and no consumer view.
- Keep HITL's external `ShellBar`; put Show details / Console view in its desktop and phone destinations. Story stays available in Details and continues to open the Transfer gate.
- Re-vendor the required canonical agent-run package and its evidence/diagram/story dependencies byte for byte from AI-DEMO-Standalone `main` at `1902c6c9d8ac3d327d355c9bfbd7d281a4b76218`. The reviewed, green exact-head #1283/#1288/#1298 changes are merged there: default sizing, selector removal and refusal wording. Do not edit vendored source or touch the independent HITL drafts #114/#116.
- Console readings come only from the mock `/api/transfer` run: no invented JWT, API request, verdict or hop. Hops without tokens leave an explicit empty token panel; receipt ids remain evidence values, not JWTs. Preserve the labelled mock Agent run and the separate Transfer gate **Send the real call** behavior.

## Acceptance criteria

1. Fresh Agent run defaults to Console with title, summary, four visible steps, collapsed API guide, a populated idle diagram, presets, Chat, Agent activity and Active Tokens. No initial network send.
2. A preset fills the existing controlled composer, waits the kit interval and submits once; typed text waits for Send. Edit/Reset/view change cancels pending preset submission.
3. Show details reveals the same conversation, draft, run and reveal position with all five Evidence views and Decision. Console view returns without a remount or new request; phone offers the same destinations in the sheet.
4. Agent + Evidence retains its 1:2 default, 320 px Agent minimum, keyboard/pointer resize persistence, phone stacking, float/pop-out/Put back. Console diagram, columns and evidence resize; activity/tokens collapse; trace/token pop-outs close and restore focus.
5. Consent, MFA, CIBA, push and Privilege holds preserve Approve/Cancel/deny, exact one retry, amount binding, duplicate protection, expiry and failure handling. A hold blocks a second agent send; denial starts no hidden retry; the same run survives a view switch.
6. Reset/Start over clears conversation, unsent draft, history, evidence and the idle run without reloading the route. Story and its gate targets, pop-outs and raw Run file record remain functional.
7. At 1600×1000 and 375×812, light and dark, idle and after Reset: full prompt and Send are in the first viewport, all four steps remain visible, actors are not clipped, Chat precedes secondary panels on phone, and no horizontal overflow/page error/failed same-origin request occurs. Complete and refused runs are inspected in both views.
8. Focused red/green regressions and the full root test suite pass; production build and doctor pass (a healthy running lab's occupied port is reported separately). Current canonical agent-standard checks 24–29 and UI-pattern checks pass, or any remaining independently demonstrated pre-existing limitation is named.

## Unhappy paths to exercise

Edit a filled preset before its timer; switch views while it waits; deny/expire a hold; double-click approval; retry a different amount; Reset with an unsent draft and during reveal; empty token run and hard DENY; narrow/long prompt; storage rejection; close pop-outs with Escape and return focus.

## Out of scope / approval gate

No live tenant or Real gateway request, credential creation or rotation, deployment/container restart, fleet re-vendor, merge/publication, submodule pin, backend decision change, or edits to unrelated labs/worktrees. An independent reviewer must receive the exact diff before any request to merge.
