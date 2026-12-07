# Consumer-first agent and Real-path integration — Phase B spec

**Status:** verified implementation for Mock/stubbed paths on draft PR #114; live Real remains owner-only. Canonical source main is `8f56a3dee38b4e0561bdddec22e99d83e023e2c0`. The final review found two lab-owned restore defects: a second reload could repeat an unfinished/declined turn, and a completed custom amount blocked auto Story. The final race repair preserves the saved approved reply through scenario, transfer, approval and evidence-reveal windows, and withholds Story until restored-turn settlement. Fresh checks: 207 server and 1,359 web tests across 68 files pass; root scripts are 36/37 only because both byte-correct pinned `storyPhrases.js` copies contain the canonical retired agent label. Production build (745 modules), isolated free-port 7688 doctor, Story/run-observability pins, 105 applicable scoped canonical byte comparisons, 14 pin-history checks, criteria 24–29, four-page UI checks, history security/attribution scans, four desktop/mobile consumer flows, four Story walks and 115-second unattended Story Play pass. A focused production regression adds 22 checks over two reloads of held, declined, pending and failed turns and custom-amount Story; a delayed-consent/rapid-reload harness adds 26 checks over raw-storage preservation, one receipt retry pair, rapid reload and Story settlement. The optional browser-runner filters exclude only intentional 428/403 resource messages. The pinned-kit root test remains **BLOCKED: kit** (canonical fix required). Independent replacement exact-diff review is pending on this verified product tree; owner-only live Real verification remains pending and B7 recordings remain PARKED. No deployment, submodule change or merge is authorized.
**Tier:** 2  
**Scope:** B1–B6 and B8 auto Story. The owner's newer handoff supersedes this spec's earlier B8 parking. B7 recordings remain explicitly PARKED despite `shared/recordings` having since reached the shared main, and no recording is implemented or captured. Auto Story replaces the hand-written Story without re-recording the published video.

## What and for whom
SEs and customers open a small PingAir site with the same refunds agent in a corner panel. They can expand it to a full-page chat or open the existing Agent + Evidence details page without remounting or rerunning it. Existing Transfer gate, Diagram, Run file, Talk track, Help, Reset and business selector remain available. B8 replaces the hand-written Story with the shared auto Story after its prerequisite reaches main. In Real mode the agent uses the lab's existing gateway call path with upstreams stubbed in tests; no live tenant call is made during implementation.

## Implementation
- Re-vendored `agent-run`, `top-menu`, `evidence`, `run-observability`, `story` and `hop-detail` byte-for-byte from canonical main `8f56a3dee38b4e0561bdddec22e99d83e023e2c0` (including the follow-up #1130 run-observability CSS/pin update). The required copies match the canonical files and their pins; `shared/recordings` is deliberately excluded. No unmerged branch bytes were accepted.
- Put `ConsumerViews` around the one `AgentRunLayout`/`AgentColumn`, with data-only `web/src/site.js`. The shared `ShellBar` provides the only header, theme control and consumer/details switch.
- Keep run, reveal, turns and human-beat ownership in `AgentRunTab`. Export a stable run controller for App's view wiring without composing any consumer view in the lab.
- Use `useChatResume`: text-only reload, Mock-only rebuild, no held/working restoration and no Real POST on reload. Start over denies an open hold through the product deny before clearing.
- Route Real sends through `POST /api/privilege/real/call`; map the returned real gateway trace into `demo-hop/1`, preserving redaction and honest executed/refused/held/unknown outcomes. A Real hold requires approval in the owner's Privilege/PingID product; the lab never approves it locally. Start over stops waiting and clears local state without inventing a gateway approval or denial API.
- Tests set `VITE_START_VIEW=details` so legacy details suites keep their intent. Add consumer-view, resume, shell and stubbed-Real regressions before implementation.

## Views and preserved surfaces
| Existing surface | Phase B location |
|---|---|
| Agent chat and five evidence views (Sequence by default) | Details view, same conversation/run as site panel and full chat |
| Transfer gate scenarios and its Real controls | Header tab on details view, unchanged |
| Diagram, Run file, Talk track, Help | Existing tab/dialog/control, unchanged |
| Brand/cast/prompt data | AgentRunTab plus data-only `site.js`; every site prompt is verbatim |
| Mode notice and other overlays | `ConsumerViews.overlays`, mounted once across views |
| Hand-written Story | Retired `storyScript.js`, `storyWiring.js`, `StoryRoot.jsx` and their tests; `ConsumerViews.story`/`useAutoStory` plus `/api/story` now generate the walk |

## Acceptance criteria
1. Site opens with docked agent; site controls send only exact listed prompts.
2. Expand/back and Show details/Consumer view preserve one agent and make no run POST.
3. Consumer finished turns have no steps, outcome tag or Now line unless Show each step is enabled; Ping mark works only while running.
4. Exactly one shared ShellBar and one theme control in every view; no lab rules for kit-owned selectors.
5. Text-only reload has no JWT-shaped data; Mock rebuilds once, Real posts nothing, and held/working turns never return as holds/work.
6. Allowed, refused and held Real calls produce Real hops, redacted tokens, no unexpected upstream hosts, and render in site/full/details with `/api/info` stubbed Real. Tests fail if Real routing is removed.
7. Start over calls the existing product deny before clearing a simulated hold. Real holds expose no local approve control; Story never approves any hold in Real.
8. Full tests, e2e/checks and desktop/mobile light/dark browser checks pass; all edited copies are re-vendored and pins pass.
9. Independent reviewer sees the exact diff; PR contains test output, screenshots and five Self-check items including Real-branch red-proof and the owner's pending live check.

## Unhappy paths
- Unclear text asks a question and sends nothing.
- Network/policy failures stay visible; unknown Real answers never claim execution.
- Start-over deny failure leaves the conversation intact with the shared retry message.
- Missing/throwing session storage leaves a usable in-memory chat.
- Real unconfigured returns the existing 409 and does not call an upstream.
- A reload during a Real or held turn cannot repeat the call or reopen an approval.

## Out of scope
Live Real/tenant calls, tenant objects or credentials, recordings, video re-recording, deployment, merge, submodule pin and Privilege-object changes. Polaris reply generation is out of scope.

## Recorded conflict
The older lab `CLAUDE.md` says the Agent run tab is always Mock. The 2026-12-07 consumer-agent handoff explicitly wins and requires the same agent in Mock and Real. The existing real gateway endpoint, netguard, trace redaction and Transfer gate remain intact.
