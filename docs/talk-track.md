# Talk track

<!-- Generated from server/src/policyData.js by `npm run talk-track`. Do not edit by hand. -->

## Say first

Everything here is simulated: the policy bands, the MFA challenge and the CIBA out-of-band approval are mock, mirroring what we ran live in AI-DEMO2.

## The amount bands

One policy decides by band: below the confirm bar the call permits, the confirm band requires human consent, at the MFA bar it requires device MFA, above the hard ceiling it denies. Verified live: $300 consent, $600 step-up, $2500 deny.

## Precedence

DENY beats STEP_UP, and STEP_UP beats HITL — highest gate wins. One enforcement flag is ever true, so the same policy intent cannot gate twice in one engine and pass in another.

## CIBA out-of-band

For a sensitive agent-initiated action the policy requests out-of-band approval: bc-authorize mints an auth_req_id, the user approves on their own device, the agent polls until approved. The demo amount is $150 on purpose — the trigger is the agent context, not the amount. A rogue agent cannot self-approve.

## Receipts

Approvals are receipts, not vibes: single-use, consume-on-use, and amount-bound — approving $300 cannot later authorize $600. The MFA credit expires after five minutes.

## The demo OTP

The step-up code is 123123 — a labelled demo bypass so a presenter can complete MFA without a real device.

## PingID push on the phone

For a sensitive agent action the policy can require a PingID push. A push goes to the approver's phone and the agent polls for the answer. Approve mints a single-use credit bound to the amount; the retry runs once, and a second try is held again. "No, it's not me" leaves it held and issues nothing. In this standalone beat the phone is an in-page mock and the push is simulated — the real tenant push is the PRIVILEGE scenario's approval. What we measured for real is the sign-in step-up, not an API-driven push.

## Privilege hold, approved with PingID

Here the human beat runs through the AI Gateway in PingOne Privilege. An AI policy holds the agent's transfer: 403, pending_approval, an instruction id, nothing executed. The approver opens HITL Requests and approves; PingID makes them prove it is them with a push or a passcode. Only then does the agent's retry, carrying the approval id, go through, once, inside 90 seconds. In Mock mode this beat is simulated, copied from a recording of a real Privilege tenant; in Real mode the hold, the approval and the PingID push are the tenant's own.

## PingID is the real step-up engine behind this

This lab mocks the step-up, but the same contract runs for real with PingID: assign the MFA sign-on policy to the app (out of the box it exists but is assigned to nothing — the enrolment prompt never appears), the user signs in, scans the QR or types the pairing key, and the device shows ACTIVE. Worker-app API pairing is refused — WORKER apps get only the openid resource — so the sign-in path is the enrolment route. The next sign-in steps up: password, push, approve, code. Measured end to end 2026-11-18.

## What we do not claim

The mock bands and challenge values are demo values; the decision contract follows what we enforced live. No real push infrastructure is simulated beyond the approval panel.

## Close

Reset clears your workspace: bands, challenges, receipts and runs. Nothing was sent anywhere.

## The scenarios

1. **ALLOW: $120 refund needs no human beat.** The refund is below the confirm bar. The same create_transfer engine permits it immediately: no consent, receipt or step-up is invented.
2. **HITL: $300 needs human consent.** The amount clears the confirm bar but not the MFA bar: the agent pauses, a consent modal is surfaced, and only an explicit human approval (a single-use receipt) lets it proceed.
3. **MFA: $600 steps up to device MFA.** The amount clears the MFA bar: step-up OUTRANKS the consent gate — the human must complete device MFA (demo OTP 123123, a simulated device, not a real PingOne MFA code), then the policy re-evaluates to PERMIT.
4. **CIBA: $150, approved out-of-band on the phone.** Note the amount — below every band. A person in-browser would sail through. But an AGENT moving money is a sensitive agent-initiated action, so approval is requested out-of-band (bc-authorize, then poll) on the user's phone. Amount-independent by design.
5. **PUSH: $150 approved with a PingID push on the phone.** The policy requires a PingID push for this agent call, whatever the amount. In this standalone beat the phone is an in-page mock and the push is simulated — the lab never calls PingID here (the PRIVILEGE scenario's approval push is the real tenant one). Approve mints a single-use, amount-bound credit and the retry runs once, "No, it's not me" leaves it held. In your own PingOne environment the same push goes to a real phone (see the PingID setup wizard).
6. **DENY: $2500 exceeds the hard limit.** Above the ceiling the policy denies outright. DENY outranks every obligation — no receipt, no MFA, no approval can clear it.
7. **PRIVILEGE: $150 held for PingID approval.** An AI policy enforced by the AI Gateway in PingOne Privilege holds this agent call (403 pending_approval) whatever the amount. The approver opens HITL Requests, approves, and PingID confirms them with a push or a passcode. The agent retries with the approval id inside 90 seconds and the transfer runs, once. Reject, or refuse the PingID prompt, and nothing runs.
8. **REPLAY: the same approved receipt cannot be used twice.** An approved $300 consent receipt discharges the gate ONCE (consume-on-use). Retrying the same transfer after the credit is spent re-challenges — a stolen receipt cannot approve a second transfer.
9. **BOUND: approving $300 does not authorize $600.** The receipt is amount-bound: a credit approved for $300 discharges only calls at or below $300. The $600 call ignores it and steps up to MFA.
