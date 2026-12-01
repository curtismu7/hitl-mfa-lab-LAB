# Final UI conversion: hitl-mfa-lab-LAB

Date: 2026-12-01 (updated through B2)  
Standard: AI-DEMO-Standalone `docs/specs/2026-11-29-final-ui-standard.md` @ `55618516cc27ddd5fa74a993890eae7ff5c572d1`  
Branch: `final-ui/hitl-pilot`  
PR: PENDING — open only after the final implementation, verification and independent review.  
Classification: agent run **runner** · business story **yes** · Story **yes** · recorder **yes**  
State at the end: **IN PROGRESS — checked rows only; no complete claim**

## Checklist

- [x] **B0 Inventory, compatibility and safety:** `docs/specs/2026-12-01-final-ui-conversion.md` records the routes, test IDs, receipts, approvals, async ownership, Story and Real contracts. PR #94 is merged. Baseline passed **183 server tests, 773 web tests, build and doctor**. Baseline and commit `604690e`; prerequisite safety repairs in `dd19ba0`.
- [x] **B1 Palette and shared packages:** 97 files vendored byte-for-byte from canonical origin/main at `55618516cc27ddd5fa74a993890eae7ff5c572d1`; 94 canonical package entries compared equal. Palette and `th-bridge` are present; `motion@14.14.0` is pinned; canonical `Beat`, Flow, evidence and diagram stepper are used without lab-vendored edits. **183 server tests, 773 web tests, 36 bridge/standalone tests, production build and doctor passed** at `ff7299a`. Known pre-existing UI-pattern advisories remain Diagram P9/T5. Pin and CSS checks pass; a recorder 10-second expectation was corrected to the owner's 15-second canonical cap, with only the app-owned test changed.
- [x] **B2 AirGuard and nine-scenario runner:** airline is the default and four packs remain selectable. The committed spec's names are used: `AirGuard Airline`, `AirGuard Clinics`, `AirGuard TravelPay`, `flight-recovery-agent`, `airguard`, and `AirGuard Operations - Flight Irregularity Operations`. This is the measured `AirGuard Airline` spelling from the spec, next to the canonical pack's `AirGuard Airlines` name; recorded for owner review, not silently conflated. The engine/tool remains `create_transfer`; no Real identifier or gateway path changed. The ninth `$120 ALLOW` is a genuine engine PERMIT; BOUND is not filtered or substituted. Generated talk track and content pack updated.
- [ ] **B3 Header:** compact one-row/shared `TopMenu`, brand and workspace, one View menu, moved selectors; browser evidence pending.
- [ ] **B4 Mode dialog:** retained shared implementation; final title/workspaces and browser verification pending.
- [ ] **B5 Agent run:** Flow default and docked approvals are implemented; focused runner tests passed. Six views, the extra Raw-event adapter (not a vendored edit), Swagger-shaped mock actions, Decisions, export/import and final browser checks remain pending.
- [ ] **B6 Story:** current canonical package present. Invocation-time retry announcements and async fixes in `dd19ba0`; browser and recorder traversal remain pending.
- [ ] **B7 Ping names:** no vendored lane-label modifications. Canonical glossary review and browser evidence pending; shared lane-label override is **PARKED: owner decision §9.4-2**.
- [ ] **B8 Gate, Diagram and Talk track:** existing routes and anchors retained; compact composition, Draw control, run links and browser checks pending. Talk-track generation passes.
- [ ] **B9 Recorder/e2e:** selector audit and rehearsal pending. Must run only on an isolated server this worktree starts; never 7680 or a tenant.
- [ ] **B10 Docs and registry:** started; final README/CLAUDE/shelf consistency and this record's evidence pending.
- [ ] **B11 Verification:** final full test counts, build, doctor, pin/drift/CSS checks, browser responsive/theme/reduced-motion/keyboard/accessibility coverage, import/export bytes, Story, recorder and screenshots pending. Independent final-diff review and owner visual approval **PENDING**.

## Fresh B2 evidence (2026-12-01)

- `air-test . -- node --test test/api.test.js` -> **exit 3**, Air hostname unresolved. Fell back locally per rule.
- `node --test test/api.test.js` (from `server/`) -> **23 passed, 0 failed**. Includes four verticals, default AirGuard, nine scenarios and the actual `$120` PERMIT with no invented receipt or held hop.
- `npx vitest run src/AgentRunTab.test.jsx` (from `web/`) -> **30 passed, 0 failed**. Includes BOUND's actual `$600` request, every approval kind, non-2xx refusal/error rules, Reset races and Replay.
- `npx vitest run src/App.test.jsx src/returnLink.app.test.jsx` (from `web/`) -> **73 passed, 0 failed**. Includes default-airline diagram requests and hand-off defaults.
- `npm run talk-track` -> generated `docs/talk-track.md`.
- `npm run content-pack` -> generated `content-pack.json`; validator reports **valid**, nine scenarios.
- Failing-first record: original new expectations failed before implementation (server expected 9 vs 8 and runner lacked BOUND). The focused run also caught the incorrect new test assumption that a normal permit returns `receipt: null`; changed the test to assert no `receipt` field because that is the preserved API contract.

## Parked and unresolved

- Visual approval: **PENDING**, needs owner screenshots/MP4 review. The initial builder browser check is still pending and must not be implied by passing unit tests.
- Independent review: **PENDING**, on the actual final diff. Required to include unsuccessful Approve/Decline, generation-based Reset (including Replay/unmount), and invocation-time Story retry events.
- Live Safari, measured axe, production-path limitations, native fullscreen and Real/SMTP/OTP setup: **PENDING or N/A only after verification**; no tenant/Real operation authorized.
- Six evidence tabs versus canonical five: implement Raw event in an app-owned wrapper only; do not modify canonical evidence files. Swagger-shaped actions are UI descriptions of a mock/raw request, not new executable server calls.
- Air testing: unavailable at B2; local fallback used. Retry for the final heavy checks.
- Deployment, commit merge and re-recording: not authorized.

No credentials were created. No .env was read. No live server, tenant or container was used.
