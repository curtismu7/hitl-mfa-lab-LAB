# HITL final-UI refresh and bounded rollout spec

**Status:** draft  **Owner:** curtismu7  **Tier:** 2

## Goal
Vendor the approved canonical shared packages into HITL, repair only the remaining app-owned defects, and prove the finished Mock application before its separately authorized merge, submodule pin and local Docker publication. Then run exactly one app at a time from sweep groups 1, 3 and 4.

## Acceptance criteria
1. Every vendored destination copied from the current canonical package is byte-identical with valid pins; no shared-file override or weakened checker is added.
2. A browser regression demonstrates each repaired app-owned defect before and after its minimal repair, including populated-state contrast.
3. Existing Real contracts, receipts, all nine scenarios, recorder IDs, mode switching, observability and six evidence views retain their tests and behavior.
4. The lab gate, build, doctor, content pack, talk track, pin checks and CI succeed with actual counts and no new dependency advisories concealed.
5. Production Chromium covers all approval outcomes, six views, light/dark Story, keyboard, reduced motion, and 1600/1440/1024/900/768/375 widths; screenshots are inspected and geometry/accessibility results are retained.
6. The known phone Story target intersections and ten populated contrast nodes are measured again after canonical refresh. Every remaining applicable failure is disclosed; no force-click, shared override, or "done" inference from reaching the closing slide.
7. A read-only independent reviewer receives the complete exact patch. A separate post-merge gate and browser check precede the metarepo pin and local OrbStack Docker run.
8. HITL is available through `https://local.ping-devops.com:8443/hitl-mfa-lab/`, normal Shelf controls work, Mock/Real availability is unchanged, and the browser verifies content rather than HTTP 200 alone.
9. The sweep does not begin until the owner explicitly approves HITL's finished appearance and all shared/fleet preconditions in `docs/NEW-UI-2-SWEEP.md` pass.

## Unhappy paths
- Missing or stale vendored pin: stop the candidate; repair the copy/manifest from canonical `main`, never hand-edit the destination.
- Failed approval, Retry/Reset race, malformed import, duplicate receipt and BOUND denial: preserve actual verdicts and existing focused coverage.
- Missing Real configuration: remain honestly Mock with Real unavailable; do not read credentials or reset the owner's configuration.
- Expected pending-approval HTTP 403: distinguish this designed response from unrelated JavaScript/resource errors.
- Obscured phone control or failed keyboard/axe check: record the target and screenshot; do not waive it as visual acceptance.
- Air unreachable/high local load: use focused checks and CI; do not start a full local build or claim Air results.
- Shared defect repeated in two sweep apps: stop the batch and request a reviewed canonical fix.

## Out of scope
Hosted/SE deployment, real tenant/device/SMTP/OTP configuration, video recording/publication, more than the first three-app sweep, force-pushing, editing vendored sources in any lab, or weakening safety/accessibility checks.

## Protected / must not break
Authorization decisions and denial semantics, one-use amount-bound receipts, async Reset/retry guards, exact API routes, Real-mode behavior, exported/imported evidence, recorder selectors, canonical packages, the six-view app wrapper, and existing independently merged histories.

## Verification plan
HITL: focused red-green tests, full gate via CI or permitted fallback, production Chromium route/Story/accessibility matrix, independent exact-patch review, green lab CI, owner visual review, authorized merge and post-merge check, canonical submodule pin PR, then one OrbStack container rebuild with before/after setting names and proxied browser proof. Sweep: determine candidates from source files and existing records, check occupancy, prepare one app at a time, and stop after three.
