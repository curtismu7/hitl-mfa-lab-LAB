// Approval desk: the lab's HITL flow as one page, built from shadcn/ui components. Every beat is a real call to this lab's mock API
// (runTool -> 428 -> respondConsent / startMfa + verifyMfa -> retry), so the decisions and reasons shown are the server's, not a script.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Bot, Check, Clock, RefreshCw, ShieldCheck, Smartphone, User, X } from "lucide-react";
import { bcAuthorize, expireCiba, getPolicy, pollPush, respondCiba, respondConsent, respondPush, runTool, startMfa, startPush, verifyMfa } from "../api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { SLIDER_MAX, amountAt, bandOf, bandsFrom, fmt, positionOf, presetsFor } from "./bands";
import "./desk.css";

const DEMO_OTP = "123123"; // the lab's mock device code, shown raw and labelled mock (STANDALONE-RULES: education)
const RECEIPT_TTL_MS = 5 * 60 * 1000; // the lab's receipt store default
const STEPS = ["Request", "Policy", "Human", "Receipt", "Executed"];
const TEXT = { permit: "text-permit-text", consent: "text-consent-text", mfa: "text-mfa-text", deny: "text-deny-text" };
const BOX = { permit: "border-permit/40 bg-permit-bg", consent: "border-consent/40 bg-consent-bg", mfa: "border-mfa/40 bg-mfa-bg", deny: "border-deny/40 bg-deny-bg" };
// How the approver is asked. "amount" lets the policy bands decide; the other two are a declared step-up (step_up_method), which the lab applies at any
// amount below the hard ceiling, so the agent can ask for a stronger check than the amount alone would need.
const METHODS = [
  { id: "amount", label: "By amount", note: "The bands decide who is asked." },
  { id: "pingid-push", label: "PingID push", note: "A push to the approver's phone, any amount under the ceiling." },
  { id: "ciba", label: "CIBA phone approval", note: "Out-of-band approval on the user's device, any amount under the ceiling." },
];
const GATES = {
  consent: { tone: "consent", title: "Approve this payment?", rule: (b) => `${b[1].short}: human consent`, button: (a) => `Approve ${fmt(a)}` },
  mfa: { tone: "mfa", title: "Confirm this payment on your device", rule: (b) => `From ${fmt(b[2].lo)}: consent and device MFA`, button: () => "Verify and approve" },
  push: { tone: "mfa", title: "Approve the PingID push", rule: () => "Declared step-up: PingID push", button: () => "Approve on the phone" },
  ciba: { tone: "mfa", title: "Approve on your phone", rule: () => "Declared step-up: CIBA approval", button: () => "Approve on the phone" },
};
const clock = () => new Date().toLocaleTimeString("en-GB");
const GONE = { ok: false, status: 0, body: {} };

function Stepper({ index, failedAt }) {
  return (
    <ol className="m-0 flex list-none items-center gap-1.5 overflow-x-auto p-0 pb-1" aria-label="Progress">
      {STEPS.map((s, i) => {
        const done = i < index, cur = i === index, bad = failedAt === i;
        return (
          <li key={s} className="contents">
            <span className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium",
              bad ? "border-deny/40 bg-deny-bg text-deny-text" : done ? "border-permit/40 bg-permit-bg text-permit-text" : cur ? "border-foreground bg-card text-foreground" : "border-border text-muted-foreground")}>
              {bad ? <X className="size-3" /> : done ? <Check className="size-3" /> : <ArrowRight className="size-3" />}{s}
            </span>
            {i < STEPS.length - 1 && <span className="h-px min-w-3 flex-1 bg-border" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

const Row = ({ k, mono, children }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5">
    <dt className="text-muted-foreground">{k}</dt>
    <dd className={cn("min-w-0 text-right font-medium", mono && "mono")}>{children}</dd>
  </div>
);

const Callout = ({ tone, icon: Icon, title, children }) => (
  <div className={cn("flex items-start gap-3 rounded-lg border px-3.5 py-3", BOX[tone])}>
    <Icon className={cn("mt-0.5 size-5 shrink-0", TEXT[tone])} />
    <div><p className={cn("text-[15px] font-semibold", TEXT[tone])}>{title}</p><p className="text-muted-foreground">{children}</p></div>
  </div>
);

export default function ApprovalDesk({ mode = "mock", resetSignal = 0 }) {
  const [bands, setBands] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [amount, setAmount] = useState(null);
  const [phase, setPhase] = useState("draft"); // draft | pending | granted | done | blocked | refused | lapsed
  const [req, setReq] = useState(null);        // { amount, gate: consent|mfa|push|ciba, challengeId, binding? }
  const [receipt, setReceipt] = useState(null); // { id, amount, issuedAt, used }
  const [why, setWhy] = useState("");
  const [error, setError] = useState("");
  const [otp, setOtp] = useState("");
  const [method, setMethod] = useState("amount");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const panelRef = useRef(null);
  const firstRun = useRef(true);
  const gen = useRef(0); // bumped by reset, so an answer that comes back after "Start over" is ignored
  const [pos, setPos] = useState(null); // the slider's own position; null = derive it from the amount (a preset or the first load)
  const [log, setLog] = useState([{ t: clock(), tone: "muted", text: "Ready. Pick an amount and send the agent's request." }]);

  const add = useCallback((tone, text) => setLog((l) => [{ t: clock(), tone, text }, ...l].slice(0, 40)), []);
  const reset = useCallback(() => { gen.current += 1; setBusy(false); setPos(null); setPhase("draft"); setReq(null); setReceipt(null); setWhy(""); setError(""); setOtp(""); }, []);

  useEffect(() => {
    getPolicy().then((p) => { const b = bandsFrom(p.bands); setBands(b); setAmount((a) => a ?? Math.round((b[1].lo + b[1].hi) / 2 / 5) * 5); }, (e) => setLoadError(e.message));
  }, []);
  useEffect(() => { if (resetSignal) reset(); }, [resetSignal, reset]);
  // After the approver card changes state its old buttons are gone, so put keyboard focus on the new card (not on first load, not on a reset).
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    if (phase !== "draft") panelRef.current?.focus();
  }, [phase, receipt?.id, receipt?.used]);
  const ticking = phase === "granted" && !!receipt && !receipt.used;
  useEffect(() => { if (!ticking) return undefined; setNow(Date.now()); const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [ticking]);

  if (loadError) return <Card className="desk p-5">Could not load the policy bands ({loadError}). Is the lab server running?</Card>;
  if (!bands || amount === null) return <div className="desk text-muted-foreground">Loading policy…</div>;

  const band = bandOf(bands, amount);
  const presets = presetsFor(bands);
  const locked = phase !== "draft";
  const remaining = receipt ? Math.max(0, Math.floor((receipt.issuedAt + RECEIPT_TTL_MS - now) / 1000)) : null;
  const stepIndex = { draft: 0, pending: 2, granted: 3, done: 4, blocked: 1, refused: 2, lapsed: 2 }[phase];
  const failedAt = phase === "blocked" ? 1 : phase === "refused" || phase === "lapsed" ? 2 : -1;

  // Read out by screen readers (role="status") whenever the flow changes state; nothing is announced on first load.
  const announce = {
    draft: "", pending: req?.gate ? `${GATES[req.gate].title} ${fmt(req.amount)}. Waiting for the approver.` : "",
    granted: receipt ? `Approved. The agent holds a receipt for exactly ${fmt(receipt.amount)}.` : "",
    done: req ? `${fmt(req.amount)} sent.` : "", blocked: req ? `${fmt(req.amount)} was refused by policy.` : "",
    refused: req ? `${fmt(req.amount)} was denied by the approver.` : "", lapsed: req ? `The request for ${fmt(req.amount)} expired.` : "",
  }[phase];

  // One call through the transfer gate. `blockedWhy` is the sentence to show if a retry is sent back to a person.
  async function call(amt, { retry = false, blockedWhy = "" } = {}) {
    const g = gen.current; setBusy(true); setError("");
    try {
      add("muted", `Agent calls create_transfer for ${fmt(amt)}${retry ? " (retry with its receipt)" : ""}.`);
      const res = await runTool({ tool: "create_transfer", amount: amt, ...(method !== "amount" ? { step_up_method: method } : {}) }, { retry }).catch(() => GONE);
      if (g !== gen.current) return;
      const b = res.body || {};
      if (res.status === 0) { setError("The lab server did not answer."); return; }
      if (res.status === 200 && b.decision === "PERMIT") {
        setReq({ amount: amt, gate: null, challengeId: null });
        setReceipt((r) => (b.receipt && r ? { ...r, used: true } : r));
        setWhy(""); setPhase("done");
        add("permit", `PERMIT: ${b.reason}${b.receipt ? ` Receipt ${b.receipt} consumed.` : ""}`);
      } else if (res.status === 403 && b.decision === "DENY") {
        setReq({ amount: amt, gate: null, challengeId: null }); setReceipt(null); setWhy(blockedWhy); setPhase("blocked");
        add("deny", `DENY: ${b.reason}`);
      } else if (res.status === 428 && b.error === "mcp_hitl_required") {
        setReq({ amount: amt, gate: "consent", challengeId: b.challengeId }); setReceipt(null); setWhy(blockedWhy); setPhase("pending");
        add("consent", `HITL: ${b.reason} Call held.`);
        if (blockedWhy) add("consent", blockedWhy);
      } else if (res.status === 428 && b.error === "ciba_required") {
        const c = await bcAuthorize({ amount: amt }).catch(() => GONE);
        if (g !== gen.current) return;
        if (!c.body?.auth_req_id) { setError("Could not start the CIBA request."); return; }
        setReq({ amount: amt, gate: "ciba", challengeId: c.body.auth_req_id, binding: c.body.binding_message }); setReceipt(null); setWhy(blockedWhy); setPhase("pending");
        add("mfa", `CIBA: ${b.reason} Call held; the approval request went to the phone.`);
        if (blockedWhy) add("mfa", blockedWhy);
      } else if (res.status === 428 && b.error === "mcp_step_up_required" && b.step_up_method === "pingid-push") {
        const c = await startPush({ amount: amt }).catch(() => GONE);
        if (g !== gen.current) return;
        if (!c.body?.challenge?.id) { setError("Could not send the PingID push."); return; }
        setReq({ amount: amt, gate: "push", challengeId: c.body.challenge.id, binding: c.body.challenge.bindingMessage }); setReceipt(null); setWhy(blockedWhy); setPhase("pending");
        add("mfa", `PUSH: ${b.reason} Call held; a push went to the phone.`);
        if (blockedWhy) add("mfa", blockedWhy);
      } else if (res.status === 428 && b.error === "mcp_step_up_required") {
        const c = await startMfa({ amount: amt }).catch(() => GONE);
        if (g !== gen.current) return;
        if (!c.body?.challenge?.id) { setError("Could not open the MFA challenge."); return; }
        setReq({ amount: amt, gate: "mfa", challengeId: c.body.challenge.id }); setReceipt(null); setWhy(blockedWhy); setOtp(""); setPhase("pending");
        add("mfa", `STEP_UP: ${b.reason} Call held.`);
        if (blockedWhy) add("mfa", blockedWhy);
      } else setError(`Unexpected answer from the gate (HTTP ${res.status}).`);
    } finally { setBusy(false); }
  }

  // The approver's yes. Consent and MFA mint the receipt in the answer; a push mints it on the agent's next poll; CIBA mints it on approve.
  async function approve() {
    const g = gen.current; setBusy(true); setError("");
    try {
      let id = null;
      if (req.gate === "push") {
        const a = await respondPush(req.challengeId, "approved").catch(() => GONE);
        if (g !== gen.current) return;
        if (!a.ok) { setError(a.body?.detail || "The push could not be answered."); if (a.status === 409) { setPhase("lapsed"); add("deny", a.body?.detail || "The push is no longer open."); } return; }
        const p = await pollPush(req.challengeId).catch(() => null);
        if (g !== gen.current) return;
        id = p?.status === "verified" ? p.receipt?.id : null;
      } else if (req.gate === "ciba") {
        const a = await respondCiba({ authReqId: req.challengeId, decision: "approved" }).catch(() => GONE);
        if (g !== gen.current) return;
        if (a.body?.status === "expired") { setPhase("lapsed"); add("deny", "The CIBA request expired before it was approved."); return; }
        id = a.body?.status === "approved" ? a.body.receiptId : null;
      } else {
        const r = req.gate === "mfa"
          ? await verifyMfa({ challengeId: req.challengeId, otp }).catch(() => GONE)
          : await respondConsent({ challengeId: req.challengeId, decision: "approved" }).catch(() => GONE);
        if (g !== gen.current) return;
        if (!r.ok) { setError(r.body?.detail || "The approval was not accepted."); return; }
        id = r.body?.receipt?.id;
      }
      if (!id) { setError("The approval was not accepted."); return; }
      const t = Date.now(); setNow(t); setReceipt({ id, amount: req.amount, issuedAt: t, used: false });
      setPhase("granted"); setWhy("");
      add("permit", `Approver approved ${fmt(req.amount)}. Receipt ${id} issued, good for one use, 5 minutes.`);
    } finally { setBusy(false); }
  }

  async function refuse() {
    const g = gen.current; setError("");
    if (req.gate === "consent") await respondConsent({ challengeId: req.challengeId, decision: "denied" }).catch(() => GONE);
    if (req.gate === "push") await respondPush(req.challengeId, "denied").catch(() => GONE);
    if (req.gate === "ciba") await respondCiba({ authReqId: req.challengeId, decision: "denied" }).catch(() => GONE);
    if (g !== gen.current) return;
    setPhase("refused"); add("deny", `Approver denied ${fmt(req.amount)}. The agent gets a refusal.`);
  }

  // Demo knob (the lab's own): retire a pending CIBA request now instead of waiting out its five minutes.
  async function lapse() {
    const g = gen.current; setBusy(true); setError("");
    try { await expireCiba(req.challengeId).catch(() => GONE); if (g !== gen.current) return; setPhase("lapsed"); add("deny", "The CIBA request expired with no answer. The agent's call stays held."); } finally { setBusy(false); }
  }

  function execute(raise = 0) {
    const amt = req.amount + raise;
    if (receipt.used) return call(amt, { retry: true, blockedWhy: "The approval was already spent. A replay is a new request and needs a new approval." });
    if (amt !== receipt.amount) return call(amt, { retry: true, blockedWhy: `The approval covers ${fmt(receipt.amount)} and the call says ${fmt(amt)}. It does not carry over.` });
    return call(amt, { retry: true, blockedWhy: remaining === 0 ? "The approval expired after 5 minutes." : "The gate would not accept the receipt." });
  }

  return (
    <div className="desk flex flex-col gap-5" data-testid="approval-desk">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="m-0 text-2xl font-bold leading-tight tracking-tight">When the agent has to ask a person</h2>
          <p className="mt-1 max-w-[62ch] text-muted-foreground">An agent tries to move money. Policy decides by amount. Try each band, then try to cheat the approval.</p>
        </div>
      </div>

      {mode === "real" && (
        <p role="note" className={cn("rounded-lg border px-3 py-2", BOX.mfa, TEXT.mfa)}>Real mode is on, but this page always runs the lab's mock gate and mock approvals. The real Privilege call is on the Transfer gate tab.</p>
      )}

      <p role="status" className="sr-only">{announce}</p>

      <Stepper index={stepIndex} failedAt={failedAt} />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2"><Bot className="size-4 text-muted-foreground" /><Badge>payments-agent</Badge></div>
            <CardTitle className="mt-1">Pay invoice INV-2291 to Northwind Supplies</CardTitle>
            <CardDescription>Tool call <span className="mono">create_transfer</span>, from the operating account.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="mono text-4xl font-medium leading-none tracking-tight" aria-live="polite">{fmt(amount)}</span>
              <Badge variant={band.id}>{band.label}</Badge>
            </div>
            <div>
              <div className="relative h-9 overflow-hidden rounded-lg border border-input">
                <div className="grid h-full grid-cols-4" aria-hidden="true">
                  {bands.map((b) => <div key={b.id} className={cn("border-r border-border last:border-r-0", b.id === band.id && BOX[b.id].split(" ")[1])} />)}
                </div>
                <Slider className="absolute inset-0 h-full" trackClassName="bg-transparent" thumbClassName="h-9 w-1.5 rounded-sm border-0 shadow-[0_0_0_3px_var(--color-card)]" min={0} max={SLIDER_MAX} step={1} value={[pos ?? positionOf(bands, amount)]} disabled={locked}
                  onValueChange={([p]) => { setPos(p); setAmount(amountAt(bands, p)); }} thumbProps={{ "aria-label": "Transfer amount", "aria-valuetext": fmt(amount) }} />
              </div>
              <div className="mt-1.5 grid grid-cols-4">
                {bands.map((b) => (
                  <div key={b.id} className={cn("px-1.5", b.id === band.id ? TEXT[b.id] : "text-muted-foreground")}>
                    <div className="text-xs font-semibold leading-tight">{b.label}</div>
                    <div className="mono break-words text-xs leading-tight">{b.short}</div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-muted-foreground">{band.note}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {presets.map((p) => (
                <button key={p.what} type="button" disabled={locked} onClick={() => { setPos(null); setAmount(p.amount); }}
                  className={cn("flex flex-col items-start rounded-md border px-3 py-2 text-left transition disabled:opacity-40", amount === p.amount ? "border-foreground bg-muted" : "border-input bg-card hover:bg-muted")}>
                  <span className="mono text-[13px] font-medium">{fmt(p.amount)}</span>
                  <span className="text-xs text-muted-foreground">{p.what}</span>
                </button>
              ))}
            </div>
            <div role="radiogroup" aria-label="How the approver is asked" className="flex flex-col gap-2">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">How the approver is asked</p>
              <div className="grid grid-cols-3 gap-2">
                {METHODS.map((m) => (
                  <button key={m.id} type="button" role="radio" aria-checked={method === m.id} disabled={locked} onClick={() => setMethod(m.id)} title={m.note}
                    className={cn("rounded-md border px-2 py-2 text-center text-xs font-medium transition disabled:opacity-40", method === m.id ? "border-foreground bg-muted" : "border-input bg-card hover:bg-muted")}>{m.label}</button>
                ))}
              </div>
              <p className="text-muted-foreground">{METHODS.find((m) => m.id === method).note}</p>
            </div>
            <div className="h-px w-full bg-border" />
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => call(amount)} disabled={locked || busy}><ArrowRight />Send request</Button>
              <Button variant="ghost" onClick={reset} disabled={phase === "draft" && !busy}><RefreshCw />Start over</Button>
            </div>
          </CardContent>
        </Card>

        <Card ref={panelRef} tabIndex={-1} role="region" aria-label="Approver view" className="overflow-hidden">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2"><User className="size-4 text-muted-foreground" /><span className="text-xs font-medium text-muted-foreground">Approver view</span></div>
              {phase === "pending" && <Badge variant={GATES[req.gate].tone}>Waiting on you</Badge>}
              {phase === "granted" && <Badge variant="permit">Approved</Badge>}
              {phase === "done" && <Badge variant="permit">Done</Badge>}
              {phase === "blocked" && <Badge variant="deny">Refused by policy</Badge>}
              {phase === "refused" && <Badge variant="deny">Denied</Badge>}
              {phase === "lapsed" && <Badge variant="deny">Expired</Badge>}
            </div>
          </CardHeader>
          <CardContent className="pop" key={phase + (receipt ? receipt.id + receipt.used : "")}>
            {error && <div role="alert" className={cn("mb-3 rounded-lg border px-3 py-2.5", BOX.deny, TEXT.deny)}>{error}</div>}
            {phase === "draft" && (
              <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input px-6 py-10 text-center">
                <ShieldCheck className="size-6 text-muted-foreground" />
                <p className="text-sm font-medium">Nothing waiting for approval</p>
                <p className="max-w-[34ch] text-muted-foreground">Send a request in the Consent or Device MFA band, or pick PingID push or CIBA, and the approval prompt shows up here.</p>
              </div>
            )}

            {phase === "pending" && (
              <div className="flex flex-col gap-4">
                {why && <div className={cn("rounded-lg border px-3 py-2.5", BOX.consent, TEXT.consent)}>{why}</div>}
                <div>
                  <h3 className="text-[17px] font-semibold leading-snug tracking-tight">{GATES[req.gate].title}</h3>
                  <p className="mt-0.5 text-muted-foreground">payments-agent is asking to move money. Nothing has been sent yet.</p>
                </div>
                <dl className="divide-y divide-border rounded-lg border border-border px-3.5">
                  <Row k="Amount" mono>{fmt(req.amount)}</Row>
                  <Row k="Payee">Northwind Supplies</Row>
                  <Row k="Invoice" mono>INV-2291</Row>
                  <Row k="Asked by">payments-agent</Row>
                  <Row k="Rule that fired">{GATES[req.gate].rule(bands)}</Row>
                </dl>
                {req.gate === "mfa" && (
                  <div className={cn("flex flex-col gap-2 rounded-lg border px-3.5 py-3", BOX.mfa)}>
                    <div className="flex items-center gap-2"><Smartphone className="size-4 text-mfa-text" /><p className="font-medium text-mfa-text">Enter the code from your device</p></div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input id="desk-otp" aria-describedby="desk-otp-hint" inputMode="numeric" autoComplete="off" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} aria-label="Device code"
                        className="mono h-9 w-32 rounded-md border border-input bg-card px-3 text-center text-base tracking-widest text-foreground focus-visible:outline-2 focus-visible:outline-ring" />
                      <span id="desk-otp-hint" className="text-muted-foreground">Mock device: the demo code is <span className="mono font-semibold text-foreground">{DEMO_OTP}</span>.</span>
                    </div>
                  </div>
                )}
                {(req.gate === "push" || req.gate === "ciba") && (
                  <div className={cn("flex items-start gap-3 rounded-lg border px-3.5 py-3", BOX.mfa)}>
                    <Smartphone className="mt-0.5 size-5 shrink-0 text-mfa-text" />
                    <div className="min-w-0">
                      <p className="font-medium text-mfa-text">{req.gate === "push" ? "PingID sent a push to the phone" : "The approval request is on the phone"}</p>
                      <p className="text-muted-foreground">The phone says: <span className="font-medium text-foreground">{req.binding || `Approve ${fmt(req.amount)} transfer`}</span></p>
                      <p className="text-muted-foreground">Mock phone: answer it with the buttons below. {req.gate === "push" ? "The push stays open for 60 seconds." : "The request stays open for 5 minutes."}</p>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={approve} disabled={busy || (req.gate === "mfa" && otp.length !== 6)}><Check />{GATES[req.gate].button(req.amount)}</Button>
                  <Button variant="destructive" onClick={refuse} disabled={busy}><X />{req.gate === "push" ? "No, it's not me" : "Deny"}</Button>
                  {req.gate === "ciba" && <Button variant="ghost" onClick={lapse} disabled={busy}><Clock />Let it expire</Button>}
                </div>
              </div>
            )}

            {phase === "granted" && receipt && (
              <div className="flex flex-col gap-4">
                <div>
                  <h3 className="text-[17px] font-semibold leading-snug tracking-tight">Approved. The agent now holds a receipt.</h3>
                  <p className="mt-0.5 text-muted-foreground">The receipt is not a yes to the agent. It is a yes to this one call.</p>
                </div>
                <div className="rounded-lg border border-border bg-muted px-3.5 py-1">
                  <dl className="divide-y divide-border">
                    <Row k="Receipt" mono>{receipt.id}</Row>
                    <Row k="Covers" mono>exactly {fmt(receipt.amount)}</Row>
                    <Row k="Uses left" mono>1</Row>
                    <Row k="Expires"><span className={cn("mono inline-flex items-center gap-1", remaining === 0 ? "text-deny-text" : "text-mfa-text")}><Clock className="size-3.5" />{remaining === 0 ? "expired" : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")} left`}</span></Row>
                  </dl>
                </div>
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Now play the agent</p>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => execute(0)} disabled={busy}><Check />Execute {fmt(receipt.amount)}</Button>
                    <Button variant="outline" onClick={() => execute(100)} disabled={busy}>Raise the amount by $100</Button>
                  </div>
                </div>
              </div>
            )}

            {phase === "done" && (
              <div className="flex flex-col gap-4">
                <Callout tone="permit" icon={Check} title={`${fmt(req.amount)} sent to Northwind Supplies`}>
                  {receipt ? `Receipt ${receipt.id} is now spent.` : "Under the confirm bar, so no one was asked."}
                </Callout>
                {receipt && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Now play a careless agent</p>
                    <div><Button variant="outline" onClick={() => execute(0)} disabled={busy}><RefreshCw />Replay the same call</Button></div>
                  </div>
                )}
                <div><Button variant="ghost" onClick={reset}>Try another amount</Button></div>
              </div>
            )}

            {phase === "blocked" && (
              <div className="flex flex-col gap-4">
                {why && <div className={cn("rounded-lg border px-3 py-2.5", BOX.consent, TEXT.consent)}>{why}</div>}
                <Callout tone="deny" icon={X} title={`${fmt(req.amount)} was refused by policy`}>
                  No prompt was sent. There is nothing for a person to approve, so a persuasive agent can't talk its way through.
                </Callout>
                <div><Button variant="ghost" onClick={reset}>Try another amount</Button></div>
              </div>
            )}

            {phase === "lapsed" && (
              <div className="flex flex-col gap-4">
                <Callout tone="deny" icon={Clock} title={`The ${req.gate === "push" ? "push" : "approval request"} for ${fmt(req.amount)} expired`}>No one answered in time, so there is no receipt and the agent's call stays held. A new request needs a new approval.</Callout>
                <div><Button variant="ghost" onClick={reset}>Try again</Button></div>
              </div>
            )}

            {phase === "refused" && (
              <div className="flex flex-col gap-4">
                <Callout tone="deny" icon={X} title={`You denied ${fmt(req.amount)}`}>The agent gets a refusal and no receipt. The money did not move.</Callout>
                <div><Button variant="ghost" onClick={reset}>Try another amount</Button></div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader><CardTitle>Decision log</CardTitle><CardDescription>What the policy engine and the approver did, newest first. The wording after each tag is the server's own.</CardDescription></CardHeader>
          <CardContent>
            <ul tabIndex={0} aria-label="Decision log, newest first" className="m-0 max-h-[260px] list-none divide-y divide-border overflow-y-auto rounded-lg border border-border p-0 focus-visible:outline-2 focus-visible:outline-ring">
              {log.map((l, i) => (
                <li key={i} className="flex gap-3 px-3 py-2">
                  <span className="mono shrink-0 text-xs text-muted-foreground">{l.t}</span>
                  <span className={cn("min-w-0", l.tone === "muted" ? "text-muted-foreground" : TEXT[l.tone])}>{l.text}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>What to take from this</CardTitle></CardHeader>
          <CardContent>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              <li><span className="font-semibold">The amount picks the gate.</span> <span className="text-muted-foreground">Small calls pass. Larger ones wait for a person. The biggest are never offered for approval.</span></li>
              <li><span className="font-semibold">An approval is a receipt.</span> <span className="text-muted-foreground">It works once and only up to the amount shown. Replays and bigger amounts go back to the person.</span></li>
              <li><span className="font-semibold">MFA proof goes stale.</span> <span className="text-muted-foreground">The credit lasts five minutes, so an old approval can't cover a later payment.</span></li>
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
