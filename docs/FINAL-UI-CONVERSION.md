# Final UI conversion: hitl-mfa-lab-LAB

Date: 2026-12-01 (updated through B6)
Standard: AI-DEMO-Standalone `docs/specs/2026-11-29-final-ui-standard.md` @ `55618516cc27ddd5fa74a993890eae7ff5c572d1`
Branch: `final-ui/hitl-pilot`
PR: PENDING — open only after the final implementation, verification and independent review.
Classification: agent run **runner** · business story **yes** · Story **yes** · recorder **yes**
State at the end: **IN PROGRESS — checked rows only; no complete claim**

## Checklist

- [x] **B0 Inventory, compatibility and safety:** `docs/specs/2026-12-01-final-ui-conversion.md` records the routes, test IDs, receipts, approvals, async ownership, Story and Real contracts. PR #94 is merged. Baseline passed **183 server tests, 773 web tests, build and doctor**. Baseline and commit `604690e`; prerequisite safety repairs in `dd19ba0`.
- [x] **B1 Palette and shared packages:** 97 files vendored byte-for-byte from canonical origin/main at `55618516cc27ddd5fa74a993890eae7ff5c572d1`; 94 canonical package entries compared equal. Palette and `th-bridge` are present; `motion@14.14.0` is pinned; canonical `Beat`, Flow, evidence and diagram stepper are used without lab-vendored edits. **183 server tests, 773 web tests, 36 bridge/standalone tests, production build and doctor passed** at `ff7299a`. Known pre-existing UI-pattern advisories remain Diagram P9/T5. Pin and CSS checks pass; a recorder 10-second expectation was corrected to the owner's 15-second canonical cap, with only the app-owned test changed.
- [x] **B2 AirGuard and nine-scenario runner:** airline is the default and four packs remain selectable. The committed spec's names are used: `AirGuard Airline`, `AirGuard Clinics`, `AirGuard TravelPay`, `flight-recovery-agent`, `airguard`, and `AirGuard Operations - Flight Irregularity Operations`. This is the measured `AirGuard Airline` spelling from the spec, next to the canonical pack's `AirGuard Airlines` name; recorded for owner review, not silently conflated. The engine/tool remains `create_transfer`; no Real identifier or gateway path changed. The ninth `$120 ALLOW` is a genuine engine PERMIT; BOUND is not filtered or substituted. Generated talk track and content pack updated.
- [x] **B3 Header:** app-owned compact one-row/shared `TopMenu`, AirGuard brand/workspace, one View menu, Shelf, Story and business-pack controls. Repeated compact Menu retains all functionality, closes on section/Story selection, and supplies the guarded Mode selector. Display choices persist in `hmlab.theme` / `hmlab.fontSize` with safe unavailable-storage defaults. **80 focused tests and build pass; nine-width isolated-Mock browser walk and stylesheet/Story pins pass.** No vendored file changed.
- [x] **B4 Mode dialog:** retained shared implementation and honest existing Mock copy. Fresh launch, keyboard dismissal, per-session suppression, Story suppression, opening the gate from Story, and desktop/390px containment verified on isolated Mock. **6 focused DOM tests pass; desktop/phone screenshots inspected.** No vendored edit or Real/tenant call.
- [x] **B5 Agent run:** app-owned `RunEvidence` composes Flow (default), Timeline, Movie reel, Topology, Tokens, and a sixth Raw-event view around unchanged canonical views. Shared right-side detail drawer, documentation-only request shape, optional Decisions, canonical save and richer JSON/Markdown export/import are implemented. **55 focused tests, production build, canonical package checks and four-width isolated-Mock browser walk passed**; evidence below. The Flow-to-drawer wiring test failed before its fix and passes afterward.
- [x] **B6 Story:** current canonical package remains byte-identical. App-owned script/wiring supplies five chapters, selected spotlights, measured header proof placement, gate-only simulated hop counts, and prompt steps. Story startup reports an actionable error, invalidates sibling-tab state while switching to the gate, and Exit returns coherently to Demo. **Full mock walk reached done; seven dark/playback/Reset checks passed; final focused-test and playback details below.**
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

## B3 evidence (2026-12-01)

- `npx vitest run src/App.test.jsx src/shellNav.css.test.js src/shellPrefs.test.js src/returnLink.app.test.jsx` (from `web/`) -> **80 passed, 0 failed** across four files. Includes the compact Menu's tab/Story selection, unconfigured Real refusal, unavailable-storage preference defaults and test isolation.
- `npm run build -w web` -> **passed**; existing over-500kB chunk warning remains.
- Production app on isolated `127.0.0.1:7685` (isolated HOME and nonexistent env path) -> **9/9 widths passed**: 1792, 1600, 1440, 1400, 1280, 1024, 900, 768, 390. No horizontal page overflow or browser JavaScript errors; measured headers **57–63.15625px**. Compact Menu, tab/Story selection and exit, business-pack switch, and persisted dark/large preferences passed. Screenshots at 1280 and 390 inspected; the other widths were also captured. This is a fixture browser run, not owner visual approval.
- The browser corrected two initial sheet issues: hidden-row overflow and a duplicate Story toggle notifying Demo on unmount. App code now reads the initial Story preference and uses the canonical toggle's explicit `story:view` event; vendored packages are unchanged.
- `scripts/check-ui-standard.sh` with the explicit canonical stylesheet path -> **passed**, pinned and canonical. `node scripts/story-checkPin.mjs .` -> **story pin ok**. Targeted `detect.mjs` -> **no findings**.
- General CSS scan retains the pre-existing vendored Story `!important` report; UI-pattern scan retains advisory P10/H1/T5 on gate/talk/agent, P9/P10/H1/T5 on diagram and S1 on gate. Full B11 review remains.
- The isolated fixture supplies no Shelf URL, so no Shelf link is expected there; configured Shelf header/sheet composition is covered in the focused DOM test. No tenant or Real operation was used.

## B4 evidence (2026-12-01)

- `npx vitest run src/App.test.jsx -t 'mode modal'` (from `web/`) -> **6 passed, 0 failed**.
- Isolated-Mock browser checked an unseeded session at 1440px and 390px: `MOCK`, full simulation text, focus on Got it, Escape/Enter dismissal, session-seen storage, no modal on ordinary reload, and suppression during and after Story. Dialog bounds were **448×288.125 at 1440px** and **358×338.5 at 390px**, wholly inside both viewports. Both screenshots inspected; no overflow.
- No product or vendored file changed for B4. Real modal wording/change behavior remains covered by the DOM fixture only; the isolated Mock server and no-tenant rule prohibit a live Real check.

## B5 evidence (2026-12-01)

- `npx vitest run src/AgentRunTab.test.jsx src/runEvidence.test.js src/agent-run/FlowView.test.jsx src/agent-run/reveal.test.js` (from `web/`) -> **55 passed, 0 failed** across four files. Includes six views, real HTTP-answer exports versus response-less canonical imports, malformed-file recovery, hold invalidation, Flow-to-drawer/Escape/focus restoration, preserved approval/retry and Reset regressions.
- Failing-first repair: the new Flow drawer regression failed with no `run-detail-dialog` before `RunEvidence` passed its own select callback to Flow; afterward the isolated test passed. A combined run found the preceding test had left Raw selected; the new test explicitly chooses Flow rather than relying on leaked localStorage.
- `npm run build -w web` -> **passed**; existing over-500kB chunk warning remains.
- Isolated Mock on `127.0.0.1:7686` with isolated HOME and nonexistent env path, confirmed `source: mock`: **1440, 900, 390 and 360px passed**. Six nonempty selected-run views, neutral one-row tabs, no overflow, no browser JavaScript errors. Flow's detail opens, Escape closes it and restores focus to the selected frame; unknown request operations report no request. Screenshots at all four widths and the desktop six-view sequence were captured and the Flow, Raw and narrow detail screenshots inspected.
- Actual download bytes: JSON **9,502 bytes**, Markdown **8,917 bytes**. JSON preserves the real HTTP response and two disclosed hops; Markdown contains Raw event. Three import paths passed: canonical response-less JSON does not invent a verdict, rich JSON preserves its recorded verdict, malformed JSON preserves the live run. Imports and mock-operation documentation made **zero additional API calls**. Leaving an import restores a completed run without re-execution.
- `scripts/check-ui-standard.sh` with canonical `55618516...` stylesheet -> **passed**. `scripts/check-pins.sh` -> **all 11 pins OK**. A byte compare found **89 canonical files equal** in the named shared packages. `check-ui-patterns` remains advisory-only with pre-existing P10/H1/T5 on gate/talk/agent, P9/P10/H1/T5 on diagram and S1 on gate; no new rule was reported for the composition.
- General `check-css.sh` remains red only on the canonical vendored Story `!important` (pre-existing and documented at B3); its colour-literal, mock-pack, media-query, italics and camelCase checks pass. It is not silently waived or edited here.

## B6 evidence (2026-12-01)

- App-local composition is intentional: `storyScript.js` supplies the five consecutive chapters and selective target spotlight; `storyWiring.js` maps only `hmlab:gate-proof` (`{ id, ran, decision, origin }`) into canonical `proofCounts` and measures the shell header. No raw traces, cross-tab hops, invented consent claims, or new exported shared component. `web/src/story/` remains pinned and unmodified, including its **77 canonical tests**.
- Canonical `walk.py` on the isolated Mock fixture reached **done**: **10 bubbles, 4 slides**, no `layout_flags` or warnings, with Back, Escape, and modal suppression exercised. The gate's permitted retry ended with **5 hops, 1 allowed, 0 refused**; initial hold evidence is informational rather than a refusal. Screenshots including the target spotlight, chapter rail, phone approval and finished proof were inspected. Exit status **1** only because the expected simulated `403 pending_approval` resource error was recorded; this is not called a clean-console run.
- The bounded dark/playback round passed **7/7**: Next stays on a slide without Play, timed advance, frozen Pause/Resume, manual takeover, Exit/reopen, and Reset + host-reset invalidating the previous proof. Dark opening and cleared-proof screenshots inspected. The only console error is again the expected mock 403.
- Failing-first repairs, each with regression coverage: (1) an old arrow `onComplete` cleared a newer run's geometry; the player now checks its run generation before restoration or a pulse. (2) Story's Exit left the parent's boolean set; Exit now explicitly sets it false and a two-cycle shell test covers this. (3) The Story root startup helper shows an actionable exit if the gate never appears and adopts no background Agent-run in-flight state. (4) An initial production chunk did expose a helper-scope mistake, `host is not defined`; the mounted host adapter is now a ref, and the subsequent real production-browser check covered every Story control above.
- Focused final group: `npx vitest run src/storyWiring.test.js src/App.test.jsx src/story/story.test.jsx src/components/arrowPlayer.test.js src/AgentRunTab.test.jsx` -> **209 passed, 0 failed** across five files. Includes gate hold/DENY/PERMIT proof, immediate stale-hop invalidation, canceled startup, repeated Story exit/reopen, approval receipt/replay and async Reset safety. `npm run build -w web` -> **passed**, with the existing over-500kB chunk warning.
- `node scripts/story-checkPin.mjs .` -> **story pin ok**; all **10 vendored-source destinations** compare byte-for-byte equal to the canonical package subset. The compare originally enumerated 27 canonical-shared files and correctly differed on unvendored docs/tools/support tests; this was corrected to the package's explicit nine-source/ten-destination map. No canonical `Beat`, reveal, Story, overlay, or evidence file was edited.
- Final canonical `play.py`: report `/private/var/folders/mr/z8wwjmr13c30csw2p9btb1q00000gp/T/opencode/hmlab-b6-play-verified.json`. `next_mode_stays_put`, `moved_on_after_hold`, `pause_froze_it`, `resume_works`, and `manual_click_stopped_play` are all **true**; unattended traversal reached **done in 166 seconds**. Process exit **1** only because of the two expected simulated `403 Forbidden` resource records: functional pass, **not clean-console**. Earlier intermediate runs exposed the shell Exit bug and also one transient tool `inner_text` timeout during slide replacement; neither is concealed as a clean earlier pass.

## Parked and unresolved

- Visual approval: **PENDING**, needs owner screenshots/MP4 review. B3 has measured builder browser evidence; complete app visual approval must not be implied by focused unit/browser checks.
- Independent review: **PENDING**, on the actual final diff. Required to include unsuccessful Approve/Decline, generation-based Reset (including Replay/unmount), and invocation-time Story retry events.
- Live Safari, measured axe, production-path limitations, native fullscreen and Real/SMTP/OTP setup: **PENDING or N/A only after verification**; no tenant/Real operation authorized.
- Six evidence tabs versus canonical five: implement Raw event in an app-owned wrapper only; do not modify canonical evidence files. Swagger-shaped actions are UI descriptions of a mock/raw request, not new executable server calls.
- Air testing: unavailable at B2; local fallback used. Retry for the final heavy checks.
- Deployment, commit merge and re-recording: not authorized.

No credentials were created. No .env was read. No live server, tenant or container was used.
