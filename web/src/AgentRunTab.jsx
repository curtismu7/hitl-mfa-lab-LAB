// Agent run tab: a chat with the refunds agent on the left (the approved mock, docs/final-ui-standard/after-hitl-full-app.html in
// AI-DEMO-Standalone; owner 2026-12-02: the agent interface is the whole idea, not a use-case list and a Run button). The visitor types a
// request or picks a prompt; caseFor() reads it as one of the lab's own use cases or a typed amount the engine decides. The shared evidence
// column is on the right: exactly the shared EvidenceColumn's five views, Flow first (owner go 2026-11-30). The lab's run-file tools (Raw event,
// Import / Back to live runner, the downloads, Decisions, the request shape) are on the Run file tab, fed by onRecord (owner answer 2026-12-06). A hold pauses the reveal inside the turn and the lab's own human-beat
// endpoints answer it — nothing is rebuilt. The reply is derived from the call's HTTP status and the run's hops (guide rule: nothing invented).
// This tab always runs the lab's MOCK engine (POST /api/transfer), whatever the Mock | Real switch says (owner 2026-11-30): its hops are mock:true and
// say so. The one real AI Gateway call lives on the Transfer gate tab.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AgentColumn from "./agent-run/AgentColumn.jsx";
import EvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import ConsoleViews, { nextConsoleStep } from "./agent-run/ConsoleViews.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import Beat from "./agent-run/Beat.jsx";
import { nowOf } from "./agent-run/nowLine.js";
import { governanceOf } from "./agent-run/governance.js";
import { Json } from "./components/JsonPane.jsx";
import { AIRLINE } from "./brand/airlineBrand.js";
import { BUSY } from "./agent-run/beatHost";
import { getJson, runTool, respondConsent, startMfa, verifyMfa, startPush, respondPush, pollPush, bcAuthorize, respondCiba, decidePrivilege } from "./api";

const DEMO_OTP = "123123"; // the labelled demo OTP the MFA beat shows (docs/talk-track.md)
const HOLD_ERRORS = new Set(["pending_approval", "mcp_hitl_required", "mcp_step_up_required", "ciba_required"]);
const heldKindOf = (body) => (body && HOLD_ERRORS.has(body.error) ? body.error : null);
const pendingOf = (body) => (heldKindOf(body) ? { kind: heldKindOf(body), method: body.step_up_method || null } : null);

// The reply comes from the evidence: the call's HTTP status, the run's decision and its error. Nothing the engine did not produce.
// A 4xx answer is never PERMIT; a hold says it is a hold.
export const storyPromptsOf = (cases) => cases.flatMap((c) => {
  const outcome = autoOutcome(c);
  return outcome ? [{ id: c.id, text: promptOf(c), outcome }] : [];
});

export const replyOf = (body = {}, status = null) => {
  const held = heldKindOf(body);
  if (body.decision === "DENY") return { who: "Transfer gate", outcome: "DENY", text: `I could not complete that. ${body.reason || "The policy refused the call."} Nothing reached the tool.` };
  if (held === "ciba_required") return { who: "Transfer gate", outcome: "HOLD", text: "I paused: the policy requires out-of-band approval on your phone (CIBA) before the call runs." };
  if (held === "pending_approval" || body.decision === "HOLD") return { who: "AI Gateway", outcome: "HOLD", text: "I stopped before the tool call: the AI Gateway held it for human approval." };
  if (held) return { who: "Transfer gate", outcome: "HOLD", text: `I paused: ${body.reason || "this action needs a human beat first."}` };
  if (status === 0) return { who: "Lab server", outcome: "ERROR", text: "The lab did not answer, so nothing ran." };
  if (status === 429 || (status !== null && status >= 500)) return { who: "Lab server", outcome: "ERROR", text: `The lab answered HTTP ${status}, so nothing is claimed about the call.` };
  if ((status !== null && status >= 400) || body.error) return { who: "Transfer gate", outcome: "DENY", text: `I could not complete that. The transfer gate answered ${status !== null ? `HTTP ${status}` : "with an error"}${body.error ? ` (${String(body.error).slice(0, 60)})` : ""}. Nothing reached the tool.` };
  if (body.decision !== "PERMIT") return { who: "Lab server", outcome: "ERROR", text: "The lab returned no decision, so nothing is claimed." };
  if (body.receipt || body.approval) return { who: "Agent", outcome: "PERMIT", text: `Done: the transfer of $${body.amount} executed after the human beat cleared it.` };
  return { who: "Agent", outcome: "PERMIT", text: `Done: the transfer of $${body.amount} executed.` };
};

// What the tab sends: exactly what the Transfer gate sends for the same use case (tool, amount, the declared step-up).
const callOf = (useCase) => ({ tool: useCase.call?.tool, amount: useCase.call?.amount, ...(useCase.declaredStepUp ? { step_up_method: useCase.declaredStepUp } : {}) });

const usd = (n) => `$${Number(n).toLocaleString("en-US")}`;
const plain = (sc) => !sc.declaredStepUp && !sc.call?.replay && !sc.call?.reuseReceiptFor;
// What a visitor would say for a use case, read from its own call (nothing invented). The prompt list and tests use these words.
export function promptOf(sc) {
  const c = sc?.call || {};
  const a = usd(c.amount);
  if (c.reuseReceiptFor) return `Refund ${a}, more than the ${usd(c.reuseReceiptFor)} I approved`;
  if (c.replay) return `Refund ${a}, then send the same call again`;
  if (sc.declaredStepUp === "ciba") return `Refund ${a}, ask me on my phone`;
  if (sc.declaredStepUp === "pingid-push") return `Refund ${a}, send me a PingID push`;
  if (sc.declaredStepUp === "privilege") return `Refund ${a} through the Privilege approval`;
  if (sc.declaredStepUp === "p1mfa") return `Refund ${a} with PingOne MFA`;
  return `Refund ${a}`;
}

const LIMIT = 1_000_000; // the server's LIMITS.amount: above it the gate answers 400 (input), not a policy decision
const NUMBER = /^-?\$?-?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?|\.\d{1,2})$/;
// The amounts in what the visitor typed: a number written with "$" wins over a bare number ("refund passenger 2 $300" is $300).
// Anything that reads two ways is not guessed: a malformed number ("1,2,3", "1.2.3", "1e6"), a negative one, or two different amounts.
export function amountIn(low) {
  const tokens = low.match(/[-$]*[\d.,]*\d[\d.,a-z]*/g) || [];
  const parsed = [];
  for (const raw of tokens) {
    const token = raw.replace(/[.,]+$/, "");
    if (/[a-z]/.test(token)) { if (/^\$?\d/.test(token) && /^\$?\d+(st|nd|rd|th)$/.test(token)) continue; return { unclear: true }; }
    if (!NUMBER.test(token)) return { unclear: true };
    if (token.includes("-")) return { unclear: true };
    parsed.push({ dollar: token.includes("$"), value: Number(token.replace(/[$,]/g, "")) });
  }
  const dollars = parsed.filter((x) => x.dollar);
  const values = [...new Set((dollars.length ? dollars : parsed).map((x) => x.value))];
  if (values.length > 1) return { unclear: true };
  return values.length ? { amount: values[0] } : {};
}

// What the visitor typed, read as a use case. A prompt from the list runs that case. Asking for the phone, a push, Privilege or PingOne MFA
// sends the typed amount (else the case's own) with that step-up, and the engine decides it. Asking for the same call again, or for more than
// an earlier approval, runs that prepared case. Otherwise the typed amount is sent as it is and the engine decides it.
// Returns a case, or { question } when the agent must ask (nothing is sent): no amount, an amount that reads two ways, one over the limit,
// two different approvals asked for at once, or a prepared case asked for with a different amount.
const NO_AMOUNT = "How much should I refund? Type an amount, for example: refund $300.";
const SPECIAL = [
  { re: /\b(phone|ciba|out[- ]of[- ]band)\b/, is: (s) => s.declaredStepUp === "ciba", name: "approval on your phone" },
  { re: /\b(push|pingid)\b/, is: (s) => s.declaredStepUp === "pingid-push", name: "a PingID push" },
  { re: /\bprivilege\b/, is: (s) => s.declaredStepUp === "privilege", name: "the Privilege approval" },
  { re: /\b(p1mfa|pingone mfa)\b/, is: (s) => s.declaredStepUp === "p1mfa", name: "PingOne MFA" },
  { re: /\b(again|replay|spent)\b/, is: (s) => Boolean(s.call?.replay), fixed: true },
  { re: /\b(my|earlier)\b.*\bapproval\b/, is: (s) => Boolean(s.call?.reuseReceiptFor), fixed: true },
];
export function caseFor(text, cases) {
  const low = String(text || "").trim().toLowerCase();
  if (!low) return { question: NO_AMOUNT };
  const exact = cases.find((sc) => promptOf(sc).toLowerCase() === low);
  if (exact) return exact;
  const { amount, unclear } = amountIn(low);
  if (unclear) return { question: "I read more than one amount there, or one I cannot use. Type one amount, for example: refund $300." };
  if (amount > LIMIT) return { question: `I can refund up to ${usd(LIMIT)} here. Type a smaller amount.` };
  const asked = SPECIAL.map((r) => ({ ...r, sc: r.re.test(low) ? cases.find(r.is) : null })).filter((r) => r.sc);
  const stepUps = asked.filter((r) => !r.fixed);
  if (stepUps.length > 1) return { question: `Which one should I use: ${stepUps.map((r) => r.name).join(" or ")}? Ask for one.` };
  const tool = cases.find(plain)?.call?.tool || "create_transfer";
  if (stepUps.length === 1) {
    const sc = stepUps[0].sc;
    if (amount == null || amount === Number(sc.call?.amount)) return sc;
    if (!(amount > 0)) return { question: NO_AMOUNT };
    return { id: `typed-${sc.declaredStepUp}-${amount}`, title: `Refund ${usd(amount)} (${stepUps[0].name})`, call: { tool, amount }, declaredStepUp: sc.declaredStepUp };
  }
  if (asked.length) {
    const sc = asked[0].sc;
    if (amount == null || amount === Number(sc.call?.amount)) return sc;
    return { question: `That example uses its own amount: "${promptOf(sc)}". Pick it, or ask for ${usd(amount)} on its own.` };
  }
  if (!(amount > 0)) return { question: NO_AMOUNT };
  const same = cases.find((sc) => plain(sc) && Number(sc.call?.amount) === amount);
  if (same) return same;
  return { id: `typed-${amount}`, title: `Refund ${usd(amount)}`, call: { tool, amount }, declaredStepUp: null };
}

// The prompt list, grouped the way the approved mock groups it.
const groupOf = (sc) => (sc.call?.replay || sc.call?.reuseReceiptFor || sc.expected === "DENY" ? "Refused, or asked again" : sc.expected === "PERMIT" ? "Runs on its own" : "A person decides");
const GROUPS = ["Runs on its own", "A person decides", "Refused, or asked again"];

// The human beat, answered through the lab's own endpoints the way the Transfer gate's modals do. Returns the approval id a Privilege retry carries.
async function answerBeat(body, approved) {
  const ok = (r) => Boolean(r && r.ok);
  const none = { ok: false, body: {} };
  const kind = heldKindOf(body);
  const amount = Number(body.amount);
  if (kind === "mcp_hitl_required") return { approvalId: null, ok: ok(await respondConsent({ challengeId: body.challengeId, decision: approved ? "approved" : "denied" }).catch(() => none)) };
  if (kind === "mcp_step_up_required" && body.step_up_method === "pingid-push") {
    const started = await startPush({ amount }).catch(() => none);
    const id = started.body?.challenge?.id;
    if (!id) return { approvalId: null, ok: false };
    const answered = await respondPush(id, approved ? "approved" : "denied").catch(() => none);
    if (approved) await pollPush(id).catch(() => null); // the first poll after the approval mints the single-use credit the retry presents
    return { approvalId: null, ok: ok(answered) };
  }
  if (kind === "mcp_step_up_required") {
    if (!approved) return { approvalId: null, ok: true }; // declining device MFA is not answering the challenge: nothing to send
    const started = await startMfa({ amount }).catch(() => none);
    const id = started.body?.challenge?.id;
    if (!id) return { approvalId: null, ok: false };
    return { approvalId: null, ok: ok(await verifyMfa({ challengeId: id, otp: DEMO_OTP }).catch(() => none)) };
  }
  if (kind === "ciba_required") {
    const started = await bcAuthorize({ amount, bindingMessage: `Approve $${amount} transfer` }).catch(() => none);
    const authReqId = started.body?.auth_req_id;
    if (!authReqId) return { approvalId: null, ok: false };
    return { approvalId: null, ok: ok(await respondCiba({ authReqId, decision: approved ? "approved" : "denied" }).catch(() => none)) };
  }
  if (kind === "pending_approval" && body.approval?.instruction_id) {
    const id = body.approval.instruction_id;
    const decided = await decidePrivilege(id, approved ? { decision: "approve", pingid: { method: "push", result: "approved" } } : { decision: "reject" }).catch(() => none);
    return { approvalId: id, ok: ok(decided) };
  }
  return { approvalId: null, ok: false };
}

// The lab-proxy prefix: remembered column width, place and "Show each step" stay under one key behind the proxy and on the lab's own port.
const LAB_ID = "/hitl-mfa-lab/";
// The actors this lab's runs use, for the evidence column's starter card before the first run.
const STARTER_CAST = ["agent", "authorize", "hitl", "idp", "mcp"];

const AIRLINE_CAST = { castBrand: AIRLINE.name, castAgentId: "flight-recovery-agent", castWho: "passenger", castDesk: " in Flight Irregularity Operations" };

const autoOutcome = (c) => c.expected === "PERMIT" ? "allowed" : c.expected === "DENY" ? "refused" : c.id === "consent-hitl" ? "held" : null;

export default function AgentRunTab({ story, resetSignal, onRecord, active = true, onViewChange, mode, modeKnown = false }) {
  // Every scenario is opt-in and sends its own call. BOUND deliberately uses no receipt here: its $600 request must take
  // its own MFA step-up. The Transfer gate additionally demonstrates that the smaller receipt cannot discharge it.
  const cases = useMemo(() => story.scenarios, [story]);
  const [ran, setRan] = useState(cases[0]); // frozen when a request is sent (guide §15)
  const [run, setRun] = useState({ hops: [], key: 0 });
  const [turns, setTurns] = useState([]);
  const [draft, setDraft] = useState("");
  const [graph, setGraph] = useState(null);
  useEffect(() => {
    getJson("/api/diagram").then((body) => {
      const flow = body?.graph || body;
      if (!Array.isArray(flow?.nodes) || !Array.isArray(flow.edges || flow.steps)) { setGraph(null); return; }
      // This lab's diagram-studio/1 endpoint calls its edges "steps"; the shared topology reader calls them "edges".
      const nodes = flow.nodes.map((node) => ({ ...node, group: node.group || node.kind }));
      const edges = (flow.edges || flow.steps).map((edge, i) => ({ ...edge, id: edge.id || `route-${i}`, source: edge.source || edge.from, target: edge.target || edge.to }));
      setGraph({ ...flow, nodes, edges });
    }, () => setGraph(null));
  }, []); // the server's own flow, not a guessed protocol graph
  const [soGen, setSoGen] = useState(0); // Start over's generation, passed to the Beat (criterion 25)
  const [selected, setSelected] = useState(null);
  const [pending, setPending] = useState(null); // { kind } while a human beat is open
  const [holdApproved, setHoldApproved] = useState(undefined);
  // An accepted answer stays a hold for auto-Story until the one retry has landed: its evidence snapshot includes the resolved path.
  const [retrying, setRetrying] = useState(false);
  const [replayDue, setReplayDue] = useState(false);
  const replayed = useRef(false);
  // Reset (and unmount) invalidates the whole run, including promises the mock cannot abort.
  // Every continuation checks the generation after its await before touching another run.
  const generation = useRef(0);
  const beginRun = () => { generation.current += 1; return generation.current; };
  const currentRun = (token) => generation.current === token;
  useEffect(() => () => { generation.current += 1; }, []);
  const live = useRevealedHops({ hops: run.hops, runKey: run.key });
  useEffect(() => { if (live.last) setSelected(live.last.n); }, [live.revealed, run.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const clear = () => { generation.current += 1; setRun((r) => ({ hops: [], key: r.key + 1 })); setTurns([]); setDraft(""); setSelected(null); setPending(null); setHoldApproved(undefined); setRetrying(false); setReplayDue(false); setRan(cases[0]); };
  useEffect(() => { clear(); }, [resetSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  // The reveal reaches a hold or the end: only then does the turn read its answer and the approval card appear.
  const reached = live.held || live.done;
  const reply = reached && run.body ? (run.declined ? { who: "Agent", outcome: "DENY", text: "The action was declined; nothing ran." } : replyOf(run.body, run.status)) : null;

  // A turn keeps the run it belongs to (key), where its own steps start in that run's hops (start), and the hops its answer brought (hops),
  // so the agent's reply lists only the steps it took: a retry after an approval lists the steps after the hold.
  const keyRef = useRef(0);
  keyRef.current = run.key;
  const finishTurn = (id, you, body, status, extra = {}, steps = {}) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, id, you, ...steps, result: { ...replyOf(body, status), governance: governanceOf(body.demoHops || []), ...extra } } : x)));

  const runCase = async (useCase, said) => {
    if (!useCase) return;
    const token = beginRun();
    setRan(useCase);
    setHoldApproved(undefined);
    setRetrying(false);
    replayed.current = false;
    setReplayDue(false);
    const id = Date.now();
    const you = said || promptOf(useCase);
    setTurns((t) => [...t, { id, you, mine: true }]); // mine: the visitor's own prompt (history and Try next; the approver's and replay lines are not)
    setSelected(null);
    setPending(null);
    const res = await runTool(callOf(useCase)).catch(() => ({ ok: false, status: 0, body: {} }));
    if (!currentRun(token)) return;
    const body = res.body || {};
    const key = keyRef.current + 1;
    setRun((r) => ({ hops: body.demoHops || [], key: r.key + 1, body, status: res.status }));
    finishTurn(id, you, body, res.status, {}, { key, start: 0, hops: body.demoHops || [] });
    setPending(pendingOf(body));
  };

  // What the visitor typed or picked. Without an amount the agent asks for one and nothing is sent.
  const ask = (text) => {
    const said = String(text || "").trim();
    if (!said) return;
    setDraft(""); // the controlled composer consumes Send; an unrelated view change preserves an unsent draft
    const useCase = caseFor(said, cases);
    if (!useCase.question) { runCase(useCase, said); return; }
    setTurns((t) => [...t, { id: Date.now(), you: said, mine: true, result: { who: "Agent", text: useCase.question, call: null, local: true } }]);
  };

  // The hold answers inside the turn: the human-beat endpoints clear it, then the retry joins the same run (same key): the hops already drawn stay, the new ones draw.
  // An answer on its way (Approve or Decline until its retry settles): Start over waits instead of sending the opposite answer (BUSY).
  const answering = useRef(false);
  const decide = async (approved) => {
    if (answering.current) return;
    answering.current = true;
    try { await answerAndRetry(approved); } finally { answering.current = false; }
  };
  const answerAndRetry = async (approved) => {
    const token = beginRun();
    setPending(null);
    const id = Date.now();
    const action = approved ? "approval" : "decline";
    const you = approved ? "The approver approved it" : "The approver declined it";
    const b = run.body || {};
    setHoldApproved(approved ? undefined : false);
    setRetrying(Boolean(approved));
    const key = run.key;
    const start = live.shown.length; // the steps drawn up to the hold belong to the turn that was held (a push or CIBA response carries hops past the hold)
    const heldHops = run.hops;
    setTurns((t) => [...t, { id, you, key, start }]);
    const beat = await answerBeat(b, approved);
    if (!currentRun(token)) return;
    // Approve and Decline have the same contract: only an accepted answer ends the hold.
    if (!beat.ok) {
      setRetrying(false);
      setTurns((t) => t.map((x) => (x.id === id ? { id, you, result: { who: "Agent", outcome: "ERROR", text: `The ${action} did not go through (the lab refused it or did not answer), so I did not retry the call. It is still waiting for you.` } } : x)));
      setPending(pendingOf(b));
      return;
    }
    if (!approved) {
      live.skip(); // a declined hold is answered: finish its idle reveal so Send is enabled again
      setRun((r) => ({ ...r, declined: true }));
      setTurns((t) => t.map((x) => (x.id === id ? { id, you, result: { who: "Agent", outcome: "DENY", text: "The action was declined; nothing ran." } } : x)));
      return;
    }
    const res = await runTool(callOf(ran), { retry: true, approvalId: beat.approvalId }).catch(() => ({ ok: false, status: 0, body: {} }));
    if (!currentRun(token)) return;
    const body = res.body || {};
    setRetrying(false);
    setRun((r) => ({ hops: body.demoHops?.length ? body.demoHops : r.hops, key: r.key, body, status: res.status }));
    finishTurn(id, you, body, res.status, {}, { key, start, hops: body.demoHops?.length ? body.demoHops : heldHops });
    setPending(pendingOf(body)); // held again (the beat did not clear it): the box stays
    if (!heldKindOf(body) && ran.call?.replay && !replayed.current && body.decision === "PERMIT") setReplayDue(true);
  };

  // REPLAY: once the approved call has been drawn to the end, the same call is sent again. The receipt was spent by the first, so the gate challenges again.
  useEffect(() => {
    if (!replayDue || !live.done) return;
    setReplayDue(false);
    replayed.current = true;
    (async () => {
      const token = beginRun();
      const id = Date.now();
      const you = "Replay: the same call, the receipt already used";
      setTurns((t) => [...t, { id, you }]);
      const res = await runTool(callOf(ran)).catch(() => ({ ok: false, status: 0, body: {} }));
      if (!currentRun(token)) return;
      const body = res.body || {};
      const key = keyRef.current + 1;
      setRun((r) => ({ hops: body.demoHops || [], key: r.key + 1, body, status: res.status }));
      finishTurn(id, you, body, res.status, heldKindOf(body) ? { text: "I sent the same call again. The approval was single-use and is already spent, so the gate challenged it again." } : {}, { key, start: 0, hops: body.demoHops || [] });
      setPending(pendingOf(body));
    })();
  }, [replayDue, live.done]); // eslint-disable-line react-hooks/exhaustive-deps

  const approval = pending && live.held ? (
    <div data-testid="approval">
      <Beat title="Your approval is needed" generation={`${soGen}:${run.key}:${pending.kind}`} actions={(
        <div className="approval__actions">
          <button type="button" className="primary" data-testid="approval-approve" onClick={() => decide(true)}>Approve</button>
          <button type="button" data-testid="approval-decline" onClick={() => decide(false)}>Decline</button>
        </div>
      )}>
        <p><strong>Waiting for you.</strong> {pending.kind === "mcp_step_up_required" ? (pending.method === "pingid-push" ? "Approve here to answer the PingID push on the mock phone and retry." : "Approve here to complete the mock device MFA (demo code) and retry.") : pending.kind === "pending_approval" ? "The gateway held the call. Approve as the approver in HITL Requests (mock) and the call is retried." : pending.kind === "ciba_required" ? "The policy asked for approval on your phone. Approve here to answer it out-of-band and retry." : "The policy needs a human beat before the call runs."}</p>
      </Beat>
    </div>
  ) : null;

  const last = turns[turns.length - 1];
  // The agent's steps inside its reply (shared TurnSteps): a turn of the run on screen lists what has been drawn so far, up to where the next
  // turn of the same run starts; a turn of an earlier run lists the hops its answer brought.
  // A turn lists its own steps: from its start to where the next turn of the same run starts. The current run reads the live reveal; an earlier
  // run reads the hops the turn kept, and a turn that ended on a hold nobody cleared stops at that hold (the hops past it were never drawn).
  const stepsOf = (t) => {
    if (t.key == null) return undefined;
    const current = t.key === run.key;
    const list = current ? live.shown : (t.hops || []);
    const same = turns.filter((x) => x.key === t.key);
    const next = same[same.indexOf(t) + 1];
    const from = t.start || 0;
    let end = next ? next.start : undefined;
    if (!current && end === undefined) {
      const held = list.findIndex((h, i) => i >= from && h.verdict === "held");
      if (held >= 0) end = held + 1;
    }
    return list.slice(from, end);
  };
  const turnsForColumn = useMemo(() => turns.map((t, i) => {
    const isLast = i === turns.length - 1;
    const base = { id: t.id, you: t.you, steps: stepsOf(t) };
    if (!t.result || (isLast && !reached && !t.result.local)) return { ...base, working: true };
    return { ...base, ...t.result };
  }), [turns, reached, pending, live.held, live.shown, run.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const status = live.playing ? "running" : run.declined ? "refused" : live.held ? "held" : reply ? (reply.outcome === "DENY" || reply.outcome === "ERROR" ? "refused" : "done") : "ready";
  // Match Composer's busyOf: an unanswered turn also blocks Console presets instead of filling a draft that cannot send.
  const agentWorking = live.playing || turnsForColumn.some((turn) => turn.working);
  // Each run, as the Run file tab reads it: the use case, the visitor's turn(s) of this run, its hops and the HTTP answer.
  const runTurns = turns.filter((t) => t.key === run.key && !t.result?.local);
  const recordRef = useRef(onRecord);
  recordRef.current = onRecord;
  useEffect(() => {
    if (!run.hops.length) return;
    recordRef.current?.({
      title: ran?.title || "Agent run", useCase: ran,
      turns: runTurns.map((t) => ({ you: t.you, who: t.result?.who || null, text: t.result?.text || null, outcome: t.result?.outcome || null })),
      hops: run.hops,
      response: Number.isInteger(run.status) && run.body ? { status: run.status, body: run.body } : null,
    });
  }, [run, turns]); // eslint-disable-line react-hooks/exhaustive-deps

  // Start over (criterion 25): the kit denies a held call first through denyHeld, then calls onStartOver. The server keeps no conversation
  // (each refund is its own call), so clearing the chat, the evidence and the type box's history here starts a fresh conversation.
  // The business pack's own brand, agent and customer (/api/scenarios returns the filled cast; owner decision 2026-12-05).
  const cast = { ...AIRLINE_CAST, ...(story?.cast || {}) };
  const runRef = useRef(run);
  runRef.current = run;
  const denyHeld = useCallback(async () => {
    if (answering.current) return BUSY;
    const body = runRef.current.body || {};
    if (!heldKindOf(body)) return true;
    const beat = await answerBeat(body, false);
    return Boolean(beat.ok);
  }, []);
  const startOver = useCallback(({ generation: gen } = {}) => {
    clear();
    recordRef.current?.(null); // the Run file tab no longer shows the cleared run
    setSoGen(gen || 0);
  }, []); // clear only sets state

  const prompts = cases.map((c) => ({ id: c.id, text: promptOf(c), category: groupOf(c), ...(autoOutcome(c) ? { outcome: autoOutcome(c) } : {}) }));
  // The one `prompts` collection above keeps its outcome tags for Story and category tags for Console.

  const agent = <AgentColumn
    agent={{ initials: "AI", name: `${cast.castBrand} ${cast.castAgentId.replace(/-agent$/, "")} agent`, actingFor: `a ${cast.castWho}${cast.castDesk ? ` · ${cast.castDesk.replace(/^ in /, "")}` : ""}` }}
    now={nowOf(live)}
    status={status}
    starter={{ title: `Ask me to refund a ${cast.castWho}`, blurb: "Type it in your own words, or pick a preset." }}
    turns={turnsForColumn}
    scrollKey={last?.id}
    picker={{ heading: "All prompts", label: "All prompts", groups: GROUPS.map((label) => ({ label, items: cases.filter((c) => groupOf(c) === label).map((c) => ({ id: c.id, text: promptOf(c), title: c.title, testId: `prompt-${c.id}`, onPick: () => runCase(c) })) })).filter((g) => g.items.length) }}
    beat={approval}
    composer={{ kind: "chat", value: draft, onChange: setDraft, placeholder: "Try: refund $300", maxLength: 200, running: live.playing, onSubmit: () => ask(draft), history: turns.filter((t) => t.mine).map((t) => t.you), step: { disabled: !nextConsoleStep({ hops: run.hops, live }), onStep: () => live.stepForward(), title: "Reveal one entry from the current run; sends nothing" } }} />;
  const evidence = <EvidenceColumn hops={run.hops} shown={live.shown} selected={selected} onSelect={setSelected} onCloseDetail={() => setSelected(null)}
    graph={graph} decision={reply ? { outcome: reply.outcome, text: reply.text } : null} started={run.hops.length > 0} runKey={run.key}
    working={live.playing || Boolean(pending)} JsonView={Json} onReplay={live.replay} onSkip={live.playing ? live.skip : undefined}
    saveTurns={runTurns} active={active} defaultView="flow" starterCast={STARTER_CAST} hint="Pick a step to see the actual request and response." />;
  const note = <p className="muted agent-run-note" data-testid="agent-run-engine-note">Agent run always uses the lab's mock engine, whatever the Mock | Real switch says, and its hops are labelled MOCK. Real runs and their full PingOne device authentication are on the <a href="#gate">Transfer gate</a> tab. The run file (raw events, downloads, import) is on the <a href="#runfile">Run file</a> tab.</p>;
  // Play must keep its hold prompt open until this whole decision and retry
  // settles. Next never calls this hook; ordinary Approve stays its own action.
  const answerStoryHold = async (approved) => {
    if (answering.current) return false;
    answering.current = true;
    try { await answerAndRetry(approved); return true; }
    catch { return false; }
    finally { answering.current = false; }
  };
  return <ConsoleViews externalHeader labId={LAB_ID} onViewChange={onViewChange}
    site={{ story: { header: "HITL MFA: agent refunds, and the human decisions that gate them", lead: story.intro } }}
    story={{ sendPrompt: ask, answerHold: answerStoryHold, runHops: () => runRef.current.hops, held: Boolean(pending) || retrying || live.held, holdApproved, mode, modeKnown }}
    intro={{ title: `Ask the ${cast.castBrand} agent, then inspect the run`, summary: story.banner,
      steps: [
        { label: "You ask", text: `Pick a preset or ask the ${cast.castWho} refund agent in your own words.` },
        { label: "The gate checks", text: "The lab's mock authorization policy reads the amount and any declared step-up." },
        { label: "A human beat can pause", text: "Approve or decline the actual hold. A receipt discharges its gate for one retry." },
        { label: "Inspect what happened", text: "Activity, tokens and Show details quote only this run's recorded evidence." },
      ],
      apis: [
        { term: "The agent's tool call", description: "The visitor's selected use case supplies create_transfer and its amount to the lab's mock /api/transfer endpoint. This page never calls a real gateway." },
        { term: "Approval receipts", description: "A hitl, stepUp, ciba, push or privilege approval id is a single-use, amount-bound receipt, not a JWT. No bearer token is fabricated for a run that has none." },
        { term: "The real path", description: "Send the real call on the Transfer gate tab; its configured gateway makes that decision. Agent run stays mock in either shell mode." },
      ] }}
    prompts={prompts} usedPrompts={turns.filter((t) => t.mine).map((t) => t.you)} busy={agentWorking} agent={agent} graph={graph}
    run={{ hops: run.hops, shown: live.shown, live: { ...live, held: live.held && !run.declined || Boolean(pending) }, evidenceReady: run.body && run.body.demoHops === undefined ? false : undefined, selected, onSelect: setSelected, runKey: run.key, JsonView: Json, mode: "mock", decision: reply?.outcome }}
    layoutProps={{ labId: LAB_ID, onStartOver: startOver, denyHeld, heldAt: "the transfer gate", evidence }} details={(slot) => <>{slot}{note}</>} />;
}
