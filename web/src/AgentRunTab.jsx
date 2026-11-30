// Agent run tab (the runner pattern, Agent run adoption guide §8): use-case picker + one Run button on the left,
// the shared evidence column on the right. A hold pauses the reveal inside the turn and the lab's own human-beat
// components answer it — nothing is rebuilt. The reply is derived from the run's hops (guide rule: nothing invented).
import { useEffect, useMemo, useState } from "react";
import AgentColumn from "./agent-run/AgentColumn.jsx";
import EvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import AgentRunLayout from "./agent-run/AgentRunLayout.jsx";
import useRevealedHops from "./agent-run/useRevealedHops.js";
import { nowOf } from "./agent-run/nowLine.js";
import { governanceOf } from "./agent-run/governance.js";
import { Json } from "./components/JsonPane.jsx";
import { runTool, respondConsent, verifyMfa, respondPush, decidePrivilege } from "./api";

// The reply comes from the evidence: the run's decision and hops. Nothing the engine did not produce.
export const replyOf = (body) => {
  const decision = body.decision || (body.error === "pending_approval" ? "HOLD" : null);
  if (decision === "DENY") return { who: "Gateway", outcome: "DENY", text: `I could not complete that. ${body.reason || "The policy refused the call."} Nothing reached the tool.` };
  if (decision === "HOLD" || body.error === "pending_approval") return { who: "Policy", outcome: "HOLD", text: "I stopped before the tool call: the gateway held it for human approval." };
  if (body.error === "mcp_hitl_required" || body.error === "mcp_step_up_required") return { who: "Policy", outcome: "HOLD", text: `I paused: ${body.reason || "this action needs a human beat first."}` };
  if (body.receipt || body.approval) return { who: "Agent", outcome: "PERMIT", text: `Done: the transfer of $${body.amount} executed after the human beat cleared it.` };
  return { who: "Agent", outcome: "PERMIT", text: `Done: the transfer of $${body.amount} executed.` };
};

export default function AgentRunTab({ story, mode = "mock", resetSignal }) {
  const cases = story.scenarios;
  const [chosen, setChosen] = useState(cases[0]);
  const [ran, setRan] = useState(cases[0]); // frozen when Run is pressed (guide §15)
  const [run, setRun] = useState({ hops: [], key: 0 });
  const [turns, setTurns] = useState([]);
  const [selected, setSelected] = useState(null);
  const [pending, setPending] = useState(null); // { kind } while a human beat is open
  const live = useRevealedHops({ hops: run.hops, runKey: run.key });
  useEffect(() => { if (live.last) setSelected(live.last.n); }, [live.revealed, run.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setRun({ hops: [], key: 0 }); setTurns([]); setPending(null); setChosen(cases[0]); setRan(cases[0]); }, [resetSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const reply = live.done ? replyOf(run.body || {}) : null;

  const runCase = async (useCase) => {
    if (!useCase) return;
    setRan(useCase);
    const id = Date.now();
    const call = { ...(useCase.call || {}) };
    const stepUp = useCase.declaredStepUp ? { step_up_method: useCase.declaredStepUp } : {};
    setTurns((t) => [...t, { id, you: `Run: ${useCase.title}`, working: true }]);
    setSelected(null);
    setPending(null);
    const res = await runTool({ ...call, ...stepUp, stepUp: useCase.declaredStepUp || undefined });
    const body = res.body || {};
    setRun((r) => ({ hops: body.demoHops || [], key: r.key + 1, body }));
    setTurns((t) => t.map((x) => (x.id === id ? { id, you: `Run: ${useCase.title}`, ...replyOf(body), governance: governanceOf(body.demoHops || []) } : x)));
    const held = body.error === "pending_approval" || body.error === "mcp_hitl_required" || body.error === "mcp_step_up_required";
    setPending(held ? { kind: body.error } : null);
  };

  // The hold answers inside the turn: the human-beat endpoints mint the receipt, then the retry joins the same run (same key).
  const decide = async (approved) => {
    setPending(null);
    const id = Date.now();
    setTurns((t) => [...t, { id, you: approved ? "The approver approved it" : "The approver declined it", working: true }]);
    const b = run.body || {};
    const kind = b.error;
    if (approved && kind === "mcp_hitl_required" && b.challengeId) {
      await respondConsent({ challengeId: b.challengeId, decision: "approved" }).catch(() => ({ ok: false }));
    }
    if (approved && kind === "mcp_step_up_required") {
      await verifyMfa({ challengeId: b.challengeId, code: "123123" }).catch(() => ({ ok: false }));
    }
    if (approved && kind === "pending_approval" && b.approval?.instruction_id) {
      await decidePrivilege(b.approval.instruction_id, { decision: "approve", pingid: { method: "push", result: "approved" } }).catch(() => ({ ok: false }));
    }
    const res = await runTool({ ...(ran.call || {}), ...(ran.declaredStepUp ? { step_up_method: ran.declaredStepUp } : {}), stepUp: ran.declaredStepUp || undefined }, { retry: true, approvalId: b.approval?.instruction_id || null });
    const body = res.body || {};
    setRun((r) => ({ hops: body.demoHops || r.hops, key: r.key + 1, body }));
    setTurns((t) => t.map((x) => (x.id === id ? { id, you: approved ? "The approver approved it" : "The approver declined it", ...(approved ? { ...replyOf(body), governance: governanceOf(body.demoHops || []) } : { who: "Agent", outcome: "DENY", text: "The action was declined; nothing ran." }) } : x)));
  };

  const approval = pending ? (
    <div className="approval" data-testid="approval">
      <p><strong>Waiting for you.</strong> {pending.kind === "mcp_step_up_required" ? "Complete device MFA in the Transfer gate tab, or approve here to retry." : pending.kind === "pending_approval" ? "The gateway held the call. Answer the PingID push (real) or approve in HITL Requests (mock)." : "The policy needs a human beat before the call runs."}</p>
      <div className="approval__actions">
        <button type="button" className="primary" data-testid="approval-approve" onClick={() => decide(true)}>Approve</button>
        <button type="button" data-testid="approval-decline" onClick={() => decide(false)}>Decline</button>
      </div>
    </div>
  ) : null;

  const last = turns[turns.length - 1];
  const turnsForColumn = useMemo(() => turns.map((t) => (t.id === last?.id && approval ? { ...t, extra: approval } : t)), [turns, pending]); // eslint-disable-line react-hooks/exhaustive-deps
  const status = live.playing ? "running" : live.held ? "held" : reply ? (reply.outcome === "DENY" ? "refused" : "done") : "ready";

  return (
    <AgentRunLayout
      agent={<AgentColumn
        agent={{ initials: "AI", name: "Transfer agent", actingFor: "the account owner · retail" }}
        now={nowOf(live)}
        status={status}
        starter={{ title: "Transfer agent", blurb: "Pick a use case and press Run. The evidence column draws every hop the gate took." }}
        turns={turnsForColumn}
        scrollKey={last?.id}
        chips={{ label: "Use cases", items: cases.map((c) => ({ id: c.id, text: c.title, pressed: c.id === chosen.id, onPick: () => setChosen(c) })) }}
        composer={{ kind: "run", label: "Run use case", running: live.playing, disabled: live.held, onSubmit: () => runCase(chosen) }} />}
      evidence={<EvidenceColumn
        hops={run.hops} shown={live.shown} started={live.revealed > 0} selected={selected} onSelect={setSelected} onCloseDetail={() => setSelected(null)}
        working={live.playing} JsonView={Json} onReplay={live.replay} saveTurns={turns.slice(-1)}
        count={`${ran.title} · ${run.hops.length} hops · ${mode === "real" ? "REAL gateway" : "MOCK engine"}`}
        decision={reply && { outcome: reply.outcome, text: reply.text }}>
        <p className="muted">Human beats (consent, MFA, CIBA, Privilege) run in the <a href="#gate">Transfer gate</a> tab, which keeps its full modals; this tab replays the same run as hop evidence.</p>
      </EvidenceColumn>} />
  );
}
