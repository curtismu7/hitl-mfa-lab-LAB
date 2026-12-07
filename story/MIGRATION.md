# Auto Story migration and video impact

The consumer agent uses `ConsumerViews.story` and the shared `useAutoStory` host. `GET /api/story` returns `auto-story/1`, generated from the selected scenarios, actual Mock policy outcomes and evidence hops. `story/captions.md` contains only wording overrides for generated steps; it is not the published video's script.

## Dropped words

Every section of the original hand-written `video/captions.md` is mapped below. A heading listed as dropped has no override in the new file; its content still exists in the unchanged published-video captions. None of these sections fits a generated consumer-agent step verbatim, so no section was silently re-keyed to an unrelated step.

| Original section | Generated Story disposition |
|---|---|
| Opening Slide | New short opening: three refunds (allowed, approved, refused). Original phone-versus-console comparison, approval-channel claims and references are dropped from auto Story. |
| Slide: real_vs_sim | Dropped. The generated `simulated` slide states that Mock policy, humans, names, tokens and answers are simulated and no real system is called. |
| Slide: retry_rule | Dropped. `hold-2` retains only the concise statement that the agent retries once with a single-use receipt. |
| Slide: sample_note | Dropped as a separate section; the generated `simulated` slide supplies its relevant disclosure. |
| Closing Slide | Dropped. The generated `close` slide lists the actual systems and outcomes and explains Exit/Start over. |
| Step: intro | Replaced by the `assistant` override about one conversation and three views; the original three-way consent/MFA/Privilege introduction is dropped. |
| Step: consent_video | Dropped. The generated run and its hops explain the $300 consent case. |
| Step: mfa_video | Dropped from this three-prompt walk; the consumer Story has no MFA-only scenario. |
| Step: pick | Dropped. Generated `ask` steps and existing prompts carry the actual amounts. |
| Step: hold | Dropped as a separate instruction; the `hold-2` override says the refund has not run. |
| Step: instruction | Dropped. The generated evidence and receipt retry describe this run without an editable real-tenant instruction id. |
| Step: push | Dropped from this Mock walk; `hold-2` states only where Real approval belongs. |
| Step: approve | Replaced by `hold-2`: Story answers the Mock consent, then retries once. No local approval wording is offered for Real. |
| Step: retry | Covered by the concise retry sentence in `hold-2`; the header-name, 90-second and credential discussion is dropped. |
| Step: executed | Dropped. The generated answer, tool hop and verdict show the completed run. |
| Step: boundary | Dropped from this walk, including the two-call receipt-boundary narrative and its specific `X-Procyon-Approval-Id` wording. |
| Step: audit | Dropped as a separate section; generated hop bubbles and the existing run-evidence views retain the evidence. |
| Steps: sample_intro, sample_pick, sample_hold, sample_instruction, sample_push, sample_approve, sample_retry, sample_executed, sample_boundary, sample_audit | All dropped. Their corresponding generated Mock steps supply the current, actual-run wording. |

## Video impact

- `video/captions.md` and the published video are unchanged. They document the older recorded Transfer-gate story, not a verified consumer-agent auto-Story take.
- Docker and Compose package `story/captions.md` separately; `video/take.py` and `video/captions.py` were not migrated in this change and do not claim auto-Story compatibility.
- A future recorder must consume `/api/story` (`auto-story/1`) and its generated steps, or explicitly guard unsupported use. Its output requires a fresh take and verification; no such take has been recorded.
- B7 recordings remain PARKED. No capture route, recording fixture, committed real run, publisher, video re-recording or owner approval is part of this PR.
- Owner-only live Real verification is still required or must be explicitly waived. Tests use Mock/stubbed upstreams only; they never call a live gateway, create tenant objects, issue credentials or send a PingID push.
