// What the Help dialog says. Plain, and as hedged as the rest of the lab (rule 2): what was measured, what is simulated, what is UNVERIFIED.
export const HELP_SECTIONS = [
  {
    heading: "What this lab is",
    body: [
      "An agent attempts a money movement; one mock authorization policy decides by amount band — PERMIT below the confirm bar, human consent (HITL) in the confirm band, MFA step-up at the MFA bar, hard DENY above the ceiling — and CIBA requests out-of-band approval on the user's own device for a sensitive agent-initiated action, regardless of amount.",
      "It is the standalone mock of the AI-DEMO2 HITL track (UC7 / UC8 / UC22). Same decision contract, no real policy engine or tenant."
    ]
  },
  {
    heading: "What was measured, and what was not",
    body: [
      "Measured live in AI-DEMO2 and replayed here with mock values: $300 → HITL, $600 → step-up, $2500 → DENY, and the PingID sign-in enrolment path (assign the MFA sign-on policy, sign in, scan the QR — measured end to end 2026-11-18).",
      "Simulated here: the policy bands, the MFA challenge, the CIBA out-of-band approval, the Privilege hold and the PingID push. The demo OTP is 123123 — a labelled bypass so a presenter can complete MFA.",
      "UNVERIFIED: with Real mode on, whether our gateway answers 403 or a 200 saying pending_approval, and whether the approval id equals the instruction id. What was measured for real is the sign-in step-up, not an API-driven push."
    ]
  },
  {
    heading: "How to use the page",
    body: [
      "The site opens with the agent in the corner. Expand it for full-page chat, or Show details for the agent and its evidence. These views keep one conversation. The agent uses the mock transfer engine in Mock mode and the owner-run AI Gateway in Real mode. Details also contains Transfer gate, Diagram and Run file (the raw step JSON, downloads, Decisions, the request shape and a read-only import). The Mock/Real selector, Talk track, Present, Reset and Help are in the bar; the View menu holds theme, text size and the Business picker; on a narrow screen the Menu sheet carries all of them.",
      "On Transfer gate: pick one of the nine scenarios — ALLOW: $120 and PUSH: $150, plus HITL: $300 (human consent), MFA: $600 (device MFA), CIBA: $150 (out-of-band phone approval), DENY: $2500 (over the hard limit), PRIVILEGE, REPLAY and BOUND — or type your own Amount (USD) and press Call as the agent. Transfer-gate bands (admin-editable, live) lets you edit the bands and Save bands; the same call flips with no restart.",
      "When the gate raises HITL, an Approve / Deny consent modal appears. Approvals are receipts: single-use, amount-bound, and the MFA credit expires after five minutes.",
      "The Talk track toggle in the bar opens the presenter script; Present (P key) shows the per-tab say lines beside the Transfer gate and Diagram pages (the Agent run tab keeps its page to the agent and the evidence)."
    ]
  },
  {
    heading: "Mock and Real",
    body: [
      "Mock is fully offline: mock gate, mock MFA, mock CIBA, mock Privilege hold, mock PingID. Nothing here calls a real gateway, identity provider or tenant by default.",
      "Real is owner-run: whichever scenario is selected sends its real gateway call as a tools/call to the AI Gateway in PingOne Privilege configured in this lab's .env; its approval is the tenant's own (HITL Requests plus a real PingID push). Receipt-specific REPLAY and BOUND mechanics are still lab simulations. This describes where the call goes, not evidence that a Real call was executed for this review. While Real is on the lab may reach exactly that one host; Mock closes it. Unconfigured, the toggle is disabled with a how-to tooltip and POST /api/mode answers 409."
    ]
  }
];
