<!--
  All the WORDING for the HITL MFA (PingID approval) recording. Edit the text under each heading — nothing else needs to change.
  take.py reads this file (through GET /api/story) and fills in the live values (an instruction id, an amount, the HTTP
  status) around whatever you write here; it never touches this file itself. SCRIPT.md is the source for every claim below.

  Rules for editing safely:
  - The first page has a "## Header" naming what the demo shows (rule 29): keep it on the Opening Slide and on sample_note
    (the simulated run's first page).
  - Don't rename a "# Opening Slide" / "# Closing Slide" / "# Slide: <key>" / "# Step: <key>" heading, and don't rename
    a "## Header" / "## Title" / "## Text" / "## Lead" / "## Verdict" / "## Column A: ..." / "## Column B: ..." heading.
    Those names are how take.py and the shared parser find the right piece of text. Editing the WORDS after them is always safe.
  - A "## Column A: <label>" or "## Column B: <label>" heading's <label> IS shown on the slide as that
    column's own heading — edit it freely, just keep "Column A:" / "Column B:" at the start of the line.
  - Keep each bullet under a column on its own line starting with "- ".
  - "---" on its own line separates one section from the next. Keep those.

  Which steps the real take uses: intro, pick, hold, instruction, push, approve, retry, executed, boundary, audit.
  The SAMPLE take (mock gateway, mock phone) uses the sample_* steps with the same numbers.
-->

# Opening Slide

## Header
HITL MFA: the agent's sensitive action, approved on your phone

## Title
Who approves the agent's sensitive action — a console, or your phone?

## Lead
A policy says this agent action needs a person. Two ways that person can approve it:

## Column A: Approve in a console
- A person signs into a console, finds the held request, clicks approve
- The approval lives in a browser session — the same kind of session a compromised browser or a rogue agent could reach
- The person has to go to where the request is, instead of the request coming to them

## Column B: This demo: approve on your phone
- The gateway holds the call instead of refusing it, and the approval request travels to the human's own device
- PingID confirms the approver there: a push notification, or a passcode from the app
- PingID's own guidance: if you get an approval request you didn't initiate, deny it immediately and contact the help desk

## Verdict
This demo uses the device: the approval should live where the person is. PingID push is a documented Privilege approval channel, and Privilege's release notes say approvals are single-use and call-bound — an approval authorizes exactly one call and can't be replayed.

---

# Slide: real_vs_sim

## Title
What is real in this run, and what is simulated

## Lead
The lab's mode, Mock or Real, says which is which before anything is sent:

## Column A: What is real
- The MCP tools/call the agent sends, and the policy decision to hold it
- The hold's answer on the wire: HTTP 403 with a JSON-RPC error carrying pending_approval and an instruction id
- The gateway call itself, to the AI Gateway in PingOne Privilege door configured in this lab
- The consent approval: a human presses Approve, minting a single-use, amount-bound receipt
- The MFA step-up: a human picks a device, receives a real PingOne code (text or email; PingID is the next beat), and types it
- The PingID push: the approver decides on their own phone

## Column B: What is simulated
- In the SAMPLE take only (clearly labelled): the mock gateway, the mock hold and the mock phone drawn on the page
- The money movement itself: no real funds move; the transfer ends at the policy verdict

## Verdict
In the real take every human beat is a real human: consent is pressed, the OTP is received and typed, the push is answered on the phone. The lab simulates nothing about the approvals.

---

# Slide: retry_rule

## Title
The retry rule: a receipt, not a new credential

## Lead
The agent may not simply call again after a hold. The pattern:

## Column A: What the retry carries
- The same call, retried with the approval id in the X-Procyon-Approval-Id header, inside a 90-second window
- Like CIBA poll mode, the caller repeats and is told which world it is in: pending, expired, or denied
- The Bearer credential still travels in the Authorization header on every request (RFC 6750, section 2.1)

## Column B: What the approval id is not
- It is the receipt for one human decision, not a bearer token — presenting it is not authenticating
- It is single-use: once redeemed for a successful call it is no longer valid, and a replay re-challenges
- It is bound to its transaction: a larger amount under the same id does not pass

## Verdict
CIBA Core 1.0 is cited because the retry loop mirrors the spec's poll mode (repeat at an interval; pending, expired, and denied answered differently), not because Privilege speaks CIBA on this hop — the hold/retry protocol here is Privilege's own.

---

# Slide: sample_note

<!-- Sample take only. Never shown in the real take. -->

## Header
HITL MFA: the agent's sensitive action, approved on your phone

## Title
SAMPLE: simulated, not a real run

## Lead
This preview runs the lab's mock gateway and mock phone so you can review wording and pacing. The real take sends one real call to the configured AI Gateway in PingOne Privilege.

## Column A: What is simulated in this preview
- The gateway hold is the lab's mock, shaped like a real tenant's 403 from a screen recording
- The PingID push is answered on the labelled mock phone drawn on the page
- Nothing touches Privilege, PingOne or a real device

## Column B: What is real in this preview
- The script, the captions, the four slides and the timing
- The hold's wire shape: 403, JSON-RPC -32600, pending_approval, an instruction id
- The single-use, amount-bound approval logic the lab enforces on every retry

## Verdict
Review the wording and pacing; the real take is recorded after this.

---

# Closing Slide

## Title
What this run just showed

## Lead
A held tool call, an instruction id, a human decision with PingID on their own device, one bounded retry, one execution — and a second call still held.

## Column A: What we did
- Sent the agent's tools/call and watched the AI Gateway hold it: 403, pending_approval, an instruction id, nothing run
- Followed the request to the approver: PingID confirmed the person on their own device, push or passcode
- Retried once with the approval id in the header, inside the 90-second window, and the transfer ran
- Tried a larger amount under the same approval and watched it held again

## Column B: Why it matters
- A compromised browser or a rogue agent cannot self-approve: the approval lives on the user's device, confirmed by PingID
- The approval is single-use — an approval authorizes exactly one call and can't be replayed (Privilege's release notes)
- It is bound to its transaction — a transaction grant for one call does not cover the next
- CIBA Core 1.0 formalizes this shape: the user approves on an Authentication Device and never provides credentials to the device the request started on

## Verdict
Held, not refused; approved where the person is; spent once. Privilege: Ping's release notes (Oct 10 and Oct 31, 2026) and AI gateway docs. Pattern: OIDC CIBA Core 1.0 sections 1, 2, 3 and 11; RFC 6750 section 2.1.

---

# Step: intro

## Text
This is the HITL MFA lab, and it walks three ways an agent's sensitive action gets a human decision. First two, on this page's own gate: a consent modal, and device MFA with a one-time code. Then the third, the real one: the AI Gateway in PingOne Privilege's hold, confirmed with a PingID push on the approver's phone.

## Title
Three ways a person decides

---

# Step: consent_video

## Text
Use case one — consent. The agent's $300 call clears the confirm bar but not the MFA bar, so the gate pauses it and surfaces a consent modal. A person reads what the agent is asking to do and approves — or refuses, on camera. This is real policy enforcement, not a staged prompt: the approval is a single-use, amount-bound receipt that lets this one call proceed, once.

## Title
Use case 1 — consent: a human approves the ask

---

# Step: mfa_video

## Text
Use case two — step-up MFA. At $600 the call clears the MFA bar, and step-up outranks the consent gate: a modal asks the person to pick a device — a text or an email; the PingID app is greyed out here, it is the next use case — and the one-time code arrives on it. The person types the code they received; PingOne checks it, and the policy re-evaluates to PERMIT. This is the real PingOne MFA path, not a staged code.

## Title
Use case 2 — MFA: the person proves presence

---

# Step: pick

## Text
Use case three — the real one. The agent calls a money-movement tool through the AI Gateway. This is the PRIVILEGE scenario: one real tools/call to the AI Gateway door configured in this lab, with a Bearer credential in the Authorization header — nothing unusual yet.

## Title
Use case 3 — PingID through Privilege: the call goes out

---

# Step: hold

## Text
The policy says this action needs a person. The gateway does not refuse — it holds: HTTP 403, JSON-RPC error -32600, pending_approval, and nothing runs. Privilege's release notes call this holding an action for a person instead of refusing it.

## Title
Held, not refused: 403 pending_approval

---

# Step: instruction

## Text
The hold carries an instruction id — shown here, and editable in this lab because whether the retry id equals it on a real tenant is unverified. It is the queue handle a human will decide on, and the token the agent's retry will present.

## Title
The instruction id: the handle and the receipt

---

# Step: push

## Text
The approval moves to the human's own device: Privilege sends the PingID push to the approvers' phones. This lab only sends the call, waits, and retries — it never talks to PingID itself. This is the pattern CIBA formalizes: the user approves on an Authentication Device, separate from wherever the request started.

## Title
The push goes to the approver's phone

---

# Step: approve

## Text
Waiting for the approver to decide on their phone. Approve confirms the person; a "No, it's not me" answer approves nothing, and the call keeps being held. The lab re-sends the call every 3 seconds while the hold is open, so the moment the approval lands, the next retry carries it.

## Title
The approver decides on their phone

---

# Step: retry

## Text
The call was retried with the approval id in the X-Procyon-Approval-Id header, inside the 90-second window. The gateway checked: approved, unused, in time, and for this tool at this amount.

## Title
The retry: the approval id in the header

---

# Step: executed

## Text
The transfer ran — once. The approval is consumed on use, so replaying the same id re-challenges rather than passing.

## Title
Executed once, and the approval is spent

---

# Step: boundary

## Text
Now the boundary: the same approval id is presented again, for a call it was not minted for. Held again — an approval covers its call, not the next one. Privilege's release notes call this a transaction grant bound to the exact call.

## Title
The boundary: the same id does not pass twice

---

# Step: audit

## Text
Every beat is a record: the call, the hold, the approval, the retry — the AI Gateway records all interactions in one audit trail, and the MCP Server app's tool calls are audited under Activity > Activity Logs.

## Title
What Privilege did, in one trail

---

# Step: sample_intro

<!-- Sample take only (SAMPLE=1, mock gateway and mock phone). Replaces the "intro" text so the sample never claims to be live. -->

## Text
This preview runs the lab's mock side: a mock transfer gate, a mock AI Gateway in PingOne Privilege hold and a mock PingID phone, all on this page. Nothing here touches Privilege, PingOne or a real device. The real take sends one real call to the configured gateway.

## Title
SAMPLE: the mock side of the same flow

---

# Step: sample_pick

## Text
The agent calls a money-movement tool through the gate: one MCP tools/call with a Bearer credential — nothing unusual yet. Picking the PRIVILEGE scenario sends it.

## Title
The agent's call goes out (mock gateway)

---

# Step: sample_hold

## Text
The mock gateway holds it exactly as the recorded real tenant did: HTTP 403, JSON-RPC -32600, pending_approval, nothing runs. In the real take this answer comes from the configured gateway itself.

## Title
Held, not refused: 403 pending_approval (mock)

---

# Step: sample_instruction

## Text
The hold carries an instruction id, and the HITL Requests queue — the mock console — shows what is awaiting a decision: tool, amount, and how long the request stays open: 120 seconds here.

## Title
The instruction id, in HITL Requests

---

# Step: sample_push

## Text
The approval moves to the human's own device: a PingID push lands on the mock phone below. This is the pattern CIBA formalizes — the user approves on an Authentication Device, separate from wherever the request started.

## Title
The push lands on the (mock) phone

---

# Step: sample_approve

## Text
Approve. PingID confirms the approver is the person — a push, or a passcode from the app (the demo passcode is 123123, a labelled demo bypass). A "No, it's not me" answer approves nothing; the request keeps waiting.

## Title
Approve on the phone

---

# Step: sample_retry

## Text
Approving issued the approval, and the lab retried the call with it in the X-Procyon-Approval-Id header, inside the 90-second window. The gate checked: approved, unused, in time.

## Title
The retry: the approval id in the header

---

# Step: sample_executed

## Text
The transfer ran — once. The approval is consumed on use, so replaying the same id re-challenges rather than passing.

## Title
Executed once, and the approval is spent

---

# Step: sample_boundary

## Text
Now the boundary: a larger amount, presented to the gate under the same approval. Held again — an approval covers its call, not the next one; the lab calls this a transaction grant bound to the exact call.

## Title
The boundary: the same approval does not pass twice

---

# Step: sample_audit

## Text
Every beat of this mock run is recorded too: the call, the hold, the approval, the retry — each hop with its request and response. A real AI Gateway writes the same trail for every interaction it sees.

## Title
Each beat, recorded in order

---

# Step: sample_closing_lead

<!-- Sample take only. Replaces the closing slide's lead so the sample never claims a live call. -->

## Text
A preview run against the mock gateway and the mock phone. The real take sends one real call to the configured AI Gateway in PingOne Privilege, and the owner approves the PingID push on their own phone.

## Title
Sample closing lead

---

# Step: sample_closing_bullet

<!-- Sample take only. Replaces the closing slide's first "what we did" bullet. -->

## Text
Ran the PRIVILEGE scenario on the mock side: the hold was minted by the lab's mock gateway and answered on the mock phone

## Title
Sample closing bullet
