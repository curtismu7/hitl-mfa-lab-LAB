# Dropdown-only prompts spec

**Status:** verified   **Owner:** Curtis Muir

## Goal

Replace the duplicate Try-one chip row with the existing **All prompts** dropdown. Visitors can still run every existing use case, once each, without changing what a prompt sends.

## Acceptance criteria (each one a runnable check)

1. The Agent run page has one **All prompts** chooser and no prompt chips or **Try one** label.
2. Every lab scenario appears in exactly one dropdown option, in its existing use-case group, and invokes its existing `runCase` path.
3. Existing prompt-selection, typed-prompt, hold/retry and refusal tests retain their current assertions.
4. A fresh Agent + Evidence session leaves **Show each step** off beside the evidence column (the page's existing remembered preference); a visitor who enables it sees the inline step list.
5. Browser checks in Mock mode cover desktop and phone widths, a dropdown selection and Reset/conversation clearing, with no page errors.

## Unhappy paths

- Custom multiline or unknown prompts keep the existing shared dropdown behavior: only configured prompt ids run.
- Busy holds and busy sends keep the shared picker/composer lock.
- Server errors remain errors; no dropdown selection invents a successful transfer or substitutes another prompt.

## Out of scope

Policy decisions, receipts, credentials, Real/tenant calls, Console-first adoption, a shared-kit redesign and deployment. The existing kit already provides the picker; dependencies and the shadowed base kit do not need changing.

## Protected / must not break

The Agent run tab remains explicitly Mock. The Transfer gate owns its separate Real capability. Inline steps remain opt-in and their saved preference is not reset by this change. Open PRs #114 and #116 are separate work.

## Verification plan

Run the focused dropdown tests (including before/after mutation), the repo's full sequential local test/build/doctor checks, and a production-server Chromium pass at 1440×900 and 375×812. The Air is unreachable, so local Node 26 is the disclosed fallback. An independent reviewer receives the exact diff, not just the changelist. Owner approval remains a separate gate for publishing, merging or redeploying.

## Evidence

- `npm test` exited 0: 64 web test files, 1,258 web tests, plus the server suite and 37 script/repository tests.
- `npm run build` exited 0 (734 Vite modules); `PORT=7681 npm run doctor` passed 14 Mock-only checks.
- The targeted `check-chat-agents.mjs --lab hitl-dropdown` reports no chips migration; its 15 guard tests pass.
- Chromium exercised desktop/phone and light/dark: 44 checks, zero page errors, no horizontal overflow. PERMIT stays PERMIT and DENY stays refusal; the header Reset clears the conversation and evidence.
- Screenshots in `/private/var/folders/mr/z8wwjmr13c30csw2p9btb1q00000gp/T/opencode/hitl-dropdown-evidence/` were inspected (desktop/light and phone/dark selections and resets).
- Independent exact-diff review: no P0–P3 findings. Its browser residual was addressed by those checks.
- The original lab's pre-existing kit pins and UI remain unchanged; this does not adopt Console, restructure Reset, or modify credentials/Real behavior.
