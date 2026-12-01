// Agent run tab (the runner pattern, Agent run adoption guide §8): use-case picker + one Run button on the left,
// the shared evidence column on the right. A hold pauses the reveal inside the turn and the lab's own human-beat
// endpoints answer it — nothing is rebuilt. The reply is derived from the call's HTTP status and the run's hops (guide rule: nothing invented).
// This tab always runs the lab's MOCK engine (POST /api/transfer), whatever the Mock | Real switch says (owner 2026-11-30): its hops are mock:true and
// say so. The one real AI Gateway call lives on the Transfer gate tab.
import { useEffect, useMemo, useRef, useState } from "react";
import AgentColumn from "./agent-run/AgentColumn.jsx";
import RunEvidence from "./RunEvidence.jsx";
import AgentRunLayout from "./agent-run/AgentRunLayout.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import Beat from "./agent-run/Beat.jsx";
import { nowOf } from "./agent-run/nowLine.js";
import { governanceOf } from "./agent-run/governance.js";
import { Json } from "./components/JsonPane.jsx";
import { runTool, respondConsent, startMfa, verifyMfa, startPush, respondPush, pollPush, bcAuthorize, respondCiba, decidePrivilege } from "./api";

const DEMO_OTP = "123123"; // the labelled demo OTP the MFA beat shows (docs/talk-track.md)
const HOLD_ERRORS = new Set(["pending_approval", "mcp_hitl_required", "mcp_step_up_required", "ciba_required"]);
const heldKindOf = (body) => (body && HOLD_ERRORS.has(body.error) ? body.error : null);
const pendingOf = (body) => (heldKindOf(body) ? { kind: heldKindOf(body), method: body.step_up_method || null } : null);

// The reply comes from the evidence: the call's HTTP status, the run's decision and its error. Nothing the engine did not produce.
// A 4xx answer is never PERMIT; a hold says it is a hold.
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

export default function AgentRunTab({ story, resetSignal }) {
  // Every scenario is opt-in and sends its own call. BOUND deliberately uses no receipt here: its $600 request must take
  // its own MFA step-up. The Transfer gate additionally demonstrates that the smaller receipt cannot discharge it.
  const cases = useMemo(() => story.scenarios, [story]);
  const [chosen, setChosen] = useState(cases[0]);
  const [ran, setRan] = useState(cases[0]); // frozen when Run is pressed (guide §15)
  const [run, setRun] = useState({ hops: [], key: 0 });
  const [imported, setImported] = useState(null);
  const [turns, setTurns] = useState([]);
  const liveRunRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const [pending, setPending] = useState(null); // { kind } while a human beat is open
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
  useEffect(() => { setRun({ hops: [], key: 0 }); setTurns([]); setImported(null); setPending(null); setReplayDue(false); setChosen(cases[0]); setRan(cases[0]); generation.current += 1; }, [resetSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  // The reveal reaches a hold or the end: only then does the turn read its answer and the approval card appear.
  const reached = live.held || live.done;
  const reply = reached && run.body ? (run.declined ? { who: "Agent", outcome: "DENY", text: "The action was declined; nothing ran." } : replyOf(run.body, run.status)) : null;

  const finishTurn = (id, you, body, status, extra = {}) => setTurns((t) => t.map((x) => (x.id === id ? { id, you, result: { ...replyOf(body, status), governance: governanceOf(body.demoHops || []), ...extra } } : x)));

  const runCase = async (useCase) => {
    if (!useCase) return;
    const token = beginRun();
    setImported(null);
    setRan(useCase);
    replayed.current = false;
    setReplayDue(false);
    const id = Date.now();
    const you = `Run: ${useCase.title}`;
    setTurns((t) => [...t, { id, you }]);
    setSelected(null);
    setPending(null);
    const res = await runTool(callOf(useCase)).catch(() => ({ ok: false, status: 0, body: {} }));
    if (!currentRun(token)) return;
    const body = res.body || {};
    setRun((r) => ({ hops: body.demoHops || [], key: r.key + 1, body, status: res.status }));
    finishTurn(id, you, body, res.status);
    setPending(pendingOf(body));
  };

  // The hold answers inside the turn: the human-beat endpoints clear it, then the retry joins the same run (same key): the hops already drawn stay, the new ones draw.
  const decide = async (approved) => {
    const token = beginRun();
    setPending(null);
    const id = Date.now();
    const action = approved ? "approval" : "decline";
    const you = approved ? "The approver approved it" : "The approver declined it";
    const b = run.body || {};
    setTurns((t) => [...t, { id, you }]);
    const beat = await answerBeat(b, approved);
    if (!currentRun(token)) return;
    // Approve and Decline have the same contract: only an accepted answer ends the hold.
    if (!beat.ok) {
      setTurns((t) => t.map((x) => (x.id === id ? { id, you, result: { who: "Agent", outcome: "ERROR", text: `The ${action} did not go through (the lab refused it or did not answer), so I did not retry the call. It is still waiting for you.` } } : x)));
      setPending(pendingOf(b));
      return;
    }
    if (!approved) {
      setRun((r) => ({ ...r, declined: true }));
      setTurns((t) => t.map((x) => (x.id === id ? { id, you, result: { who: "Agent", outcome: "DENY", text: "The action was declined; nothing ran." } } : x)));
      return;
    }
    const res = await runTool(callOf(ran), { retry: true, approvalId: beat.approvalId }).catch(() => ({ ok: false, status: 0, body: {} }));
    if (!currentRun(token)) return;
    const body = res.body || {};
    setRun((r) => ({ hops: body.demoHops?.length ? body.demoHops : r.hops, key: r.key, body, status: res.status }));
    finishTurn(id, you, body, res.status);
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
      setRun((r) => ({ hops: body.demoHops || [], key: r.key + 1, body, status: res.status }));
      finishTurn(id, you, body, res.status, heldKindOf(body) ? { text: "I sent the same call again. The approval was single-use and is already spent, so the gate challenged it again." } : {});
      setPending(pendingOf(body));
    })();
  }, [replayDue, live.done]); // eslint-disable-line react-hooks/exhaustive-deps

  const approval = pending && live.held ? (
    <div data-testid="approval">
      <Beat title="Your approval is needed" generation={`${run.key}:${pending.kind}`} actions={(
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
  const turnsForColumn = useMemo(() => turns.map((t, i) => {
    const isLast = i === turns.length - 1;
    const base = { id: t.id, you: t.you };
    if (!t.result || (isLast && !reached)) return { ...base, working: true };
    return { ...base, ...t.result };
  }), [turns, reached, pending, live.held]); // eslint-disable-line react-hooks/exhaustive-deps
  const status = live.playing ? "running" : run.declined ? "refused" : live.held ? "held" : reply ? (reply.outcome === "DENY" || reply.outcome === "ERROR" ? "refused" : "done") : "ready";
  liveRunRef.current = { run, turns, ran, live, selected, reply };
  const importedRan = imported ? { title: imported.title || "Imported agent run" } : ran;
  const onImport = (record) => {
    beginRun(); // an old live response cannot overwrite the imported local record
    liveRunRef.current = { run, turns, ran, selected, reply };
    setImported(record);
    setSelected(null);
    setPending(null);
    setReplayDue(false);
  };
  const onLeaveImport = () => {
    const saved = liveRunRef.current;
    beginRun(); // invalidate every pre-import continuation; a held run is cancelled, not silently answered later
    setImported(null);
    if (pendingOf(saved.run.body)) {
      // An import invalidated this hold. Keep no actionable approval tied to an old generation.
      setRun({ hops: [], key: 0 }); setTurns([]); setRan(cases[0]); setSelected(null); setPending(null); return;
    }
    setRun(saved.run);
    live.skip(); // the preserved completed run is re-shown, not executed or re-animated behind the import
    setTurns(saved.turns);
    setRan(saved.ran);
    setSelected(saved.selected);
    setPending(null); // completed or refused runs stay read-only results; a failed live call is not made retryable by import
  };

  return (
    <AgentRunLayout
      agent={<AgentColumn
        agent={{ initials: "AI", name: imported ? "AirGuard imported run reader" : "AirGuard Airline flight-recovery agent", actingFor: imported ? "a local, read-only record · no API calls" : "a passenger · AirGuard Operations - Flight Irregularity Operations" }}
        now={imported ? null : nowOf(live)}
        status={imported ? "ready" : status}
        starter={imported ? { title: "Reading a local agent-run record", blurb: "This imported file executes nothing and changes no policy. The evidence is labelled read-only. Back to live runner restores a completed run; an interrupted hold is cancelled rather than resumed with a stale approval." } : { title: "Refund assistance with a human gate", blurb: "Pick one of the nine passenger-refund use cases and press Run. The same create_transfer engine decides each call; the evidence column draws every hop the gate took." }}
        turns={imported ? [] : turnsForColumn}
        scrollKey={imported ? imported.hops.length : last?.id}
        chips={imported ? null : { label: "Use cases", items: cases.map((c) => ({ id: c.id, text: c.title, pressed: c.id === chosen.id, onPick: () => setChosen(c) })) }}
        beat={imported ? null : approval}
        composer={imported ? null : { kind: "run", label: "Run use case", running: live.playing, disabled: live.held && Boolean(pending), onSubmit: () => runCase(chosen) }} />}
      evidence={<RunEvidence
        run={imported ? { key: "import", hops: imported.hops, status: imported.response?.status, body: imported.response?.body, reply: imported.response ? replyOf(imported.response.body, imported.response.status) : null } : { ...run, reply }}
        live={live} ran={importedRan} turns={imported ? imported.turns : turns.slice(-1)} selected={selected} onSelect={setSelected} onCloseDetail={() => setSelected(null)}
        working={live.playing || Boolean(pending)} imported={imported} onImport={onImport} onLeave={onLeaveImport} />} />
  );
}
