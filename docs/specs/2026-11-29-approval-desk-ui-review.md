# Approval desk: what was built and tested, for a UI-standards review

Date: 2026-11-29. Status: draft PR for review, Tier 1 prototype (not for merge or deploy).
Repo: `curtismu7/hitl-mfa-lab-LAB`. PR: #87. Branch: `shadcn-approval-desk`. Base: `bfb5f73` (main when branched).
Worktree: `/Users/cmuir/Development/hitl-mfa-lab-LAB-wt/shadcn-desk`.

Written for: an agent reviewing this change against the family's UI standards. It says what exists, how it was tested, what was NOT checked, and where to look. Nothing here is a claim of conformance: the reviewer decides.

## 1. What was added

A new **Approval desk** tab in the HITL MFA lab. One page shows the whole human-in-the-loop flow: the agent's request, the policy band it lands in, the approver's prompt, the single-use amount-bound receipt, and the ways to misuse a receipt. It is built with React, Vite, Tailwind CSS v4 and shadcn/ui-style components, and it calls the lab's real mock API (nothing is scripted client-side).

What a person can do on the page:

1. Pick an amount (slider or four presets, one per band). The four bands come from `GET /api/policy` (confirm $250, MFA $500, hard ceiling $2,000 at the time of writing), not from the page.
2. Pick how the approver is asked: **By amount** (the bands decide), **PingID push**, or **CIBA phone approval**. The last two are a declared step-up (`step_up_method`), which the lab applies at any amount below the hard ceiling.
3. Send the agent's request. The server answers PERMIT, DENY, or a held call (428).
4. As the approver: approve or deny (consent), enter the mock device code (MFA), answer the mock phone (push, CIBA), or let a CIBA request expire.
5. As the agent: execute with the receipt, raise the amount by $100, or replay the call. The real server sends the last two back to a person.

States implemented: empty start, pending consent, pending MFA, pending push, pending CIBA, granted (receipt shown, 5-minute countdown), done, blocked by policy (deny), refused by the approver, expired (push or CIBA), inline error, loading, and a Real-mode note (the desk always runs the mock gate).

## 2. Files (all under `web/` unless noted)

| File | Purpose |
|---|---|
| `src/desk/ApprovalDesk.jsx` | The page: state machine, API calls, all views |
| `src/desk/bands.js` | Pure helpers: policy edges to four bands, slider mapping, presets |
| `src/desk/desk.css` | Tailwind v4 entry: theme, utilities (unlayered), `@source` limits, token mapping, scoped base styles |
| `src/components/ui/{button,card,badge,slider}.jsx` | shadcn-style components (cva, tailwind-merge, Radix slot and slider) |
| `src/lib/utils.js` | shadcn `cn()` helper |
| `src/desk/ApprovalDesk.test.jsx`, `src/desk/bands.test.js` | Tests |
| `src/App.jsx` | Adds the `desk` tab and a lazy import (the only change to existing UI code) |
| `vite.config.js` | Adds `@tailwindcss/vite` and the `@` alias |
| `jsconfig.json`, `package.json`, root `package-lock.json` | Alias for editors; 8 new dependencies |

New dependencies (all checked for licence, maintenance and React 18 / Vite 6 compatibility): `tailwindcss` and `@tailwindcss/vite` 4.3.5 (MIT), `class-variance-authority` 0.7.1 (Apache-2.0), `clsx` 2.1.1, `tailwind-merge` 3.7.1, `@radix-ui/react-slot` 1.5.0, `@radix-ui/react-slider` 1.6.1 (MIT), `lucide-react` 1.84.0 (ISC). `npm audit --omit=dev`: 0 vulnerabilities. The dev tree has 3 advisories, all in vitest 3.2.7, which is already on main.

API calls the page makes (helpers in `src/api.js`, routes in `server/src/app.js`): `GET /api/policy`; `POST /api/transfer` (with `step_up_method` when declared, and `X-Hmlab-Retry` on retries); `POST /api/consent/respond`; `POST /api/mfa/challenge` and `/api/mfa/verify`; `POST /api/mfa/push`, `POST /api/mfa/push/:id/respond`, `GET /api/mfa/poll/:id`; `POST /api/ciba/bc-authorize`, `/api/ciba/respond`, `/api/ciba/expire`.

## 3. How it coexists with the rest of the lab

The lab already has pinned, byte-for-byte vendored UI (agent-run, diagram-kit, floating-dialog, JsonPane, VerifyMark, run-observability, gateway-trace, and `standalone-ui.css`). None of it was edited. The desk was built to sit beside it:

- Tailwind is imported **without its global reset** (`tailwindcss/theme.css` and `utilities.css` only) and scans only `src/desk` and `src/components/ui` (`source(none)` plus two `@source` lines).
- The tab is lazy-loaded, so its CSS (about 14 KB) loads only when the tab opens.
- Utilities are **unlayered and not marked important**: class selectors beat the lab's bare `button`, `h2`, `input` rules by specificity. The built CSS contains no `!important`.
- The desk's border/box-sizing reset sits in `@layer base`, so it loses to every utility and lab rule. A `:where()`-scoped margin reset ties with the lab's element rules.
- Breakpoints are overridden to the family's 600px and 900px (`--breakpoint-*: initial`). Only `lg:` (900px) is used.
- shadcn colour names are mapped onto the lab's shared tokens with `@theme inline` (for example `--color-card: var(--surface)`, `--color-primary: var(--accent)`, status colours from `--th-ok-*`, `--th-status-warning-*`, `--th-status-info-*`, `--th-deny-*`). The desk defines no palette and no colour literals.
- One solid red button on the page: **Send request**, which uses the lab's shared `.primary` class (red gradient, neutral grey when disabled), not Tailwind colours. Approve is a soft `secondary` button, Deny a `destructive` outline, Start over a bordered `ghost`.

## 4. What was tested, and how

**Automated (Vitest, jsdom, API mocked):** the `src/desk` suite is 24 of 24.
- `bands.test.js` (6): band construction, edge values, piecewise slider maths and round trip, one preset per band, dollar format, and **parity with the server**: at 13 amounts (0, 1, 249, 250, 251, 499, 500, 501, 1999, 2000, 2001, 2500, 3000) the desk's band equals the band implied by the server's own `evaluateAmountPolicy` decision (the server denies only ABOVE the ceiling, so exactly the ceiling is an MFA step-up).
- `ApprovalDesk.test.jsx` (18): consent flow with execute and replay sent back; raised amount sent back with the explanation; hard deny shows no prompt; MFA stays held on a wrong code then accepts; Real-mode note present in Real and absent in Mock; PingID push approve, deny ("No, it's not me") and expired (409); CIBA approve, let-it-expire, and approve-returns-expired; the method radio defaults to "By amount" and locks once a request is in flight (each push/CIBA test also asserts the agent really declared `step_up_method`); and five accessibility tests: the slider thumb has the name "Transfer amount" and a value text, state changes are announced in a status region (nothing on first load), keyboard focus moves to the approver card on a state change (not on first load), the demo-code hint is tied to the code field, and the scrolling decision log is focusable and named.

**Wider suites:** web 539 of 539 (28 files), run on the final code of this commit; server 175 of 175 (run earlier on this branch, no server code was changed); `video/test_story_bridge.py` 21 of 21 (it takes about 150 s under heavy load, over the 120 s timeout in `test/storyBridge.test.ts`; the check itself passes).

**Real browser (Playwright, Chromium) against the worktree server** (`PORT=7681 node server/src/index.js`, built `web/dist`), 1600x950 and 375 wide, light and dark:
- Consent: approve, raise by $100 (re-challenged), execute, replay (re-challenged).
- MFA: wrong code rejected, right code accepted, receipt countdown.
- Hard deny at $2,500; a declared method above the ceiling is still a deny.
- Push: sent at a $125 amount the bands alone would permit; raise, execute, replay, deny.
- CIBA: approve and execute; let it expire.
- Slider keyboard (End key reaches the top of the range).
- 375px: `scrollWidth` equals `clientWidth` (no horizontal scroll) for the consent and push views.
- Console: no errors other than the expected 428, 401 and 403 answers.
- **Leak check:** Transfer gate, Agent run, Diagram and Talk track screenshots, with and without the desk's CSS loaded, in light and dark at 1600x950, were pixel-identical (8 of 8), re-run on the final build (13 pixels differ in one 2 px strip of the Transfer gate in light: anti-aliasing noise).
- **axe-core 4.14.1** (run from a scratch folder, not added to the repo), tags wcag2a, wcag2aa, wcag21a, wcag21aa and best-practice, on the desk subtree in 10 states (draft, consent pending, granted, done, MFA pending, refused, push pending, CIBA pending, CIBA expired, deny) in light and dark: **0 violations** (it first found one, the unreachable scrolling log, now fixed). One check axe cannot decide (text on the red gradient button) was computed by hand: white on `#d20e0f` is 5.51:1 and on `#aa0005` 7.75:1, both above 4.5:1.
- **Reflow:** no horizontal scroll or unscrolled overflow in the desk at 320px, at 640px (the width of a 200% zoom on a 1280px window), and with the lab's root font at 18px (375 and 320 wide), in draft, push-pending and granted states.

**Repo checkers run:**
- `scripts/check-css.sh <lab>`: same result as main (FAIL: 11 colour literals, all in `tokens.css`; FAIL: 1 `!important`, already on main). Nothing from this branch.
- `scripts/check-ui-standard.sh`: OK (vendored `standalone-ui.css` matches canonical and its pin).
- `AI-DEMO-Standalone/scripts/check-ui-patterns.mjs <lab>`: 5 pages, 0 drift (the new tab counted, not enforced).
- gitleaks (pre-commit): no leaks.

## 5. How to reproduce

```
cd /Users/cmuir/Development/hitl-mfa-lab-LAB-wt/shadcn-desk
npm run build
PORT=7681 node server/src/index.js          # then open http://127.0.0.1:7681/#desk
cd web && npx vitest run src/desk --testTimeout=60000
```
Port 7681 is inside the lab's 7680 to 7689 range; 7680 is the running copy and must not be touched. If you start a server, stop it by its own PID after checking its working directory, never by port alone.

## 6. NOT done, NOT checked, or still open (reviewer: please look here first)

Not done:
- The lab-owned tabs (Transfer gate, Talk track, shell) are **not** migrated to shadcn. The owner chose "lab-owned tabs only"; it is not started. Transfer gate (`PolicyGate.jsx`, 895 lines) is what Story mode and many tests hang off, so it needs its own spec first.
- No Story-mode hooks or bubbles for the desk; no `data-testid` beyond `approval-desk`.
- `npm run ci:local` was not run. Tests ran locally, not on the Air (it was unreachable and this Mac was at load 300+).
- No independent `/code-review` of the diff yet.
- Screenshots are not attached to the PR (the GitHub CLI cannot upload images).
- **No screen-reader pass** (VoiceOver or NVDA). axe-core, keyboard checks and reflow were done; a human or screen-reader listen was not.

Not checked (no evidence either way):
- Whether the "one solid red primary button" rule is meant to count the lab shell's own red controls (Mode, Shelf).
- `GET /api/info` `source` and `realAvailable` after a rebuild (guide section 12, item 6) was not compared.
- Reduced motion: only the desk's fade-in (`.pop`) honours `prefers-reduced-motion`. The buttons, preset tiles, method radios and slider thumb use Tailwind `transition` classes (hover colour changes) that do not. Not browser-tested either way.
- Long names, very large amounts, i18n, text-spacing overrides (WCAG 1.4.12), and a slow or failing server (only the "server did not answer" error string exists; not exercised).
- The lab-proxy hostname rule: the worktree instance was driven on `127.0.0.1:7681` because a worktree copy is not behind the proxy.

Open, known to the author (also see Appendix A):
- **The method selector is `role="radio"` buttons without arrow-key navigation**, which the ARIA radio pattern expects. Tab and Space/Enter work.
- The preset amount tiles show the selected one by border only (no `aria-pressed`; the lab's own `button[aria-pressed]` style would turn them red).
- The radio buttons carry a `title` hint, which touch users do not see; the same note is also shown as text below.
- On 375px the five-step progress bar scrolls horizontally inside its own container (the page does not).
- The Tailwind `lg:` breakpoint is `min-width: 900px`, while the lab's own grids collapse at `max-width: 900px`, so at exactly 900px the desk is two columns and the lab's grids are one.
- No error boundary around the lazy-loaded desk: if its chunk fails to load, the tab renders nothing.
- Focus after "Start over" or "Try another amount" (state back to draft) is not moved; the pressed button is gone, so focus falls to the page.
- Wording shown from the server (for example a PERMIT reason that still says "requires human consent" after a receipt is spent) is the server's own text and was not edited.
- The shadcn card and the badge are each a second look beside the lab's own; see Appendix A.2 for the owner decision.

## 7. Standards to review against

The reviewer should read the current text of each, not rely on this list:

- `/Users/cmuir/Development/STANDALONE-RULES.md`: rule 19 (Mock, Real and a visible toggle), rule 24 (JSON panes, no capped panes), rule 27 (run observability), rule 30 (one palette, tokens only; rule T4 in `check-ui-patterns.mjs`), themes, 375px, no purple.
- `/Users/cmuir/Development/AI-DEMO-Standalone/shared/STANDALONE-UI-PATTERNS.md` and `shared/DEMO-STANDARD-MOCKS.md`.
- `/Users/cmuir/Development/AI-DEMO-Standalone/docs/AGENT-RUN-ADOPTION-GUIDE.md`: section 12 (browser verification at 1600x950 and 375, light and dark, reduced motion), 13 (look and feel: tokens only, no colour literals, no `!important`, no italics, breakpoints 600 and 900, one red primary button, every status a word, JSON through `JsonPane`), 14 (definition of done), 15 (mistakes already made).
- `STANDALONE-CSS-STANDARD.md` (the file `scripts/check-css.sh` enforces; locate it under `/Users/cmuir/Development`).
- The checkers: `AI-DEMO-Standalone/scripts/check-css.sh <lab>`, `scripts/check-ui-patterns.mjs <lab>`, and the lab's `scripts/check-ui-standard.sh`. Compare against main's baseline, which already fails two `check-css.sh` items.
- Accessibility: WCAG 2.1 AA (contrast, visible focus, keyboard operation, labels, status not by colour alone, reduced motion, touch targets). The `design:accessibility-review` skill applies.
- Global rules that apply to any follow-up work: no AI attribution anywhere; GitHub account `curtismu7`; work only in the worktree on its branch; Docker is OrbStack; a UI change is verified in a real browser.

## 8. Appendix A: automated pre-review (what an audit found, and what was done)

A read-only workflow (run `wf_ef58add9-eca`, 115 agents, about 44 minutes) did three things: it collected the checkable standards (75 items from 23 sources, plus 13 enforcing scripts), it audited the branch against each source group (one auditor per group, reading only the files this branch changed), and for every FAIL or WARN it sent two skeptics to try to refute the finding. Auditor verdicts: 24 PASS, 30 WARN, 15 FAIL, 3 CANNOT_VERIFY, 3 NOT_APPLICABLE. The auditors read code and documents; they did not run the page except where a finding says so. This appendix was generated from the workflow's own results.

**How to read the skeptic votes.** The harness counted a finding as confirmed when at least one skeptic upheld it. That is lenient, so this appendix splits them: **unanimous** (both skeptics upheld), **disputed** (one upheld, one refuted) and **refuted** (both refuted). Disputed findings are not settled; read the skeptics' reasons in the journal before relying on them.

### A.1 Fixed in this branch after the audit

| Finding | What was wrong | Fix |
|---|---|---|
| RULE-CLAUDE (2 of 2 skeptics) | **Functional bug.** The desk showed exactly the ceiling ($2,000) as Deny; the server answers a step-up there and denies only above it. A parity test now compares the desk with the server's own decisions at the edges. | `bands.js` `bandOf`; labels `$500 – $2,000` and `Over $2,000`; `bands.test.js` |
| CSS-20 | Text below 12px: band range labels (10px) and every badge (11px). | 12px (`text-xs`) for both; the labels wrap at 375px |
| CSS-21, STD-1 | `ghost` buttons had no visible border; `destructive` had a 50%-alpha border (below the 3:1 control-border rule). | `ghost` uses `border-input`; `destructive` uses the full danger colour |
| CSS-22, UIP-7 (part) | The primary button used its own colours and a 50% faded disabled state instead of the shared `.primary` look. | The default variant is the shared `.primary` class; other disabled buttons use the shared 75% opacity |
| A11Y-6 | Focus was lost on every state change (the approver card re-mounts and its buttons vanish). | Focus moves to the approver card on a state change (not on first load or a reset) |
| A11Y-8, UIP-11 (part) | The focusable slider thumb had no accessible name or value text (the label sat on a non-interactive wrapper); the demo-code hint was not tied to the field. | `aria-label` and `aria-valuetext` on the thumb; `aria-describedby` on the code field |
| A11Y-9 | No status announcements for state changes. | A status region (role=status) describes each state; empty on first load |
| axe-core (not in the workflow) | The scrolling decision log could not be focused, so a keyboard user could not scroll it. | `tabIndex=0` and an accessible name on the list |

### A.2 Unanimous findings still open

These are real differences from a standard, and most are **owner decisions**, not mistakes: no family document mentions Tailwind, shadcn/ui, Radix or lucide, so the standards neither allow nor forbid utility-class styling.

| Finding | Standard | What the audit found |
|---|---|---|
| `UIP-4` (FAIL) | STANDALONE-UI-PATTERNS 4 and 5 | The desk uses a stock shadcn card (12px radius, shadow, no 4px accent top edge) and a right-aligned flex row, not the family card and `.kv` grid. Decision: restyle the shadcn `Card` to the family pattern, or accept the difference. |
| `UIP-8`, `CSS-14` (FAIL, WARN) | UI-PATTERNS 10; CSS standard | App code restyles controls (button, input) with utility classes instead of the shared rules. Not a hard violation (no colours added, no vendored file touched) but it is a second control style. Same decision as `UIP-4`. |
| `AR-14.2` (FAIL) | Adoption guide 14, items 5 to 10 | Definition-of-done items not met: repo checks on the Air with output in the PR, section-12 screenshots in the PR, independent `/code-review`. The PR description says so. The same audit confirmed no AI-attribution credit in tracked files or commits (`check-no-ai-attribution.sh`: 0) and that the active GitHub account is `curtismu7`. |
| `CSS-23` (WARN) | CSS standard 7 | The desk draws its own 2px `--status-info` focus ring (contrast passes: 7.9:1 light, 8.4:1 dark) instead of the shared 3px `--focus` ring. |
| `RULE-25` (WARN) | STANDALONE-RULES 25 | The desk calls no Privilege gateway, so no trace is required; it also gives no per-decision checked/observed/inferred label. |
| `RULE-URL` (WARN) | Development/CLAUDE.md | Shipped text has no loopback URL. The test instance used `127.0.0.1:7681` because a worktree copy is not behind the lab-proxy. |
| `UIP-3` (WARN) | UI-PATTERNS 3 | At exactly 900px the desk is two columns (Tailwind `lg` is `min-width: 900px`) while the lab's grids are one column; several font sizes are px values (they do not follow the TopMenu text size). |
| `UIP-5` (WARN) | UI-PATTERNS 7 | Badges carry a word and token colours, but are not the standard chip (no border, no leading dot, 600 weight). |
| `UIP-9`, `UIP-13` (WARN) | UI-PATTERNS 9 and the standard mocks | `check-ui-patterns` reports 0 drift but cannot see shadcn Button, Card or Badge, and the desk is not on its allowlist, so the clean result means little. The agent-run mock-C contract is for agent-driven pages and only partly applies. |
| `AR-13.1` (WARN) | Adoption guide 13 | Pre-existing: 11 colour literals and one `!important` in files this branch did not touch. |
| `A11Y-2` (WARN) | WCAG 1.4.11 | The band strip's soft fill (the highlighted segment) is below 3:1 against its neighbours. The labels under the strip carry the same information in text; the slider thumb and control borders pass. |
| `A11Y-4` (WARN) | WCAG 1.1.1, 1.3.1 | Structure is real (`ol`, `dl`, `ul`, headings). Remaining note: preset tiles show selection by border only. |
| `A11Y-12` (WARN) | WCAG 1.4.10, 1.4.4, 1.4.12 | When audited, 320px, 200% zoom and large text had not been exercised. They have since been (section 4): no overflow. Text-spacing overrides (1.4.12) were not tested. |

### A.3 Disputed findings (one skeptic upheld, one refuted)

| Finding | Verdict | Standard | Note |
|---|---|---|---|
| `RULE-23` | FAIL | STANDALONE-RULES 23 | No error boundary around the lazy desk chunk. Real but low severity; the rule's numbered clauses do not strictly require a boundary. Open. |
| `UIP-12` | FAIL | REPORT.md rule P13 (empty state) | Rests on a **proposed** rule from an audit report that was never added to the standard; this lab has no `.empty-state` class. Not adopted, so not a violation today. |
| `A11Y-13` | FAIL | accessibility-review skill, testing approach | A process gap, not proof of an inaccessible page: no screen-reader pass was done. axe-core, keyboard, 320px and 200% zoom have since been done (section 4). |
| `CSS-2` | WARN | STANDALONE-CSS-STANDARD.md | If a colour you need is missing, add a token to the shared stylesheet and vendor it to every app. Do not add it to one app. |
| `CSS-3` | WARN | STANDALONE-CSS-STANDARD.md | (checked) The semantic green is the token --status-ok in the shared stylesheet; never hard-code it. Status tokens are --status-ok, --status-warn, --st… |
| `CSS-10` | WARN | STANDALONE-CSS-STANDARD.md | Montserrat for text, IBM Plex Mono for code (--font-primary, --font-mono). |
| `CSS-15` | WARN | STANDALONE-CSS-STANDARD.md | Class names are lowercase kebab-case BEM (block, block__element, block--modifier), named for what the component is. State goes in attributes (aria-pre… |
| `STD-2` | WARN | STANDALONE-STANDARD.md | Usable at 375px with a 16px side gutter and no horizontal page scroll. Every tab shows a banner that says what is simulated, also in presenter mode; a… |
| `RULE-STACK` | WARN | STANDALONE-RULES.md | Stack: Node ESM, Express, React, Vite, npm workspaces; node:test and vitest. Theme tokens only, no purple, dark and light, accessible, usable at 375px… |
| `AR-12.3` | WARN | AGENT-RUN-ADOPTION-GUIDE.md | Every old tab opens and works; the Mock/Real toggle still switches both ways (GET /api/info source/realAvailable unchanged after a rebuild, rule 26); … |
| `A11Y-1` | WARN | design:accessibility-review skill (WCAG 2.1 AA quick reference) and WCAG 2.1 SC 1.4.3 | Text contrast at least 4.5:1 (3:1 for large text, 18pt or 14pt bold) in both themes, including text on the muted/surface-2 backgrounds, the permit/con… |
| `A11Y-3` | WARN | WCAG 2.1 SC 1.4.1 Use of Color; design:accessibility-review (common issues) | Colour is not the only means of conveying information: every status (permit, consent, MFA, deny, expired) has a word or icon. Also matches CSS-1a 'nev… |
| `A11Y-5` | WARN | design:accessibility-review skill and WCAG 2.1 SC 2.1.1, 2.1.2 | All functionality is available by keyboard and there is no keyboard trap; the slider moves by arrow keys; Enter/Space activate buttons; Escape behavio… |
| `A11Y-7` | WARN | design:accessibility-review skill (touch target line) and WCAG | The skill's quick reference lists 'Touch target >= 44x44 CSS pixels' as 2.5.5. In WCAG 2.1, 2.5.5 is level AAA, not AA; WCAG 2.2 AA has 2.5.8 Target S… |

### A.4 Refuted by both skeptics (not findings)

| Finding | Standard | Rule |
|---|---|---|
| `CSS-18` | STANDALONE-CSS-STANDARD.md | Breakpoints are the two in the shared stylesheet, 600px and 900px, and no other values. Prefer … |
| `CSS-24` | STANDALONE-CSS-STANDARD.md | scripts/check-css.sh scans each app's CSS and reports every (checked) rule that fails; run it b… |
| `RULE-2` | STANDALONE-RULES.md | Real-or-mock modal (owner 2026-11-28): the app opens on a modal saying MOCK or REAL (shared mod… |
| `RULE-27` | STANDALONE-RULES.md | Every lab shows what a run leaves behind for observability through the vendored shared RunObser… |
| `RULE-29` | STANDALONE-RULES.md | The first page of every Story walk-through and every video carries a header that says what the … |
| `A11Y-10` | design:accessibility-review skill (common issues: time limits without extension) and WCAG 2.1 SC 2.2.1 | Time limits can be turned off, adjusted or extended, or are essential. The skill lists 'Time li… |

### A.5 Passed, cannot verify, not applicable

- **PASS (24):** `CSS-1`, `CSS-4`, `CSS-5`, `CSS-6`, `CSS-9`, `CSS-11`, `CSS-12`, `CSS-13`, `CSS-16`, `CSS-17`, `RULE-4`, `RULE-5`, `RULE-19`, `RULE-24`, `RULE-30`, `UIP-1`, `UIP-2`, `UIP-6`, `UIP-10`, `AR-14.1`, `AR-15.1`, `AR-15.2`, `A11Y-11`, `A11Y-14`. They cover: no colour literals, purple, italics, `prefers-color-scheme` or `!important` in the branch's files (`CSS-1`, `CSS-4`, `CSS-9`, `CSS-11`, `CSS-17`); the shared page background and theme picker (`CSS-5`, `CSS-6`); the shared stylesheet loaded first (`CSS-13`); tokens shown raw (`RULE-4`); the Mock/Real toggle (`RULE-19`); JSON panes (`RULE-24`); the one-palette rule (`RULE-30`); the shell header, banner, dialog and landmark patterns (`UIP-1`, `UIP-2`, `UIP-6`, `UIP-10`); a spec file exists (`AR-14.1`); no copy of the shared column CSS (`AR-15.1`); reduced motion for the fade-in (`A11Y-11`); no change of context on focus (`A11Y-14`).
- **CANNOT_VERIFY (3):** `CSS-19`, `AR-12.1`, `AR-12.2` (browser-only checks the read-only auditors could not run; the matching browser checks are in section 4).
- **NOT_APPLICABLE (3):** `CSS-7`, `CSS-8`, `RULE-22` (top-menu files not touched by the branch; pre-existing items).

### A.6 Gaps in the standards themselves (found while collecting them)

The auditors could not find these files or checks, although other documents cite them. A reviewer should not assume they exist:

- /Users/cmuir/Development/AI-DEMO-Standalone/docs/specs/2026-11-29-one-palette.md (cited by rule 30; no file)
- /Users/cmuir/Development/AI-DEMO-Standalone/docs/specs/2026-11-28-real-or-mock-modal.md (cited by rule 2; no file; also no shared/mode-modal folder in the meta repo)
- /Users/cmuir/Development/AI-DEMO-Standalone/shared/th-bridge/th-bridge.css (rule 30 says labs with --th-* tokens vendor it; shared/th-bridge does not exist)
- scripts/colour-census.mjs and scripts/revendor-all.mjs (rule 30 names them; neither is in /Users/cmuir/Development/AI-DEMO-Standalone/scripts)
- Checker rule T4 (rule 30 says it enforces the palette): 0 occurrences of T4 in scripts/check-ui-patterns.mjs and in STANDALONE-UI-PATTERNS.md, so the one-palette rule has no automated check in this checkout
- Checker rules P12, P13, P14 (called 'enforced' in docs/ui-audit-2026-11-27/REPORT.md and DEMO-STANDARD-MOCKS.md): not implemented in check-ui-patterns.mjs; and AR1 (planned fleet check named in the agent-run guide sections 5 and 15): not in scripts/fleet-check.mjs or check-ui-patterns.mjs
- No standard anywhere mentions Tailwind, shadcn/ui, Radix, class-variance-authority or lucide-react (grep over STANDALONE-RULES.md, STANDALONE-CSS-STANDARD.md, STANDALONE-UI-PATTERNS.md and docs/*.md returned nothing). The standards neither allow nor forbid utility-class styling, so CSS-14, CSS-15 and RULE-STACK are owner decisions, not violations I can cite
- No touch-target size rule exists in any family document; the 44x44 figure comes only from the accessibility-review skill and is WCAG 2.1 AAA (2.5.5), not AA
- Found and read (not missing): /Users/cmuir/Development/STANDALONE-CSS-STANDARD.md, /Users/cmuir/Development/STANDALONE-STANDARD.md (section 6 Look and feel), /Users/cmuir/Development/AI-DEMO-Standalone/docs/ui-audit-2026-11-27/UI-STANDARD.md and REPORT.md. Not read in full: shared/agent-run/README.md, shared/json/README.md, shared/ui-standard-mock.html, demo-standard-mock-{a,b,c}.html, VIDEO-BEST-PRACTICES.md (only f

### A.7 Where the raw results are

- Workflow journal (every agent's full return value, including each skeptic's reasoning): `/Users/cmuir/.claude/projects/-Users-cmuir-Development-AI-DEMO-Standalone/4171ca02-c688-4ab2-b458-8e345b5800ab/subagents/workflows/wf_ef58add9-eca/journal.jsonl`.
- The audit collected as one JSON file (standards checklist, inventory, all verdicts and votes): `/private/tmp/claude-502/-Users-cmuir-Development-AI-DEMO-Standalone/4171ca02-c688-4ab2-b458-8e345b5800ab/scratchpad/wf-final.json`. It is in a temporary folder and may be cleared; the journal above is the durable copy.

## Appendix B. Independent code review of the diff (2026-11-29)

An independent `/code-review` (high) of the branch diff, handed the diff and not this document, reported 10 findings. Fixed in the commit that adds this appendix; each of the first four has a test that fails without the fix and passes with it.

| # | Finding | Result |
|---|---------|--------|
| 1 | A zero-width MFA band (MFA edge = ceiling) made the slider position NaN | Fixed: `positionOf` guards a zero-width band; test in `bands.test.js` |
| 2 | In a band narrower than 250 dollars the slider thumb got stuck (several steps map to one amount) | Fixed: the slider keeps its own position; keyboard test with a $50 band |
| 3 | An answer arriving after "Start over" landed on an approved view with no request, and Execute threw | Fixed: a generation counter makes reset discard late answers; test holds the response, resets, then releases it |
| 4 | Deny and "let it expire" left a stale wrong-code alert showing | Fixed: both clear the error; test |
| 5 | Idle 1-second ticker re-rendered the desk all the time | Fixed: it runs only while a live receipt exists |
| 6 | Card used a raw-colour shadow | Fixed: shadow removed |
| 7 | Push approve is not safe to retry after a partial failure (answered, then poll fails, then 409 shown as expired) | Open, nit: needs a decision on how the mock reports an already-answered push |
| 8 | Method selector has radio roles without arrow-key movement | Open, nit (already listed in section 6) |
| 9 | Desk hard-codes the cast (payments-agent, Northwind Supplies, INV-2291) and ignores the vertical pack | Open, nit: other tabs use `{{castBrand}}` tokens; wire the cast pack when the Transfer gate migration is specced |
| 10 | `desk.css` comment overstates specificity: the lab's `button:not(.primary):hover` beats the variants' hover classes, and `button{min-height:40px}` beats `h-8` | Open, nit: comment to correct, hover/size classes are dead weight |

After the fixes: web 543 of 543, desk 28 of 28, production build passes, real-server browser flow passes (consent, replay, raise, wrong code, slider End, 375 px no overflow), `check-ui-standard.sh` OK.
