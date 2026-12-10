import { describe, expect, it, beforeEach, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App, { LINE_LOCAL } from "./App";
import { labelOffsets } from "./components/PatternDiagram";

const STORY = {
  title: "t", intro: "intro text", banner: "SIMULATED: mock gate", tokenLabel: "MOCK policy decisions", hosted: false, verticals: ["airlines", "retail", "health"],
  rule: { name: "Transfer gate bands (mock authorization policy)", appliesTo: "Agent gateway", note: "n", defaults: { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 } },
  tools: [{ name: "create_transfer", tier: "write", lesson: "l" }],
  scenarios: [
    { id: "consent-hitl", title: "HITL: $300 needs human consent", bands: { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 }, call: { tool: "create_transfer", amount: 300 }, declaredStepUp: null, expected: "HITL", lesson: "Paused for consent." },
    { id: "pingid-push", title: "PUSH: $150 approved with a PingID push on the phone", bands: { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 }, call: { tool: "create_transfer", amount: 150 }, declaredStepUp: "pingid-push", expected: "STEP_UP", lesson: "A push goes to the phone." },
    { id: "privilege-pingid", title: "PRIVILEGE: $150 held for PingID approval", bands: { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 }, call: { tool: "create_transfer", amount: 150 }, declaredStepUp: "privilege", expected: "STEP_UP", lesson: "Held by the AI Gateway." },
    { id: "deny-ceiling", title: "DENY: $2500 exceeds the hard limit", bands: { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 }, call: { tool: "create_transfer", amount: 2500 }, declaredStepUp: null, expected: "DENY", lesson: "Refused outright." },
  ],
  facts: [
    { id: "amount-bands", status: "measured", text: "The amount bands decide the gate.", source: "transfer gate" },
    { id: "receipt-single-use", status: "measured", text: "Approval receipts are single-use.", source: "hitlCredit" },
  ],
  talkTrack: [
    { id: "say-first", title: "Say first", say: "Everything is simulated." },
    { id: "bands", title: "The amount bands", say: "One policy decides by band." },
  ],
  cast: { castHost: "northwind", castBrand: "Northwind Retail" },
};
const STORY_CAPTIONS = {
  opening: { title: "HITL & MFA", header: "HITL MFA Lab", lead: "A guided story.", verdict: "Follow the agent's human beat.", colA: { heading: "Agent", lines: ["Asks."] }, colB: { heading: "Human", lines: ["Decides."] } },
  closing: { title: "End", lead: "Finished.", verdict: "Done.", colA: { heading: "A", lines: ["Done."] }, colB: { heading: "B", lines: ["Done."] } },
  slides: {
    sample_note: { title: "A simulated story", header: "HITL MFA Lab", lead: "Mock decisions.", verdict: "Nothing is real.", colA: { heading: "A", lines: ["Mock."] }, colB: { heading: "B", lines: ["Simulated."] } },
    real_vs_sim: { title: "Mock and Real", lead: "Two paths.", verdict: "Kept apart.", colA: { heading: "A", lines: ["Mock."] }, colB: { heading: "B", lines: ["Real."] } },
    retry_rule: { title: "Retry", lead: "One receipt.", verdict: "One retry.", colA: { heading: "A", lines: ["Bound."] }, colB: { heading: "B", lines: ["Used."] } },
  },
  steps: Object.fromEntries([...Object.keys(STORY.slides || {}), "sample_intro", "sample_pick", "sample_hold", "sample_instruction", "sample_push", "sample_approve", "sample_retry", "sample_executed", "sample_boundary", "sample_audit", "consent_video", "mfa_video", "sample_closing_lead", "sample_closing_bullet"].map((key) => [key, { title: key, text: "Story text." }])),
};
const DIAGRAM = {
  title: "HITL & MFA", intro: "diagram intro",
  nodes: [{ id: "agent", label: "AI agent", kind: "actor", x: 0, y: 0 }, { id: "policy", label: "Transfer gate: amount bands", kind: "policy", x: 300, y: 0 }],
  steps: [{ from: "agent", to: "policy", label: "tools/call", say: "The agent calls the gate." }, { from: "policy", to: "agent", label: "Decision", say: "The gate answers." }],
};
const hop = (n) => ({ n, from: n === 2 ? "policy" : "agent", to: "policy", label: `hop ${n}`, traceparent: `00-${"a".repeat(32)}-${String(n).repeat(16)}-01`, request: `traceparent: 00-${"a".repeat(32)}-${String(n).repeat(16)}-01`, response: "HTTP/1.1 200 OK" });

const realTrace = (status, body) => ({ source: "real", request: { method: "POST", url: "https://gw.example/door/mcp", headers: { authorization: "Bearer <token, 12 characters, kept on the server>" }, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "IndexMappingTool", arguments: {} } } },
  response: status ? { status, headers: {}, body } : null, decisions: [{ id: "reach", label: "Reach the gateway", outcome: status ? "pass" : "fail", basis: "observed", evidence: status ? `HTTP ${status}` : "ECONNREFUSED" }], record: null });
const DEFAULT_BANDS = { confirmUsd: 250, mfaUsd: 500, denyCeilingUsd: 2000 };
const PINGID_STEPS = [
  { id: "policy-assigned", title: "Assign the MFA sign-on policy", why: "Out of the box it is assigned to nothing.", where: "PingOne admin console." },
  { id: "signin-enrol", title: "Sign in — enrolment happens at sign-in", why: "The login shows the QR and pairing key.", where: "Self Service URL." },
  { id: "scan-qr", title: "Scan the QR with PingID", why: "The device pairs to the user.", where: "PingID mobile app." },
  { id: "device-active", title: "Verify the device shows ACTIVE", why: "One device record per user.", where: "Owner-run check or console." },
  { id: "stepup-live", title: "Next sign-in steps up", why: "Password, push, approve, code.", where: "Sign in again." },
];
let calls;
let override = {};
const mfaReceipt = { id: "stepUp-receipt-0001", ttlMs: 300000, kind: "stepUp" };
function mockFetch() {
  calls = [];
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    calls.push({ url, opts });
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    if (url.startsWith("/api/scenarios")) return override.scenarios ? override.scenarios() : json(STORY);
    if (url === "/api/info") return override.info ? override.info() : json({ mode: "mock", simulated: true, hosted: false });
    if (url === "/api/shelf") return json({ shelfUrl: "https://shelf.example:8443" });
    if (url === "/api/story") return json(STORY_CAPTIONS);
    if (override.realOtp && url === "/api/mfa/real-otp/status") return json({ configured: true, inFlight: false });
    if (override.realOtp && url === "/api/mfa/real-otp/challenge") return json({ challenge: { id: "pingone-real", status: "devices" }, amount: 600, devices: [
      { id: "dev-pingid", type: "PINGID_MOBILE", nickname: "iPhone", delivery: "the PingID app (push, or OTP if enabled)", otpReady: true, numberMatching: override.numberMatching ?? false },
      { id: "dev-sms", type: "SMS", nickname: "Mobile 1", delivery: "text message", otpReady: true }] });
    if (override.realOtp && url === "/api/mfa/real-otp/select") return json({ selected: true, amount: 600, push: JSON.parse(opts.body || "{}").deviceId === "dev-pingid" });
    if (override.realOtp && String(url).startsWith("/api/mfa/real-otp/poll")) return json(override.pushApproved ? { status: "approved", receipt: { id: "push-receipt-0001", ttlMs: 300000, kind: "push" } } : { status: "pending" });
    if (override.realOtp && url === "/api/mfa/real-otp/verify") return json({ challenge: { id: "pingone-real", status: "verified" }, receipt: { id: "push-receipt-0001", ttlMs: 300000, kind: "push" } });
    if (url.startsWith("/api/diagram")) return json(DIAGRAM);
    if (url === "/api/policy" && (!opts.method || opts.method === "GET")) {
      return json({ bands: override.bands || DEFAULT_BANDS, receipts: [], workspace: "t" });
    }
    if (url === "/api/policy" && opts.method === "POST") {
      const b = JSON.parse(opts.body || "{}");
      if (b.bands && (b.bands.confirmUsd >= b.bands.mfaUsd)) return json({ error: "bad_bands", detail: "crossing edit" }, 200).then((r) => ({ ...r, ok: true, status: 200, json: async () => ({ bands: DEFAULT_BANDS, workspace: "t" }) }));
      override.bands = { ...DEFAULT_BANDS, ...(b.bands || b) };
      return json({ bands: override.bands, workspace: "t" });
    }
    if (url === "/api/privilege/real" && (!opts.method || opts.method === "GET")) return json({ mode: "real", ok: true, host: "gw.example", tool: "IndexMappingTool", retryHeader: "X-Procyon-Approval-Id" });
    if (url === "/api/privilege/real/call") {
      const b = JSON.parse(opts.body || "{}");
      // What the server adds to every real answer (rule 27): began = a run holds the call, recorded = it added a row, afterReset = a Reset came while it was in flight.
      const ro = (began, recorded, afterReset = false) => ({ began, recorded, afterReset });
      if (override.realBusy) return json({ error: "busy", message: "a real call is already in flight", runObservability: ro(false, false) }, 429);
      if (override.realFail) return json({ error: "upstream_unreachable", message: "Could not reach the gateway: ECONNREFUSED", trace: realTrace(null, null), runObservability: ro(true, true) }, 502);
      const executed = b.approvalId === "ins_real1" && !override.stillHeld;
      return json(executed
        ? { outcome: "executed", basis: "observed", http: 200, tool: "IndexMappingTool", approvalPresented: "ins_real1", summary: "ok", trace: realTrace(200, { jsonrpc: "2.0", id: 1, result: { content: [] } }), runObservability: ro(true, true) }
        : { outcome: "held", basis: "observed", http: 403, tool: "IndexMappingTool", approvalPresented: b.approvalId || null, held: { instruction_id: "ins_real1", policy_ids: ["p:1"], reason: "r", retry_header: "X-Procyon-Approval-Id" }, trace: realTrace(403, { jsonrpc: "2.0", id: 1, error: { code: -32600, data: { status: "pending_approval" } } }), runObservability: override.afterReset ? ro(false, false, true) : ro(true, !b.approvalId) });
    }
    if (url === "/api/privilege/hitl") return json({ requests: [{ id: "ins_000001", tool: "create_transfer", amount: 150, status: override.privApproved ? "approved" : "pending" }], policy: { demoPasscode: "123123" }, workspace: "t" });
    if (url === "/api/privilege/hitl/ins_000001/decide") {
      const b = JSON.parse(opts.body);
      if (b.decision === "reject") { override.privRejected = true; return json({ request: { id: "ins_000001", status: "rejected" } }); }
      if (b.pingid?.method === "push" && b.pingid.result !== "approved") return json({ error: "pingid_denied", detail: "PingID: \"No, it's not me\" — nothing was approved" }, 403);
      if (b.pingid?.method === "passcode" && b.pingid.code !== "123123") return json({ error: "bad_passcode", detail: "wrong PingID passcode" }, 401);
      override.privApproved = true; override.privMethod = b.pingid.method;
      return json({ request: { id: "ins_000001", status: "approved", method: b.pingid.method } });
    }
    if (url === "/api/transfer" && override.transferFail) return json({ error: "internal_error" }, 500);
    if (url === "/api/transfer") {
      const b = JSON.parse(opts.body);
      const priv = (n) => ({ n, from: "policy", to: "approver", label: "HELD: queued", request: "r", response: "HTTP 403" });
      if (b.step_up_method === "privilege") {
        const presented = opts.headers && opts.headers["X-Procyon-Approval-Id"];
        if (presented === "ins_000001" && override.privApproved) {
          override.privApproved = false;
          return json({ decision: "PERMIT", reason: "approval presented", tool: b.tool, amount: Number(b.amount), receipt: "ins_000001", receiptKind: "privilege", approval: { id: "ins_000001", method: override.privMethod, status: "used" }, bands: DEFAULT_BANDS, traceId: "a".repeat(32), hops: [hop(1), hop(2), priv(3), { n: 4, from: "approver", to: "pingid", label: "PingID confirms the approver", request: "r", response: "ok" }, { n: 5, from: "policy", to: "transfer", label: "Receipt presented", request: "r", response: "HTTP 200" }] });
        }
        return json({ decision: "STEP_UP", reason: "held", tool: b.tool, amount: Number(b.amount), error: "pending_approval", detail: "action requires human approval", step_up_method: "privilege", approval: { status: "pending_approval", instruction_id: "ins_000001", policy_ids: ["ai-transfer-hitl:1"], reason: "r", retry_header: "X-Procyon-Approval-Id", open_for_s: 120, retry_within_s: 90 }, bands: DEFAULT_BANDS, traceId: "a".repeat(32), hops: [hop(1), hop(2), priv(3)] }, 403);
      }
      const bands = override.bands || DEFAULT_BANDS;
      const amt = Number(b.amount);
      // a retried call after a human beat is satisfied carries a receipt and permits — but ONLY
      // for the exact amount the human was shown; a retry at a different amount re-challenges.
      if (override.approved && override.approvedFor === amt) return json({ decision: "PERMIT", reason: "receipt presented", tool: b.tool, amount: amt, receipt: override.approvedKind === "push" ? "push-receipt-0001" : "hitl-receipt-0001", receiptKind: override.approvedKind || "hitl", bands, traceId: "a".repeat(32), hops: [hop(1), hop(2), hop(3)] }, 200);
      let decision = "PERMIT"; let status = 200; let reason = `amount ${amt} is below the confirm threshold`; let error; let detail; let step_up_method;
      if (b.step_up_method) { decision = "STEP_UP"; status = 428; reason = "sensitive agent-initiated action"; error = b.step_up_method === "ciba" ? "ciba_required" : "mcp_step_up_required"; step_up_method = b.step_up_method; }
      else if (amt > bands.denyCeilingUsd) { decision = "DENY"; status = 403; reason = `amount ${amt} exceeds the hard limit of ${bands.denyCeilingUsd}`; }
      else if (amt >= bands.mfaUsd) { decision = "STEP_UP"; status = 428; reason = `amount ${amt} is at or above the MFA threshold`; error = "mcp_step_up_required"; step_up_method = "p1mfa"; }
      else if (amt >= bands.confirmUsd) { decision = "HITL"; status = 428; reason = `amount ${amt} requires human consent`; error = "mcp_hitl_required"; }
      const challengeId = error === "mcp_hitl_required" ? "consent-1" : undefined;
      return json({ decision, reason, tool: b.tool, amount: amt, ...(error ? { error, detail: `${error}: the human beat is required`, ...(step_up_method ? { step_up_method } : {}), ...(challengeId ? { challengeId } : {}) } : { receipt: "hitl-receipt-0001", receiptKind: "hitl" }), bands, traceId: "a".repeat(32), hops: [hop(1), hop(2), hop(3)] }, status);
    }
    if (url === "/api/consent/respond") { const d = JSON.parse(opts.body).decision; if (d === "approved") { override.approved = true; override.approvedFor = 300; } return json({ challenge: { id: JSON.parse(opts.body).challengeId, status: d }, ...(d === "approved" ? { receipt: { id: "hitl-receipt-0001", amountBound: 300, kind: "hitl" } } : {}), workspace: "t" }); }
    if (url === "/api/mfa/push") return json({ challenge: { id: "push-0001", method: "pingid-push", status: "pending", bindingMessage: "Approve $150 transfer", expiresInSeconds: 60 }, workspace: "t" });
    if (url === "/api/mfa/push/push-0001/respond") { const d = JSON.parse(opts.body).decision; override.pushDecision = d; return json({ challenge: { id: "push-0001", status: d }, workspace: "t" }); }
    if (url === "/api/mfa/poll/push-0001") {
      if (override.pushDecision === "approved") { override.approved = true; override.approvedFor = 150; override.approvedKind = "push"; return json({ status: "verified", receipt: { id: "push-receipt-0001", ttlMs: 300000, kind: "push" } }); }
      if (override.pushDecision === "denied") return json({ status: "denied" });
      if (override.pushFailed) return json({ status: "failed", detail: "the push timed out with no answer" });
      return json({ status: "pending" });
    }
    if (url === "/api/mfa/challenge") return json({ challenge: { id: "mfa-1", method: "p1mfa", status: "pending", devices: [{ id: "dev-1", type: "OTP", label: "Demo device (OTP)" }] }, workspace: "t" });
    if (url === "/api/mfa/verify") {
      const b = JSON.parse(opts.body);
      if (b.otp !== "123123") return json({ error: "bad_otp", detail: "wrong code" }, 401);
      override.approved = true; override.approvedFor = 600;
      return json({ challenge: { id: b.challengeId, status: "verified" }, receipt: mfaReceipt, workspace: "t" });
    }
    if (url === "/api/ciba/bc-authorize") return json({ auth_req_id: "ciba-0001-abc", expires_in: 300, interval: 2, binding_message: `Approve $${JSON.parse(opts.body).amount} transfer`, workspace: "t" });
    if (url.startsWith("/api/ciba/poll/")) return json({ status: override.cibaApproved ? "approved" : "pending", ...(override.cibaApproved ? { receiptId: "hitl-receipt-0002" } : {}), workspace: "t" });
    if (url === "/api/ciba/respond") { const d = JSON.parse(opts.body).decision; if (d === "approved") { override.cibaApproved = true; override.approved = true; override.approvedFor = 150; } return json({ status: d, receiptId: "hitl-receipt-0002", workspace: "t" }); }
    if (url === "/api/ciba/pending") return json({ pending: [], workspace: "t" });
    if (url === "/api/pingid/status") {
      return json({ steps: PINGID_STEPS, done: override.pingidDone || [], complete: (override.pingidDone || []).length === PINGID_STEPS.length, liveConfigured: !!override.pingidLive, workspace: "t", ...(override.pingidLive ? { liveCheck: "node scripts/pingid-check.mjs" } : { liveHint: "Set the env vars." }) });
    }
    if (url === "/api/pingid/step") { const id = JSON.parse(opts.body).stepId; override.pingidDone = [...(override.pingidDone || []), id]; return json({ done: override.pingidDone, complete: override.pingidDone.length === PINGID_STEPS.length, workspace: "t" }); }
    if (url === "/api/pingid/reset") { override.pingidDone = []; return json({ done: [], complete: false, workspace: "t" }); }
    if (url === "/api/run-observability") return override.runObs ? override.runObs() : json({ record: null, message: "No Mock run yet in this workspace: run a scenario." });
    if (url === "/api/runs") return json({ workspace: "t", runs: [] });
    if (url === "/api/reset") { override = {}; return json({ reset: "ok" }); }
    return json({}, 404);
  });
}
beforeEach(() => { override = {}; mockFetch(); window.location.hash = ""; sessionStorage.clear(); sessionStorage.setItem("agentRun.console:/hitl-mfa-lab/", JSON.stringify("details")); localStorage.clear(); });

// No auto-run (owner rule 2026-11-19: the page must not fire a prompt on load): the visitor's
// first click on a scenario chip makes the agent call. `ready` performs that click.
const toGate = () => { window.location.hash = "#gate"; fireEvent(window, new Event("hashchange")); };
const ready = async () => {
  render(<App />); toGate();
  const chip = await screen.findByText("HITL: $300 needs human consent");
  await userEvent.click(chip);
  await screen.findByTestId("verdict");
};
// The open mode modal swallows every key (Escape, presenter P, typing), so a test that presses keys starts with its "Got it" already spent.
const readyClosed = async () => { sessionStorage.setItem("hmlab-mode-seen-mock", "1"); await ready(); };

describe("shell", () => {
  // Criterion 28 (top menu standard, owner 2026-12-06): the shared ShellBar draws the whole bar. Brand and nav left, the tools in the
  // catalogue order, no mode chip or VerifyMark by the brand, Business in the View menu, no Talk track tab (the toggle opens the dialog).
  it("draws the one shared ShellBar: brand, the four sections, the catalogue tools, Business in the View menu", async () => {
    override.info = () => ({ ok: true, status: 200, json: async () => ({ mode: "mock", simulated: true, hosted: false, realAvailable: false }) });
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    render(<App />);
    await screen.findByTestId("evidence-column");
    const bar = screen.getByTestId("shell-bar");
    expect(within(bar).getByTestId("shell-brand")).toHaveTextContent(/^HITL\s*HITL MFA Lab$/);
    expect(within(bar).getAllByRole("link").filter((a) => a.closest("nav[aria-label='Lab sections']")).map((a) => a.textContent)).toEqual(["Agent run", "Transfer gate", "Diagram", "Run file"]);
    expect(within(bar).queryByRole("link", { name: "Talk track" })).toBeNull();
    expect(screen.getByTestId("nav-agent")).toHaveAttribute("aria-current", "page");
    const order = [...bar.querySelectorAll("[data-cat]")].map((el) => el.dataset.cat).filter((c, i, all) => all.indexOf(c) === i);
    expect(order).toEqual(["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T12", "T13"]); // T6: Console view; T13: Menu
    expect(screen.queryByTestId("mode-badge")).toBeNull();
    expect(bar.querySelector(".verify, .shell-brand__tag, select")).toBeNull();
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(screen.getByTestId("mode-real"));
    expect(calls.some((c) => c.url === "/api/mode")).toBe(false);
    await userEvent.click(screen.getByTestId("view-menu"));
    const business = screen.getByTestId("vertical-select");
    expect(within(business).getByRole("button", { name: "Airline" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(within(business).getByRole("button", { name: "Retail" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/scenarios?vertical=retail")).toBe(true));
    await userEvent.click(screen.getByTestId("menu-button"));
    const sheet = screen.getByTestId("menu-sheet");
    expect(within(sheet).getByTestId("sheet-nav-runfile")).toBeInTheDocument();
    expect(within(sheet).getByTestId("sheet-story-toggle")).toBeInTheDocument();
    expect(within(sheet).getByTestId("sheet-shelf-link")).toBeInTheDocument();
    await userEvent.click(within(sheet).getByTestId("sheet-nav-gate"));
    expect(screen.queryByTestId("menu-sheet")).toBeNull();
    expect(window.location.hash).toBe("#gate");
  });

  // The real canonical host, bar and overlay are exercised here; no lab StoryRoot remains.
  it("has exactly one h1, the lab name, and one main landmark (ui-patterns H1)", async () => {
    override.info = () => ({ ok: true, status: 200, json: async () => ({ mode: "mock", simulated: true, hosted: false, realAvailable: false }) });
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    render(<App />);
    await screen.findByTestId("mode-seg");
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(/^Agent \+ Evidence$/);
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });
  it("has exactly one visible Console h1 and one main landmark on the default route", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    sessionStorage.setItem("agentRun.console:/hitl-mfa-lab/", JSON.stringify("console"));
    render(<App />);
    await screen.findByTestId("console-view");
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent(/^Ask the .* agent, then inspect the run$/);
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });

  it("Demo | Story is the bar's control: Story starts, is remembered, Exit goes back to Demo, and it can start again", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    const seen = [];
    const listen = (e) => seen.push(e.detail.on);
    window.addEventListener("story:view", listen);
    render(<App />);
    await screen.findByTestId("evidence-column");
    for (let round = 0; round < 2; round += 1) {
      await userEvent.click(screen.getByTestId("story-toggle-story"));
      await screen.findByTestId("story-exit");
      expect(localStorage.getItem("/hitl-mfa-lab/.story.view")).toBe("story");
      await userEvent.click(screen.getByTestId("story-exit"));
      await waitFor(() => expect(screen.queryByTestId("story-bar")).not.toBeInTheDocument());
      expect(screen.getByTestId("story-toggle-story")).toHaveAttribute("aria-pressed", "false");
      expect(localStorage.getItem("/hitl-mfa-lab/.story.view")).toBe("demo");
    }
    expect(seen).toEqual([true, false, true, false]);
    window.removeEventListener("story:view", listen);
  });

  it("restores and persists the one View menu's dark theme and large text", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    localStorage.setItem("hmlab.theme", "dark");
    localStorage.setItem("hmlab.fontSize", "L");
    const { unmount } = render(<App />);
    await screen.findByTestId("evidence-column");
    expect(document.documentElement).toHaveAttribute("data-theme", "dark");
    expect(document.documentElement.style.getPropertyValue("--fs")).toBe("18px");
    await userEvent.click(screen.getByTestId("view-menu"));
    expect(screen.getByTestId("view-font-L")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByTestId("view-theme-light"));
    await userEvent.click(screen.getByTestId("view-font-M"));
    expect(localStorage.getItem("hmlab.theme")).toBe("light");
    expect(localStorage.getItem("hmlab.fontSize")).toBe("M");
    unmount();
    render(<App />);
    await screen.findByTestId("evidence-column");
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(document.documentElement.style.getPropertyValue("--fs")).toBe("16px");
  });

  it("shows the Shelf button in the header, linking to the shelf URL from /api/shelf", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    render(<App />);
    await screen.findByTestId("evidence-column");
    const link = await screen.findByRole("link", { name: "Shelf" });
    expect(link).toHaveAttribute("href", "https://shelf.example:8443");
  });
  it("opens on a modal that says MOCK, with the SIMULATED line and no banner; Got it closes it and a remount in the same session does not bring it back", async () => {
    const { unmount } = render(<App />);
    const modal = await screen.findByTestId("mode-modal");
    expect(modal).toHaveAttribute("data-mode", "mock");
    expect(modal).toHaveTextContent(/MOCK/);
    expect(modal).toHaveTextContent(/SIMULATED: a mock transfer gate/);
    expect(screen.queryByTestId("banner")).toBeNull();
    expect(document.querySelector("main > .banner")).toBeNull();
    await userEvent.click(screen.getByTestId("mode-modal-ok"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    unmount();
    render(<App />);
    await screen.findByRole("option", { name: "Refund $300" }); // the story has loaded: the agent offers its prompts
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
  it("shows the mode and sends X-Workspace on API calls", async () => {
    await ready();
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    const ev = calls.find((c) => c.url === "/api/transfer");
    expect(ev.opts.headers["x-workspace"]).toMatch(/^[a-z0-9-]{1,40}$/);
  });
  it("Story proof counts only the gate's actual hops, then Reset clears them", async () => {
    const events = [];
    const listen = (e) => events.push(e.detail);
    window.addEventListener("hmlab:gate-proof", listen);
    await ready();
    expect(events.at(-1).hops).toHaveLength(3);
    expect(events.at(-1).hops.every((hop) => hop.ran && hop.origin === "simulated" && hop.decision === null)).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: /DENY: \$2500/ }));
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("DENIED"));
    await waitFor(() => expect(events.at(-1).hops.map((hop) => hop.decision)).toContain("refused"));
    await userEvent.click(screen.getByTestId("reset"));
    await waitFor(() => expect(events.at(-1).hops).toEqual([]));
    window.removeEventListener("hmlab:gate-proof", listen);
  });
  it("Reset calls /api/reset", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("reset"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/reset" && c.opts.method === "POST")).toBe(true));
  });
});

describe("transfer gate tab", () => {
  it("runs the HITL scenario: PAUSED verdict, block reason, hops and facts", async () => {
    await ready();
    expect(screen.getByTestId("verdict")).toHaveTextContent("PAUSED");
    expect(screen.getByTestId("verdict")).toHaveTextContent("human consent");
    expect(screen.getByTestId("hops")).toHaveTextContent(/traceparent: 00-a{32}-1{16}-01/);
    expect(screen.getByTestId("facts")).toHaveTextContent("measured");
  });
  it("routes the deny scenario to DENIED with the hard-limit reason", async () => {
    await ready();
    await userEvent.click(screen.getByRole("button", { name: /DENY: \$2500/ }));
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("DENIED"));
    expect(screen.getByTestId("verdict")).toHaveTextContent("no approval can clear it");
    expect(screen.getByTestId("lesson")).toHaveTextContent("Refused outright.");
  });
  it("the bands editor reconfigures the gate live and the same call flips", async () => {
    await ready();
    await userEvent.clear(screen.getByTestId("band-confirm"));
    await userEvent.type(screen.getByTestId("band-confirm"), "100");
    await userEvent.click(screen.getByTestId("bands-save"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/policy" && c.opts.method === "POST" && JSON.parse(c.opts.body).bands?.confirmUsd === 100)).toBe(true));
    await userEvent.click(screen.getByTestId("call-run"));
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("PAUSED"));
  }, 15000);
  it("the $300 HITL block opens the consent modal; approving retries and the receipt shows", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("call-run"));
    await waitFor(() => expect(screen.getByTestId("consent-modal")).toBeInTheDocument());
    expect(screen.getByTestId("consent-amount")).toHaveTextContent("$300");
    await userEvent.click(screen.getByTestId("consent-approve")); // the respond call mints the $300-bound receipt
    await waitFor(() => expect(screen.queryByTestId("consent-modal")).toBeNull());
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("PERMITTED"));
    expect(screen.getByTestId("receipt")).toHaveTextContent("hitl-receipt-0001");
  }, 15000);
  it("real OTP beat: only the text/email devices can be picked, PingID is greyed out (it is the next beat)", async () => {
    override.realOtp = true;
    await ready();
    await userEvent.clear(screen.getByTestId("call-amount"));
    await userEvent.type(screen.getByTestId("call-amount"), "600");
    await userEvent.click(screen.getByTestId("call-run"));
    const pingid = await screen.findByTestId("real-otp-device-PINGID_MOBILE");
    expect(pingid).toBeDisabled();
    expect(screen.getByTestId("real-otp-device-SMS")).toBeEnabled();
    await userEvent.click(pingid);
    expect(calls.some((c) => c.url === "/api/mfa/real-otp/select")).toBe(false);   // a greyed-out device never reaches PingOne
    await userEvent.click(screen.getByTestId("real-otp-device-SMS"));
    await waitFor(() => expect(screen.getByTestId("mfa-otp")).toBeInTheDocument());
    expect(screen.queryByTestId("mfa-pingid-hint")).toBeNull();
  }, 15000);
  it("the $600 STEP_UP block opens the MFA modal; the demo OTP verifies and retries", async () => {
    await ready();
    await userEvent.clear(screen.getByTestId("call-amount"));
    await userEvent.type(screen.getByTestId("call-amount"), "600");
    await userEvent.click(screen.getByTestId("call-run"));
    await waitFor(() => expect(screen.getByTestId("mfa-modal")).toBeInTheDocument());
    await userEvent.type(screen.getByTestId("mfa-otp"), "123123");
    await userEvent.click(screen.getByTestId("mfa-verify"));
    await waitFor(() => expect(screen.queryByTestId("mfa-modal")).toBeNull());
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("PERMITTED"));
  }, 15000);
  it("the declared CIBA trigger opens the phone panel; approving on the phone retries", async () => {
    await ready();
    await userEvent.selectOptions(screen.getByTestId("call-declared"), "ciba");
    await userEvent.clear(screen.getByTestId("call-amount"));
    await userEvent.type(screen.getByTestId("call-amount"), "150");
    await userEvent.click(screen.getByTestId("call-run"));
    await waitFor(() => expect(screen.getByTestId("ciba-modal")).toBeInTheDocument());
    expect(screen.getByTestId("ciba-phone")).toHaveTextContent("Approve $150 transfer");
    await userEvent.click(screen.getByTestId("ciba-approve"));
    await waitFor(() => expect(screen.queryByTestId("ciba-modal")).toBeNull(), { timeout: 6000 });
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("PERMITTED"), { timeout: 6000 });
  }, 20000);
  // The three human beats are the shared FloatingDialog (movable title bar, modal), and Escape dismisses each one like Dismiss.
  it("the consent modal is a FloatingDialog and Escape dismisses it", async () => {
    await readyClosed();
    await userEvent.click(screen.getByTestId("call-run"));
    const d = await screen.findByTestId("consent-modal");
    expect(d).toHaveAttribute("role", "dialog");
    expect(d).toHaveAttribute("aria-modal", "true");
    expect(d).toHaveAccessibleName("Human approval required");
    expect(within(d).getByTestId("fd-titlebar")).toHaveTextContent("Human approval required");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("consent-modal")).toBeNull());
  }, 15000);
  it("the MFA modal is a FloatingDialog and Escape dismisses it", async () => {
    await readyClosed();
    await userEvent.clear(screen.getByTestId("call-amount"));
    await userEvent.type(screen.getByTestId("call-amount"), "600");
    await userEvent.click(screen.getByTestId("call-run"));
    const d = await screen.findByTestId("mfa-modal");
    expect(d).toHaveAccessibleName("MFA step-up required");
    expect(within(d).getByTestId("fd-titlebar")).toHaveTextContent("MFA step-up required");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("mfa-modal")).toBeNull());
  }, 15000);
  it("the CIBA modal is a FloatingDialog and Escape dismisses it", async () => {
    await readyClosed();
    await userEvent.selectOptions(screen.getByTestId("call-declared"), "ciba");
    await userEvent.click(screen.getByTestId("call-run"));
    const d = await screen.findByTestId("ciba-modal");
    expect(d).toHaveAccessibleName("CIBA: approval requested out-of-band");
    expect(within(d).getByTestId("fd-titlebar")).toHaveTextContent("CIBA: approval requested out-of-band");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("ciba-modal")).toBeNull());
  }, 15000);
});

describe("flow and token reel on the transfer gate tab", () => {
  it("numbers the steps top to bottom (pick, flow, token reel, result) and folds the editors away", async () => {
    await ready();
    const order = ["step-pick", "step-flow", "step-reel", "step-result", "step-try", "step-evidence"].map((id) => screen.getByTestId(id));
    order.slice(1).forEach((el, i) => expect(order[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
    expect(screen.getByTestId("step-try").open).toBe(false);
    expect(screen.getByTestId("step-evidence").open).toBe(false);
  });
  it("says where the run is, and the reel waits on the human while the consent dialog is open", async () => {
    await ready();
    await waitFor(() => expect(screen.getByTestId("flow-now")).toHaveTextContent("waiting for the human to consent"));
    expect(screen.getByTestId("reel-challenge-state")).toHaveTextContent("waiting for the human");
    expect(within(screen.getByTestId("reel-challenge")).getAllByText("consent-1").length).toBeGreaterThan(0);
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("not issued yet");
  });
  it("after Approve the reel shows the receipt consumed and the transfer executed", async () => {
    await ready();
    await userEvent.click(await screen.findByTestId("consent-approve"));
    await waitFor(() => expect(screen.getByTestId("flow-now")).toHaveTextContent("the transfer executed"));
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("consumed on retry");
    expect(within(screen.getByTestId("reel-receipt")).getAllByText("hitl-receipt-0001").length).toBeGreaterThan(0);
    expect(screen.getByTestId("reel-outcome-state")).toHaveTextContent("executed");
  }, 15000);
  it("the MFA beat puts the challenge id and the credit's TTL on the reel", async () => {
    await ready();
    await userEvent.click(screen.getByText(/Try your own call/));
    await userEvent.selectOptions(screen.getByTestId("call-declared"), "p1mfa");
    await userEvent.click(screen.getByTestId("call-run"));
    await screen.findByTestId("mfa-modal");
    await waitFor(() => expect(within(screen.getByTestId("reel-challenge")).getAllByText("mfa-1").length).toBeGreaterThan(0));
    expect(within(screen.getByTestId("reel-receipt")).getAllByText("5 min").length).toBeGreaterThan(0);
  }, 15000);
  it("a DENY issues no credential", async () => {
    await ready();
    await userEvent.click(screen.getByText("DENY: $2500 exceeds the hard limit"));
    await waitFor(() => expect(screen.getByTestId("reel-challenge-state")).toHaveTextContent("refused"));
    expect(screen.getByTestId("reel-outcome-state")).toHaveTextContent("not executed");
    expect(screen.queryByTestId("reel-receipt")).toBeNull();
  }, 15000);
});

describe("PingID push step-up (real, when the PingOne worker is configured)", () => {
  it("the PUSH scenario shows the device picker, never the mock phone, and a PingID pick has no code box", async () => {
    override.realOtp = true;
    await ready();
    await userEvent.click(screen.getByText("PUSH: $150 approved with a PingID push on the phone"));
    expect(await screen.findByTestId("real-otp-devices")).toBeInTheDocument();
    expect(screen.getByTestId("mfa-modal")).toHaveTextContent("PingID push approval required");
    expect(screen.queryByTestId("push-phone")).toBeNull();
    expect(calls.some((c) => c.url === "/api/mfa/push")).toBe(false);   // the mock push endpoint is never called in Real mode
    expect(screen.getByTestId("real-otp-device-SMS")).toBeDisabled();   // the push beat offers only the PingID app
    expect(screen.getByTestId("real-otp-device-PINGID_MOBILE")).toBeEnabled();
    await userEvent.click(screen.getByTestId("real-otp-device-PINGID_MOBILE"));
    expect(await screen.findByTestId("mfa-pingid-hint")).toHaveTextContent("Approve it there");
    expect(screen.queryByTestId("mfa-otp")).toBeNull();          // a push pick has no code box: the approver just approves
    expect(screen.queryByTestId("mfa-verify")).toBeNull();
    expect(screen.getByTestId("mfa-restart")).toBeInTheDocument();   // but the beat can be started over
    expect(calls.some((c) => c.url === "/api/mfa/real-otp/verify")).toBe(false);
  }, 15000);
});

describe("PingID push approve (real, approve-only push)", () => {
  it("approving the push in the app finishes the PUSH beat with no code typed; the poll asks for a 'push' credit", async () => {
    override.realOtp = true;
    await ready();
    await userEvent.click(screen.getByText("PUSH: $150 approved with a PingID push on the phone"));
    await userEvent.click(await screen.findByTestId("real-otp-device-PINGID_MOBILE"));
    await screen.findByTestId("mfa-pingid-hint");
    await waitFor(() => expect(calls.some((c) => String(c.url).startsWith("/api/mfa/real-otp/poll?method=pingid-push"))).toBe(true), { timeout: 6000 });
    expect(screen.getByTestId("mfa-modal")).toBeInTheDocument();      // still pending: nothing closes it
    override.pushApproved = true;                                      // the approver taps Approve in the app
    await waitFor(() => expect(screen.queryByTestId("mfa-modal")).toBeNull(), { timeout: 8000 });
    expect(calls.some((c) => c.url === "/api/mfa/real-otp/verify")).toBe(false);   // no code was typed
  }, 20000);
  it("when the MFA policy has number matching ON, a PingID push pick keeps the code box (and still polls)", async () => {
    override.realOtp = true; override.numberMatching = true;
    await ready();
    await userEvent.click(screen.getByText("PUSH: $150 approved with a PingID push on the phone"));
    await userEvent.click(await screen.findByTestId("real-otp-device-PINGID_MOBILE"));
    expect(await screen.findByTestId("mfa-otp")).toBeInTheDocument();
    expect(screen.getByTestId("mfa-pingid-number-hint")).toHaveTextContent("type the number");
    expect(screen.queryByTestId("mfa-pingid-hint")).toBeNull();
    await waitFor(() => expect(calls.some((c) => String(c.url).startsWith("/api/mfa/real-otp/poll"))).toBe(true), { timeout: 6000 });
  }, 20000);
  it("30 s with no answer shows a no-push hint, and Send another push cancels, reopens and selects the device again", async () => {
    override.realOtp = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await ready();
      await userEvent.click(screen.getByText("PUSH: $150 approved with a PingID push on the phone"));
      await userEvent.click(await screen.findByTestId("real-otp-device-PINGID_MOBILE"));
      await screen.findByTestId("mfa-pingid-hint");
      expect(screen.queryByTestId("mfa-push-late")).toBeNull();          // not yet: a push can take a few seconds
      await act(async () => { vi.advanceTimersByTime(29000); });
      expect(screen.queryByTestId("mfa-push-late")).toBeNull();
      await act(async () => { vi.advanceTimersByTime(2000); });
      expect(screen.getByTestId("mfa-push-late")).toHaveTextContent("open the PingID app");
      const sends = () => calls.filter((c) => c.url === "/api/mfa/real-otp/select").length;
      expect(sends()).toBe(1);
      await userEvent.click(screen.getByTestId("mfa-push-resend"));
      await waitFor(() => expect(sends()).toBe(2));                      // the same device was selected again
      expect(calls.some((c) => c.url === "/api/mfa/real-otp/cancel")).toBe(true);
      await waitFor(() => expect(screen.queryByTestId("mfa-push-late")).toBeNull());   // the hint resets and waits again
      expect(screen.getByTestId("mfa-pingid-hint")).toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  }, 20000);
  it("the no-push hint never shows for an approved push", async () => {
    override.realOtp = true;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await ready();
      await userEvent.click(screen.getByText("PUSH: $150 approved with a PingID push on the phone"));
      await userEvent.click(await screen.findByTestId("real-otp-device-PINGID_MOBILE"));
      await screen.findByTestId("mfa-pingid-hint");
      override.pushApproved = true;
      await act(async () => { vi.advanceTimersByTime(5000); });
      await waitFor(() => expect(screen.queryByTestId("mfa-modal")).toBeNull());
      await act(async () => { vi.advanceTimersByTime(40000); });
      expect(screen.queryByTestId("mfa-push-late")).toBeNull();
    } finally { vi.useRealTimers(); }
  }, 20000);
  it("an SMS pick is never polled", async () => {
    override.realOtp = true;
    await ready();
    await userEvent.clear(screen.getByTestId("call-amount"));
    await userEvent.type(screen.getByTestId("call-amount"), "600");
    await userEvent.click(screen.getByTestId("call-run"));   // the OTP beat: SMS is the device here (the push beat offers only PingID)
    await userEvent.click(await screen.findByTestId("real-otp-device-SMS"));
    await screen.findByTestId("mfa-otp");
    await new Promise((r) => setTimeout(r, 2600));
    expect(calls.some((c) => String(c.url).startsWith("/api/mfa/real-otp/poll"))).toBe(false);
  }, 15000);
});

describe("PingID push step-up (mock phone)", () => {
  const start = async () => { await ready(); await userEvent.click(screen.getByText("PUSH: $150 approved with a PingID push on the phone")); await userEvent.click(screen.getByText("PUSH: $150 approved with a PingID push on the phone")); return screen.findByTestId("push-modal"); };
  it("the declared push opens the push dialog with the binding message, says it is a MOCK push, and the reel waits on the phone", async () => {
    await start();
    expect(screen.getByTestId("push-amount")).toHaveTextContent("$150");
    expect(screen.getByTestId("push-modal")).toHaveTextContent(/mock/i);
    await screen.findByTestId("push-phone");
    expect(screen.getByTestId("push-modal")).toHaveTextContent("Approve $150 transfer");
    expect(screen.getByTestId("flow-now")).toHaveTextContent(/PingID push went to the approver/);
    expect(screen.getByTestId("reel-challenge")).toHaveTextContent("PingID push challenge");
    expect(within(screen.getByTestId("reel-challenge")).getAllByText("push-0001").length).toBeGreaterThan(0);
    expect(screen.getByTestId("reel-receipt")).toHaveTextContent("PingID push credit");
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("not issued yet");
  }, 15000);
  it("Approve on the mock phone mints the credit, the call is retried once and the reel shows the push credit consumed", async () => {
    await start();
    await userEvent.click(await screen.findByTestId("push-approve"));
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("PERMITTED"), { timeout: 8000 });
    expect(screen.queryByTestId("push-modal")).toBeNull();
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("consumed on retry");
    expect(within(screen.getByTestId("reel-receipt")).getAllByText("push-receipt-0001").length).toBeGreaterThan(0);
    expect(screen.getByTestId("reel-outcome-state")).toHaveTextContent("executed");
  }, 20000);
  it("\"No, it's not me\" leaves it held: nothing is issued and the flow says so", async () => {
    await start();
    await userEvent.click(await screen.findByTestId("push-deny"));
    await waitFor(() => expect(screen.getByTestId("flow-now")).toHaveTextContent(/No, it's not me/), { timeout: 8000 });
    expect(screen.queryByTestId("push-modal")).toBeNull();
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("none issued");
    expect(screen.getByTestId("reel-outcome-state")).toHaveTextContent("not executed");
  }, 20000);
  it("the ad-hoc call offers the pingid-push declared step-up too", async () => {
    await ready();
    await userEvent.click(screen.getByText(/Try your own call/));
    await userEvent.selectOptions(screen.getByTestId("call-declared"), "pingid-push");
    await userEvent.click(screen.getByTestId("call-run"));
    await screen.findByTestId("push-modal");
  }, 15000);
});

describe("Privilege hold confirmed with PingID", () => {
  const start = async () => { await ready(); await userEvent.click(screen.getByText("PRIVILEGE: $150 held for PingID approval")); return screen.findByTestId("privilege-modal"); };
  it("the held call opens the approver's HITL Requests; the reel shows the 403 and waits for PingID", async () => {
    await start();
    expect(screen.getByTestId("privilege-queue")).toHaveTextContent("ins_000001");
    expect(screen.getByTestId("flow-now")).toHaveTextContent(/AI Gateway.*HITL Requests/);
    expect(screen.getByTestId("reel-challenge-state")).toHaveTextContent("pending_approval");
    expect(screen.getByTestId("reel-pingid-state")).toHaveTextContent("waiting for the approver");
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("not issued yet");
  }, 15000);
  it("Approve asks PingID; a push approval issues the approval, the agent retries with the header and the transfer executes", async () => {
    await start();
    await userEvent.click(screen.getByTestId("privilege-approve"));
    expect(screen.getByTestId("pingid-phone")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("pingid-approve"));
    await waitFor(() => expect(screen.getByTestId("flow-now")).toHaveTextContent("PingID confirmed the approver"));
    expect(screen.getByTestId("verdict")).toHaveTextContent("PERMITTED");
    expect(screen.getByTestId("reel-pingid-state")).toHaveTextContent("approver confirmed");
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("used on retry");
    expect(screen.getByTestId("reel-outcome-state")).toHaveTextContent("executed");
    const retry = calls.filter((c) => c.url === "/api/transfer").at(-1);
    expect(retry.opts.headers["X-Procyon-Approval-Id"]).toBe("ins_000001");
  }, 15000);
  it('"No, it\'s not me" approves nothing: the request stays held and no retry is made', async () => {
    await start();
    const before = calls.filter((c) => c.url === "/api/transfer").length;
    await userEvent.click(screen.getByTestId("privilege-approve"));
    await userEvent.click(screen.getByTestId("pingid-deny"));
    await waitFor(() => expect(screen.getByTestId("privilege-msg")).toHaveTextContent("nothing was approved"));
    expect(screen.getByTestId("privilege-modal")).toBeInTheDocument();
    expect(calls.filter((c) => c.url === "/api/transfer").length).toBe(before);
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("not issued yet");
  }, 15000);
  it("a wrong passcode is refused; the right one approves", async () => {
    await start();
    await userEvent.click(screen.getByTestId("privilege-approve"));
    await userEvent.type(screen.getByTestId("pingid-code"), "000000");
    await userEvent.click(screen.getByTestId("pingid-verify"));
    await waitFor(() => expect(screen.getByTestId("privilege-msg")).toHaveTextContent("wrong PingID passcode"));
    await userEvent.clear(screen.getByTestId("pingid-code"));
    await userEvent.type(screen.getByTestId("pingid-code"), "123123");
    await userEvent.click(screen.getByTestId("pingid-verify"));
    await waitFor(() => expect(screen.getByTestId("verdict")).toHaveTextContent("PERMITTED"));
    expect(screen.getByTestId("reel-pingid-state")).toHaveTextContent("approver confirmed");
  }, 15000);
  it("Reject needs no PingID and leaves nothing executed", async () => {
    await start();
    await userEvent.click(screen.getByTestId("privilege-reject"));
    await waitFor(() => expect(screen.queryByTestId("privilege-modal")).toBeNull());
    expect(screen.getByTestId("flow-now")).toHaveTextContent("rejected");
    expect(screen.getByTestId("reel-pingid-state")).toHaveTextContent("not asked");
    expect(screen.getByTestId("reel-outcome-state")).toHaveTextContent("not executed");
  }, 15000);
});

describe("Real mode (owner-run)", () => {
  const realReady = async () => { override.info = () => ({ ok: true, status: 200, json: async () => ({ mode: "real", simulated: true, hosted: false, realAvailable: true }) }); render(<App />); toGate(); await screen.findByText("PRIVILEGE: $150 held for PingID approval"); await userEvent.click(screen.getByText("PRIVILEGE: $150 held for PingID approval")); return screen.findByTestId("real-panel"); };
  it("says plainly what is real, shows the Real panel, and sends NOTHING to the mock gate or the real gateway until the owner presses the button", async () => {
    await realReady();
    await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "real"));
    expect(screen.getByTestId("mode-modal")).toHaveTextContent(/REAL/);
    expect(screen.getByTestId("mode-modal")).toHaveTextContent(/Every scenario is real in Real mode/);
    expect(screen.getByTestId("mode-modal")).toHaveTextContent(/stay simulated/);
    expect(screen.queryByTestId("banner")).toBeNull();
    expect(screen.getByTestId("real-empty")).toBeInTheDocument();
    expect(calls.some((c) => c.url === "/api/transfer" && JSON.parse(c.opts.body).step_up_method === "privilege")).toBe(false);
    expect(calls.some((c) => c.url === "/api/privilege/real/call")).toBe(false);
    expect(screen.queryByTestId("privilege-modal")).toBeNull();
  }, 15000);
  it("Send the real call: the held answer is drawn as OBSERVED in the flow, the reel and the shared trace panel; the approval id is prefilled", async () => {
    await realReady();
    await userEvent.click(screen.getByTestId("real-call"));
    await waitFor(() => expect(screen.getByTestId("flow-now")).toHaveTextContent(/your AI Gateway \(observed\)/));
    expect(screen.getByTestId("reel-challenge-state")).toHaveTextContent("pending_approval (observed)");
    expect(screen.getByTestId("real-approval").value).toBe("ins_real1");
    expect(screen.getByText(/What Privilege did/i)).toBeInTheDocument();
    expect(JSON.parse(calls.filter((c) => c.url === "/api/privilege/real/call")[0].opts.body)).toEqual({ tool: "IndexMappingTool", amount: 150 });
  }, 15000);
  it("when the retry executes, a modal confirms the PingID push was approved on the phone (the phone is off camera)", async () => {
    await realReady();
    expect(screen.queryByTestId("pingid-confirmed-modal")).toBeNull();
    await userEvent.click(screen.getByTestId("real-call"));
    await userEvent.click(await screen.findByTestId("real-retry"));
    const modal = await screen.findByTestId("pingid-confirmed-modal");
    expect(screen.getByTestId("pingid-confirmed")).toHaveTextContent(/push was approved/i);
    expect(screen.getByTestId("pingid-confirmed")).toHaveTextContent(/on their phone/i);
    expect(screen.getByTestId("pingid-confirmed-id")).toHaveTextContent("ins_real1");
    await userEvent.click(screen.getByTestId("pingid-confirmed-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("pingid-confirmed-modal")).toBeNull());
  }, 15000);
  it("a held retry (the id was refused or the push not yet answered) shows no confirmation modal", async () => {
    await realReady();
    override.stillHeld = true;
    await userEvent.click(screen.getByTestId("real-call"));
    await userEvent.click(await screen.findByTestId("real-retry"));
    await screen.findByTestId("real-msg");
    expect(screen.queryByTestId("pingid-confirmed-modal")).toBeNull();
    override.stillHeld = false;
  }, 15000);
  it("after the owner approves in their console, the retry carries the id; PingID is shown as INFERRED, never as reported", async () => {
    await realReady();
    await userEvent.click(screen.getByTestId("real-call"));
    await userEvent.click(await screen.findByTestId("real-retry"));
    await waitFor(() => expect(screen.getByTestId("flow-now")).toHaveTextContent(/lab can only infer/));
    expect(JSON.parse(calls.filter((c) => c.url === "/api/privilege/real/call").at(-1).opts.body)).toEqual({ approvalId: "ins_real1", tool: "IndexMappingTool", amount: 150 });
    expect(screen.getByTestId("reel-pingid-state")).toHaveTextContent("approver confirmed (inferred)");
    expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("used on retry");
  }, 15000);
  it("an unreachable gateway is a named message in the page and a failure trace, not a blank or a crash", async () => {
    await realReady();
    override.realFail = true;
    await userEvent.click(screen.getByTestId("real-call"));
    await waitFor(() => expect(screen.getByTestId("real-msg")).toHaveTextContent("Could not reach the gateway"));
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "real");
  }, 15000);
  it("the Real panel says PingID goes through Privilege, and the lab offers no PingID push of its own", async () => {
    await realReady();
    expect(screen.getByTestId("real-checklist")).toHaveTextContent(/MFA is Enabled/);
    expect(screen.getByTestId("real-checklist")).toHaveTextContent(/Require human approval/);
    expect(screen.getByTestId("real-checklist")).toHaveTextContent(/the hold itself sends them the push/);
    expect(screen.queryByText(/direct push from this lab/)).toBeNull();
    expect(screen.queryByTestId("real-pingid-phone")).toBeNull();
    expect(screen.queryByTestId("real-push-send")).toBeNull();
    expect(calls.some((c) => c.url.startsWith("/api/privilege/real/pingid"))).toBe(false);
  }, 15000);
  it("after the hold the lab retries by itself with the instruction id (no button), and shows the run once Privilege's approval lets it through", async () => {
    await realReady();
    await userEvent.click(screen.getByTestId("real-call"));
    expect(await screen.findByTestId("real-waiting")).toHaveTextContent(/Privilege has sent the PingID push to the approvers/);
    await waitFor(() => expect(screen.getByTestId("reel-receipt-state")).toHaveTextContent("used on retry"), { timeout: 9000 });
    expect(JSON.parse(calls.filter((c) => c.url === "/api/privilege/real/call").at(-1).opts.body)).toEqual({ approvalId: "ins_real1", tool: "IndexMappingTool", amount: 150 });
    expect(screen.queryByTestId("real-waiting")).toBeNull();
  }, 20000);
  it("while the gateway still answers the same hold, the lab keeps waiting and counts the tries; Stop waiting ends it", async () => {
    await realReady();
    override.stillHeld = true;
    await userEvent.click(screen.getByTestId("real-call"));
    await waitFor(() => expect(screen.getByTestId("real-waiting")).toHaveTextContent(/1 so far/), { timeout: 9000 });
    expect(screen.queryByTestId("real-msg")).toBeNull();
    await userEvent.click(screen.getByTestId("real-stop-waiting"));
    expect(screen.getByTestId("real-waiting")).toHaveTextContent(/Stopped waiting/);
    const before = calls.filter((c) => c.url === "/api/privilege/real/call").length;
    await new Promise((r) => setTimeout(r, 3500));
    expect(calls.filter((c) => c.url === "/api/privilege/real/call").length).toBe(before);
  }, 25000);
  it("the mock Try-your-own-call is not offered on the Real scenario, so a mock id can never reach the real gateway", async () => {
    await realReady();
    await userEvent.click(screen.getByText(/Try your own call/));
    expect(screen.getByTestId("try-disabled")).toBeInTheDocument();
    expect(screen.queryByTestId("call-run")).toBeNull();
  }, 15000);
  it("in Real mode every scenario's call carries its tool and amount", async () => {
    await realReady();
    await userEvent.click(screen.getByText("HITL: $300 needs human consent"));
    await waitFor(() => expect(screen.getByTestId("real-call")).toHaveTextContent(/\$300/));
    await userEvent.click(screen.getByTestId("real-call"));
    expect(JSON.parse(calls.filter((c) => c.url === "/api/privilege/real/call").at(-1).opts.body)).toEqual({ tool: "IndexMappingTool", amount: 300 });
  }, 15000);
});

describe("run observability (rule 27) on the Transfer gate tab", () => {
  const ROWS = (source, origin) => ({
    runId: `run-${source}-1`, window: { from: "2026-11-22T10:00:00.000Z", to: "2026-11-22T10:00:02.000Z" }, source, excerpt: true, truncated: false,
    rows: [{ id: "r1", at: "2026-11-22T10:00:01.000Z", atExact: "2026-11-22T10:00:01.000Z", layer: source === "mock" ? "authorize" : "gateway", product: "p", outcome: "info", message: `${source} row for the run`, origin }],
    coverage: { person: "not-logged", agent: "not-logged", authorize: source === "mock" ? origin : "not-logged", privilege: "not-logged", gateway: source === "mock" ? "not-logged" : origin, resource: "not-logged" },
    reasons: { person: "a", agent: "b", privilege: "c", resource: "d", [source === "mock" ? "gateway" : "authorize"]: "e" }, partial: {}, summary: { allowed: 0, refused: 0, blocked: 0, info: 1, unverified: 0 },
  });
  const reads = () => calls.filter((c) => c.url === "/api/run-observability");
  const realReady = async () => { override.info = () => ({ ok: true, status: 200, json: async () => ({ mode: "real", simulated: true, hosted: false, realAvailable: true }) }); render(<App />); toGate(); await screen.findByText("PRIVILEGE: $150 held for PingID approval"); };

  it("before a scenario runs the panel is empty and the server is not asked; after it, the panel shows the record the server built, tagged simulated", async () => {
    override.runObs = () => ({ ok: true, status: 200, json: async () => ROWS("mock", "simulated") });
    render(<App />);
    toGate();
    await screen.findByText("HITL: $300 needs human consent");
    expect(screen.getByTestId("ro-empty")).toBeInTheDocument();
    expect(reads().length).toBe(0);
    await userEvent.click(screen.getByText("HITL: $300 needs human consent"));
    expect(await screen.findByTestId("ro-table")).toBeInTheDocument();
    expect(screen.getByTestId("ro-basis")).toHaveTextContent(/^Simulated/);
    expect(screen.getByTestId("ro-lab-note")).toHaveTextContent(/mock of PingOne Authorize/);
    expect(reads().every((c) => !c.opts.method || c.opts.method === "GET")).toBe(true);
  }, 15000);

  it("a human beat is read again after it (the consent answer), and a failed attempt that began no run says so instead of showing the older record", async () => {
    override.runObs = () => ({ ok: true, status: 200, json: async () => ROWS("mock", "simulated") });
    await ready();
    await screen.findByTestId("ro-table");
    const before = reads().length;
    await userEvent.click(await screen.findByTestId("consent-approve"));
    await waitFor(() => expect(reads().length).toBeGreaterThan(before));
    override.transferFail = true;
    await userEvent.click(screen.getByText("DENY: $2500 exceeds the hard limit"));
    expect(await screen.findByTestId("ro-no-run")).toHaveTextContent(/began no run/);
    expect(screen.queryByTestId("ro-table")).toBeNull();
  }, 20000);

  it("Real: before a run the panel is empty and asks for nothing; the real call reads the Real record, tagged response, and the lab says it has no logs to re-read", async () => {
    override.runObs = () => ({ ok: true, status: 200, json: async () => ROWS("real", "response") });
    await realReady();
    expect(screen.getByTestId("ro-empty")).toBeInTheDocument();
    expect(reads().length).toBe(0);
    await userEvent.click(screen.getByTestId("real-call"));
    expect(await screen.findByTestId("ro-table")).toBeInTheDocument();
    expect(document.querySelector('tr[data-origin="response"]')).toBeTruthy();
    expect(screen.getByTestId("ro-lab-note")).toHaveTextContent(/reads no product logs, so there is nothing to re-read/);
    expect(screen.queryByText(/Re-read logs/)).toBeNull();
  }, 20000);

  it("a push the agent finds unanswered re-reads the record once: the server records the lapse on a poll, which is not a write", async () => {
    override.runObs = () => ({ ok: true, status: 200, json: async () => ROWS("mock", "simulated") });
    render(<App />);
    toGate();
    await userEvent.click(await screen.findByText("PUSH: $150 approved with a PingID push on the phone"));
    await screen.findByTestId("push-modal");
    await waitFor(() => expect(reads().length).toBeGreaterThanOrEqual(2)); // the call, then the push that was sent
    const before = reads().length;
    override.pushFailed = true;
    await waitFor(() => expect(screen.getByTestId("push-wait")).toHaveTextContent(/timed out or failed/), { timeout: 5000 });
    await waitFor(() => expect(reads().length).toBeGreaterThan(before));
    const after = reads().length;
    await new Promise((r) => setTimeout(r, 2500));
    expect(reads().length).toBe(after);
  }, 20000);

  it("the retry after a human beat is marked X-Hmlab-Retry, and the first call is not", async () => {
    await ready();
    await userEvent.click(await screen.findByTestId("consent-approve"));
    await waitFor(() => expect(calls.filter((c) => c.url === "/api/transfer").length).toBe(2));
    const [first, retry] = calls.filter((c) => c.url === "/api/transfer");
    expect(first.opts.headers["X-Hmlab-Retry"]).toBeUndefined();
    expect(retry.opts.headers["X-Hmlab-Retry"]).toBe("1");
  }, 15000);

  it("Real: the automatic retry that the gateway holds again adds nothing, so it does not ask for the record again; the first call and an answer that added a row do", async () => {
    override.runObs = () => ({ ok: true, status: 200, json: async () => ROWS("real", "response") });
    await realReady();
    override.stillHeld = true;
    await userEvent.click(screen.getByText("PRIVILEGE: $150 held for PingID approval"));
    await userEvent.click(screen.getByTestId("real-call"));
    await screen.findByTestId("ro-table");
    const before = reads().length;
    await waitFor(() => expect(screen.getByTestId("real-waiting")).toHaveTextContent(/1 so far/), { timeout: 9000 });
    expect(calls.filter((c) => c.url === "/api/privilege/real/call").length).toBeGreaterThanOrEqual(2);
    expect(reads().length).toBe(before);
  }, 25000);

  it("Real: a reply that came back after Reset is said so on the panel, not shown as 'no run yet'", async () => {
    override.runObs = () => ({ ok: true, status: 200, json: async () => ROWS("real", "response") });
    await realReady();
    override.afterReset = true;
    await userEvent.click(screen.getByText("PRIVILEGE: $150 held for PingID approval"));
    await userEvent.click(screen.getByTestId("real-call"));
    expect(await screen.findByTestId("ro-after-reset")).toHaveTextContent(/arrived after Reset/);
    expect(reads().length).toBe(0);
  }, 20000);

  it("Real: a call the lab refused before making it (busy) began no run; one that got no reply did (the server reads it)", async () => {
    override.runObs = () => ({ ok: true, status: 200, json: async () => ROWS("real", "response") });
    await realReady();
    await userEvent.click(screen.getByText("PRIVILEGE: $150 held for PingID approval"));
    override.realBusy = true;
    await userEvent.click(screen.getByTestId("real-call"));
    expect(await screen.findByTestId("ro-no-run")).toBeInTheDocument();
    expect(reads().length).toBe(0);
    override.realBusy = false; override.realFail = true;
    await userEvent.click(screen.getByTestId("real-call"));
    await waitFor(() => expect(screen.queryByTestId("ro-no-run")).toBeNull());
    await waitFor(() => expect(reads().length).toBeGreaterThan(0));
  }, 20000);
});

describe("diagram tab", () => {
  it("draws the boxes from /api/diagram and Simulate highlights a step; Reset clears it", async () => {
    await ready();
    await userEvent.click(screen.getByRole("link", { name: "Diagram" }));
    expect(await screen.findByText("Transfer gate: amount bands")).toBeInTheDocument();
    expect(calls.some((c) => c.url.startsWith("/api/diagram?vertical=airlines"))).toBe(true);
    expect(screen.getByTestId("mode-modal")).toBeInTheDocument();
    expect(screen.getByLabelText("Walkthrough speed")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /simulate/i }));
    expect(await screen.findByTestId("pattern-now")).toHaveTextContent("Step 1: tools/call");
    await userEvent.click(screen.getByTestId("reset"));
    await waitFor(() => expect(screen.queryByTestId("pattern-now")).toBeNull());
  });
});

describe("talk track and presenter mode", () => {
  it("Help describes the default Agent run, View menu, all nine uses, and Real gateway calls for each", async () => {
    const { HELP_SECTIONS } = await import("./helpContent.js");
    const help = HELP_SECTIONS.flatMap((section) => section.body).join("\n");
    expect(help).toMatch(/default tab is Agent run/i);
    expect(help).toMatch(/View menu/i);
    expect(help).toMatch(/nine scenarios/i);
    expect(help).toMatch(/ALLOW: \$120 and PUSH: \$150/i);
    expect(help).toMatch(/whichever scenario is selected.*real gateway call/i);
    expect(help).not.toMatch(/eight scenarios|ONE scenario real|other scenario stays simulated/i);
    const readme = await import("node:fs").then(({ readFileSync }) => readFileSync(`${process.cwd()}/../README.md`, "utf8"));
    expect(readme).toMatch(/each selected scenario sends its real gateway call/i);
    expect(readme).toMatch(/receipt-specific REPLAY and BOUND mechanics remain simulated/i);
    expect(readme).not.toMatch(/makes ONE scenario real|Every other scenario stays simulated/);
  });
  // Q4 of the top menu standard: the Talk track is the bar's toggle and the shared TalkTrackDialog, not a tab. Nothing is lost: the
  // presenter lessons and every scenario's note are in the dialog, in that order.
  it("the Talk track toggle opens the dialog with the lessons and every scenario note; presenter mode keeps the mode modal; Esc leaves", async () => {
    await ready();
    expect(screen.queryByRole("link", { name: "Talk track" })).toBeNull();
    await userEvent.click(screen.getByTestId("talk-track-toggle"));
    const dialog = await screen.findByTestId("talk-track-dialog");
    expect(screen.getByTestId("talk-track-toggle")).toHaveAttribute("aria-pressed", "true");
    const items = within(screen.getByTestId("talk-track")).getAllByRole("listitem");
    expect(items).toHaveLength(STORY.talkTrack.length + STORY.scenarios.length);
    expect(dialog).toHaveTextContent("Everything is simulated.");
    for (const sc of STORY.scenarios) {
      const item = items.find((li) => within(li).getByRole("heading").textContent === sc.title);
      expect(item, sc.id).toBeTruthy();
      expect(item).toHaveTextContent(sc.lesson);
    }
    await userEvent.click(screen.getByTestId("talk-track-toggle"));
    await waitFor(() => expect(screen.queryByTestId("talk-track-dialog")).toBeNull());
    await userEvent.click(screen.getByTestId("presenter")); // the toolbar button: the open modal swallows the P key
    expect(await screen.findByTestId("presenter-say")).toHaveTextContent("One policy decides by band.");
    expect(screen.getByTestId("mode-modal")).toHaveTextContent(/SIMULATED/);
    expect(document.querySelector(".app--presenter")).not.toBeNull();
    await userEvent.click(screen.getByTestId("mode-modal-ok")); // keys reach the page again once Got it is spent
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".app--presenter")).toBeNull();
  });
  it("an old #talk link opens the Talk track dialog on the Agent run tab", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    window.location.hash = "#talk";
    render(<App />);
    expect(await screen.findByTestId("talk-track-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("nav-agent")).toHaveAttribute("aria-current", "page");
  });
  it("teaching stays off the agent view: no page intro or presenter aside there; the intro stays on the other tabs", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    render(<App />);
    await screen.findByTestId("evidence-column");
    expect(screen.queryByText("intro text")).toBeNull();
    await userEvent.click(screen.getByTestId("presenter"));
    expect(screen.queryByTestId("presenter-say")).toBeNull();
    await userEvent.click(screen.getByTestId("nav-gate"));
    expect(await screen.findByTestId("presenter-say")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("presenter"));
    expect(await screen.findByText("intro text")).toBeInTheDocument();
  });
  it("the Run file tab sits beside Transfer gate and Diagram and holds the last Agent run", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    render(<App />);
    await screen.findByTestId("evidence-column");
    await userEvent.click(screen.getByTestId("nav-runfile"));
    expect(window.location.hash).toBe("#runfile");
    expect(await screen.findByTestId("run-file-source")).toHaveTextContent(/No run yet/);
    expect(screen.getByTestId("import-run")).toBeInTheDocument();
  });
  // Review P2-1: the Run file tab is one click away, so leaving the Agent run tab must not wipe the conversation or the evidence.
  it("going to Run file and back keeps the Agent run conversation", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    render(<App />);
    await screen.findByTestId("evidence-column");
    await userEvent.type(screen.getByTestId("composer-input"), "refund $300");
    await userEvent.click(screen.getByTestId("composer-send"));
    await waitFor(() => expect(screen.getByTestId("agent-column").textContent).toMatch(/Yourefund \$300/)); // this file's mock /api/transfer sends no demoHops: the chat is the proof
    const said = screen.getByTestId("agent-column").textContent;
    await userEvent.click(screen.getByTestId("nav-runfile"));
    expect(await screen.findByTestId("run-file")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("nav-agent"));
    expect(screen.getByTestId("agent-column")).toBeVisible();
    expect(screen.getByTestId("agent-column").textContent).toMatch(/Yourefund \$300/);
    expect(screen.getByTestId("agent-column").textContent).toBe(said);
  });
  // Review P2-3: Story remembered from an earlier visit reaches the agent column once the page has loaded (steps forced on).
  it("Story on at load reaches the agent column: Show each step is forced on", async () => {
    sessionStorage.setItem("hmlab-mode-seen-mock", "1");
    localStorage.setItem("/hitl-mfa-lab/.story.view", "story");
    render(<App />);
    expect(await screen.findByTestId("story-bar")).toBeInTheDocument();
    await userEvent.click(await screen.findByTestId("story-next"));
    await waitFor(() => expect(screen.getByTestId("agent-column")).toHaveClass("agentcol"));
    expect(screen.queryByTestId("steps-switch")).toBeNull(); // Console has no duplicate older Details-only switch.
  });
  it("the hosted build says HOSTED SIMULATION in the Mock modal", async () => {
    STORY.hosted = true;
    try { render(<App />); await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveTextContent(/HOSTED SIMULATION: a mock transfer gate/)); expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true"); }
    finally { STORY.hosted = false; }
  });
});

describe("diagram edge labels", () => {
  it("nudges the two labels of a back-and-forth pair in opposite directions and leaves the rest alone", () => {
    const steps = [{ from: "a", to: "b" }, { from: "b", to: "a" }, { from: "a", to: "c" }];
    expect(labelOffsets(steps)).toEqual([-16, 16, 0]);
    expect(labelOffsets([])).toEqual([]);
  });
});

describe("PingID setup wizard", () => {
  it("opens from the button, shows the measured steps and marks one done", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("pingid-setup-open"));
    const d = await screen.findByTestId("pingid-wizard");
    expect(d).toHaveAccessibleName("Configure PingID for a user");
    expect(within(d).getByText("1. Assign the MFA sign-on policy")).toBeInTheDocument();
    await userEvent.click(within(d).getByTestId("pingid-mark-policy-assigned"));
    await waitFor(() => expect(within(d).getByText("done")).toBeInTheDocument());
    await waitFor(() => expect(within(d).getByTestId("pingid-mark-signin-enrol")).toBeInTheDocument());
    await userEvent.click(within(d).getByTestId("pingid-mark-signin-enrol"));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/pingid/step" && JSON.parse(c.opts.body).stepId === "signin-enrol")).toBe(true));
  });
  it("without live config it shows the env hint; with live config it names the owner-run checker", async () => {
    await ready();
    await userEvent.click(screen.getByTestId("pingid-setup-open"));
    expect(await screen.findByTestId("pingid-wizard")).toHaveTextContent("Set the env vars.");
  });
  it("with the live env vars set the wizard names the owner-run checker, never a value", async () => {
    override.pingidLive = true;
    await ready();
    await userEvent.click(screen.getByTestId("pingid-setup-open"));
    const d = await screen.findByTestId("pingid-wizard");
    expect(d).toHaveTextContent("node scripts/pingid-check.mjs");
  });
  it("Escape closes the dialog", async () => {
    await readyClosed();
    await userEvent.click(screen.getByTestId("pingid-setup-open"));
    await screen.findByTestId("pingid-wizard");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("pingid-wizard")).toBeNull());
  });
});

describe("the mode modal on every tab, presenter mode and hosted mode (the old banner is gone)", () => {
  it("is visible (not hidden, not display:none) over every tab, and no banner is left", async () => {
    await ready();
    expect(screen.getByTestId("mode-modal")).toBeVisible();
    for (const name of ["Diagram", "Run file"]) {
      await userEvent.click(screen.getByRole("link", { name }));
      expect(screen.getByTestId("mode-modal")).toBeVisible();
      expect(screen.queryByTestId("banner")).toBeNull();
    }
  });
  it("hosted: says HOSTED SIMULATION from /api/info even before /api/scenarios answers, never plain SIMULATED", async () => {
    override.info = async () => ({ ok: true, status: 200, json: async () => ({ mode: "mock", simulated: true, hosted: true }) });
    override.scenarios = () => new Promise(() => {});
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveTextContent(/HOSTED SIMULATION: a mock transfer gate/));
    expect(screen.getByTestId("mode-modal")).not.toHaveTextContent(/SIMULATED \//);
    expect(screen.getByTestId("mode-modal")).toBeVisible();
  });
  it("while /api/info has not answered, and when both calls fail, no modal shows (the mode is not known)", async () => {
    override.info = async () => json404();
    override.scenarios = async () => json404();
    function json404() { return { ok: false, status: 404, json: async () => ({}) }; }
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the lab");
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });
  it("local Mock says the MFA step-up is the one exception to 'nothing calls a real provider'; the REAL line says only PRIVILEGE is real", async () => {
    render(<App />);
    expect(await screen.findByTestId("mode-modal")).toHaveTextContent(LINE_LOCAL);
    expect(LINE_LOCAL).toMatch(/except the MFA step-up when a PingOne worker is set/);
  });
  it("switching to Real shows REAL even though MOCK was dismissed in this session", async () => {
    const { unmount } = render(<App />);
    await userEvent.click(await screen.findByTestId("mode-modal-ok"));
    unmount();
    override.info = () => ({ ok: true, status: 200, json: async () => ({ mode: "real", simulated: true, hosted: false, realAvailable: true }) });
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "real"));
  });
});
