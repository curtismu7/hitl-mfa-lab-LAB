# th-bridge

Maps the `--th-*` tokens read by the diagram components onto the shared tokens in `shared/standalone-ui.css`.
It is the colour part only. It has no `--radius-*`, `--font-size-*`, `--btn-radius` or `--font-sans`; a lab keeps those in its own `tokens.css`.

## Use it
In a lab whose `tokens.css` (or `app.css`, `theme.css`) still defines `--th-bg-page-dk`, `--th-bg-card-dk` and the other `-lt` / `-dk`
hex pairs:
1. Copy `th-bridge.css` next to `standalone-ui.css` and import it after the shared sheet.
2. Delete the `-lt` / `-dk` pairs and the `light-dark()` lines it replaces.
3. Run `git grep -nE 'var\(--th-[a-z-]+-(lt|dk)\)'` in the lab: nothing may be left. Anything it finds reads a hex pair directly and must be
   pointed at the unsuffixed token (known today: `ai-demo-standalone-LAB` uses `--th-accent-dk` 6 times and `--th-bg-page-dk` 4 times;
   `hitl-mfa-lab-LAB` uses `--th-text-lt` twice).
4. Run `node scripts/check-ui-patterns.mjs --app <lab>` (rule T4 must pass) and look at a dark and a light screenshot.

Vendored byte for byte, never edited in a lab. Pin: `shasum -a 256 th-bridge.css > th-bridge.css.sha256` (hash, two spaces, file name; `shasum -a 256 -c` verifies it).

## Who is on it
Labs that already alias `--th-*` to shared tokens with their own copy of the block (14): observability-LAB, pingcli-LAB,
privilege-logging-LAB, privilege-owasp-lab-LAB, p1-third-party-exchange-LAB, pingone-events-LAB, intent-console-lab-LAB,
agent-identity-academy-LAB, agent-privilege-guide-lab-LAB, privilege-google-secrets-LAB, ai-gateway-client-LAB,
ciba-approval-sequence-LAB, poppy-demo-LAB, id-jag-standalone-LAB. They differ in small ways (page background `var(--bg-lab)` vs `var(--bg)`;
id-jag uses `var(--surface-2)`). They can switch to the vendored file at their next touch.

Labs that still define their own hex palette (8, rule T4): a2a-lab-LAB, agent-preferences-lab, ai-demo-standalone-LAB,
delegation-lab-LAB, hitl-mfa-lab-LAB, mcp-gateway-lab-LAB, pf-agent-client-sync-lab, learning-hub-LAB.

## Differences from the copies the 14 labs carry
- `--th-deny` is `var(--danger-text)`, not `var(--accent)`. Pure `--accent` (#d20e0f) is about 2.3:1 on the dark surface `#1b3450`, too faint for text or a thin border.
- Page background has a fallback: `var(--bg-lab, var(--bg))`.
- Added names used by labs that have their own palette: `--th-accent-bg`, `--th-status-ok`, `--th-status-ok-text`, `--th-status-danger`,
  `--th-status-danger-text`, `--th-status-error`, `--th-status-error-text`, `--th-status-error-bg` (ai-demo-standalone-LAB, one migrated lab) and `--th-bg`, `--th-bad`, `--th-mark` (learning-hub-LAB).
- Not defined here, lab-local work: `--th-text-body` and `--th-text-invert` in ai-demo-standalone-LAB's `JsonHighlight.css` (defined nowhere today).

## Contrast
`--th-text`, `--th-status-*-text`, `--th-ok-text`, `--th-deny` and `--th-deny-text` map to shared tokens that rule C1 checks against `--surface`.
`--th-border` is a 40% mix of `--border` into `--surface` (about 2.2:1): decorative separators only. A lab that uses it as the only boundary of a
control or node uses `--th-border-strong` instead. `--th-accent` is for fills and edges.
Moving a lab onto the bridge needs a dark and a light screenshot before merge.
