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
- One solid red (`primary`) button on the page: **Send request**. Approve is a soft `secondary` button, Deny a `destructive` outline.

## 4. What was tested, and how

**Automated (Vitest, jsdom, API mocked):** `src/desk` suite is 18 of 18.
- `bands.test.js` (5): band construction, edge values (249/250/499/500/1999/2000), piecewise slider maths and round trip, one preset per band, dollar format.
- `ApprovalDesk.test.jsx` (13): consent flow with execute and replay sent back; raised amount sent back with the explanation; hard deny shows no prompt; MFA stays held on a wrong code then accepts; Real-mode note present in Real and absent in Mock; PingID push approve, deny ("No, it's not me") and expired (409); CIBA approve, let-it-expire, and approve-returns-expired; the method radio defaults to "By amount" and locks once a request is in flight. Each push/CIBA test also asserts the agent really declared `step_up_method` in the request.

**Wider suites:** web 533 of 533 (28 files), run on the final code of this commit; server 175 of 175 (run earlier on this branch, no server code was changed); `video/test_story_bridge.py` 21 of 21 (it takes about 150 s under heavy load, over the 120 s timeout in `test/storyBridge.test.ts`; the check itself passes).

**Real browser (Playwright, Chromium) against the worktree server** (`PORT=7681 node server/src/index.js`, built `web/dist`), 1600x950 and 375 wide, light and dark:
- Consent: approve, raise by $100 (re-challenged), execute, replay (re-challenged).
- MFA: wrong code rejected, right code accepted, receipt countdown.
- Hard deny at $2,500; a declared method above the ceiling is still a deny.
- Push: sent at a $125 amount the bands alone would permit; raise, execute, replay, deny.
- CIBA: approve and execute; let it expire.
- Slider keyboard (End key reaches the top of the range).
- 375px: `scrollWidth` equals `clientWidth` (no horizontal scroll) for the consent and push views.
- Console: no errors other than the expected 428, 401 and 403 answers.
- **Leak check:** Transfer gate, Agent run, Diagram and Talk track screenshots, with and without the desk's CSS loaded, in light and dark at 1600x950, were pixel-identical (8 of 8), re-run on the final build.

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

## 6. NOT done, NOT checked, or suspected gaps (reviewer: please look here first)

Not done:
- The lab-owned tabs (Transfer gate, Talk track, shell) are **not** migrated to shadcn. The owner chose "lab-owned tabs only"; it is not started. Transfer gate (`PolicyGate.jsx`, 895 lines) is what Story mode and many tests hang off, so it needs its own spec first.
- No Story-mode hooks or bubbles for the desk; no `data-testid` beyond `approval-desk`.
- `npm run ci:local` was not run. Tests ran locally, not on the Air (it was unreachable and this Mac was at load 300+).
- No independent `/code-review` of the diff yet.
- Screenshots are not attached to the PR (the GitHub CLI cannot upload images).

Not checked (no evidence either way):
- Colour contrast ratios were not measured. Text and background pairs come from the lab's status tokens (`--th-status-warning-text` on `--th-status-warning-bg`, and so on).
- Whether the "one solid red primary button" rule is meant to count the lab shell's own red controls (Mode, Shelf).
- `GET /api/info` `source` and `realAvailable` after a rebuild (guide section 12, item 6) was not compared.
- Reduced motion: only the desk's fade-in (`.pop`) honours `prefers-reduced-motion`. The buttons, preset tiles, method radios and slider thumb use Tailwind `transition` classes (hover colour changes) that do not. Not browser-tested either way.
- Long names, very large amounts, i18n, and a slow or failing server (only the "server did not answer" error string exists; not exercised).
- The lab-proxy hostname rule: the worktree instance was driven on `127.0.0.1:7681` because a worktree copy is not behind the proxy.

Suspected gaps the author already knows about:
- **Focus is lost on phase changes.** The approver card content is re-keyed on each phase (for the fade-in), so a focused button is removed and focus falls back to the page. No focus management was added.
- **The method selector is `role="radio"` buttons without arrow-key navigation**, which the ARIA radio pattern expects. Tab and Space/Enter work.
- The radio buttons carry a `title` hint, which touch users do not see; the same note is also shown as text below.
- On 375px the five-step progress bar scrolls horizontally inside its own container (the page does not).
- The decision log is not an `aria-live` region; only the amount and error banner announce.
- The disabled state of Send request is a pale red from the lab's own `button:disabled` rule.
- Wording shown from the server (for example a PERMIT reason that still says "requires human consent" after a receipt is spent) is the server's own text and was not edited.

## 7. Standards to review against

The reviewer should read the current text of each, not rely on this list:

- `/Users/cmuir/Development/STANDALONE-RULES.md`: rule 19 (Mock, Real and a visible toggle), rule 24 (JSON panes, no capped panes), rule 27 (run observability), rule 30 (one palette, tokens only; rule T4 in `check-ui-patterns.mjs`), themes, 375px, no purple.
- `/Users/cmuir/Development/AI-DEMO-Standalone/shared/STANDALONE-UI-PATTERNS.md` and `shared/DEMO-STANDARD-MOCKS.md`.
- `/Users/cmuir/Development/AI-DEMO-Standalone/docs/AGENT-RUN-ADOPTION-GUIDE.md`: section 12 (browser verification at 1600x950 and 375, light and dark, reduced motion), 13 (look and feel: tokens only, no colour literals, no `!important`, no italics, breakpoints 600 and 900, one red primary button, every status a word, JSON through `JsonPane`), 14 (definition of done), 15 (mistakes already made).
- `STANDALONE-CSS-STANDARD.md` (the file `scripts/check-css.sh` enforces; locate it under `/Users/cmuir/Development`).
- The checkers: `AI-DEMO-Standalone/scripts/check-css.sh <lab>`, `scripts/check-ui-patterns.mjs <lab>`, and the lab's `scripts/check-ui-standard.sh`. Compare against main's baseline, which already fails two `check-css.sh` items.
- Accessibility: WCAG 2.1 AA (contrast, visible focus, keyboard operation, labels, status not by colour alone, reduced motion, touch targets). The `design:accessibility-review` skill applies.
- Global rules that apply to any follow-up work: no AI attribution anywhere; GitHub account `curtismu7`; work only in the worktree on its branch; Docker is OrbStack; a UI change is verified in a real browser.

## 8. Appendix: automated pre-review

A read-only workflow (run id `wf_ef58add9-eca`) was started to collect the checkable standards and audit this branch against them, with skeptics trying to refute each finding. Its results are appended below when it finishes.
