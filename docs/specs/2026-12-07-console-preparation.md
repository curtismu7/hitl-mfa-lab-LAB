# Console-view preparation spec

**Status:** Part B second-review sparse-array finding repaired; final exact-committed-diff review pending; Console wiring blocked by the unpublished kit  **Owner:** curtismu7  **Tier:** 2

## Goal
Remove the unmerged consumer-view experiment from draft PR #114 while retaining its non-consumer reload and Real-path fixes. Prepare pure lab-owned data for the eventual shared `ConsoleViews`; no lab-owned Console JSX or CSS.

## Acceptance criteria
1. Default App renders the existing Agent + Evidence details page, with no `ConsumerViews`, consumer entry points, or consumer kit files; the pin checks the exact canonical kit. Canonical Story reads its established `video/captions.md`; no lab-owned consumer content entry point remains.
2. A pure prompt adapter returns every scenario's exact existing wording in its existing three categories, with no duplicates or invented prompts.
3. A pure run adapter preserves the same hops, turns, HTTP response, trace IDs and disclosed token evidence supplied by Details. Empty input yields an explicit no-run/no-token state.
4. Mock and stubbed Real permit/refusal/hold/UNKNOWN records retain their exact outcome and provenance. Real tests fail if Real routing/evidence mapping is removed. The gateway boundary must return the same redacted evidence contract the browser consumes, not merely log it.
5. Deriving data performs no fetch or transfer. No token is fabricated; masked credentials stay masked. Removing `buildRealResponse` at the boundary must fail a server integration test.
6. Reload, Start over, restored refusal and settled Real outcome protections remain lab-owned and covered by their existing regressions.
7. Full tests, build, doctor, pins, security, standards and available browser checks run; exact committed diff receives independent review; PR stays unmerged.

## Unhappy paths
- Empty/malformed records stay inert and claim no execution.
- Missing tokens say so; secrets are never generated for display.
- Real UNKNOWN/refused outcomes never become PERMITS.
- Consumer cleanup must not remove generic resume or token-evidence behavior.
- `ConsoleViews` not published: stop before view wiring, report `BLOCKED: kit, ConsoleViews not published`.

## Out of scope
Any Console/Classic implementation, guessed shared-kit API, vendored-file edit, live Real call, Privilege object, credential, deployment, merge, submodule or recording.

## Protected / must not break
One persistent AgentColumn/run, existing Details tabs, Mock/Real honesty, Start over and reload safety, redacted hops, Run file import/export byte semantics.

## Verification plan
Failing-first adapter and default-Details tests, focused and full suites, production build/doctor/pins/security/standards, stubbed Mock and Real tests, isolated Mock browser proof of Details plus long/refusal/empty states where preparation permits. Air is unavailable, so heavy checks run locally one at a time. Exact-diff independent review precedes a normal push.

### Verification — 2026-12-08

- Focused suite: 59/59 initially, then **170/170 across five files** after the exact-diff review repairs. The first review's three P2 findings (malformed containers, duplicate replay/receipt categories and tokenless message) were reproduced **2 failures/4 passes** and repaired. The second review's sparse-array P2 was reproduced **1 failure/5 passes** and repaired by validating a dense snapshot of every indexed position; valid evidence arrays retain their exact references. Real API boundary suite: 5/5. Mutating client-side Real routing killed four tests; restoring it returned the focused suite to green. Removing `buildRealResponse` killed two API tests; restoring it returned the API suite to 5/5.
- Full suite after the first two review rounds: **208 server, 1,321 web in 68 files, and 37 script checks**, zero failures. Build after both repair rounds: **736 modules**. Doctor (before this pure-data repair): 14 checks.
- Story and run-observability pins, canonical stylesheet, attribution and 260-commit gitleaks scans passed. Production audit: 0 vulnerabilities. Agent criteria 24–28 pass; criterion 29 remains report-only.
- An isolated OrbStack image booted with no env file in Mock: `/api/info` reported Mock, canonical Story responded, and a $2,500 call returned 403 DENY with three hops. The owned container was stopped.
- The Details-only Chromium proof passed 23 checks: default/empty Details, a long permit, reload, Story continuity, terminal refusal/reload, Start over, 1600px and 375px in light and dark, with no page errors. Screenshots: `/private/var/folders/mr/z8wwjmr13c30csw2p9btb1q00000gp/T/opencode/hitl-console-browser/`.
- `ConsoleViews` is not coordinator-published. No guess at its API and no lab-owned Console: **BLOCKED: kit, ConsoleViews not published**. Live Real, owner-only gateway verification, recordings and deployment remain outside this preparation.
