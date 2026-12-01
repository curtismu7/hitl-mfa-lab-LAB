import { useEffect, useRef, useState } from "react";
import SequenceView from "./evidence/SequenceView";
import MovieReel from "./evidence/MovieReel";
import FlowView from "./agent-run/FlowView.jsx";
import TopologyView from "./agent-run/TopologyView.jsx";
import TokensView from "./agent-run/TokensView.jsx";
import FloatingDialog from "./floating-dialog/FloatingDialog.jsx";
import StepDetailPanel from "./evidence/StepDetailPanel.jsx";
import { Json } from "./components/JsonPane.jsx";
import { visible } from "./safeText.js";
import { actorOf, laneVar } from "./evidence/lanes.js";
import { downloadRun, parseRunFile, readFileText, requestShape, runJson, runMarkdown } from "./runEvidence.js";
import { saveRun } from "./agent-run/runFile.js";

const VIEWS = ["sequence", "reel", "topology", "tokens", "flow", "raw"];
const LABELS = { sequence: "Timeline", reel: "Movie reel", topology: "Topology", tokens: "Tokens", flow: "Flow", raw: "Raw event" };
const STARTER = {
  sequence: "The timeline draws one arrow per disclosed hop of this run.",
  reel: "The movie reel draws one numbered frame per disclosed hop.",
  topology: "The delegation chain draws the actors this run actually used.",
  tokens: "Only disclosed tokens appear here. This lab does not mint a bearer JWT.",
  flow: "The flow draws here, hop by hop, when the agent runs.",
  raw: "The disclosed raw hop records appear here when the agent runs.",
};
const readView = () => { try { const saved = localStorage.getItem("hmlab.evidenceView"); return VIEWS.includes(saved) ? saved : "flow"; } catch { return "flow"; } };
const titleOf = (useCase) => useCase?.title || "Imported agent run";
const httpResponse = (run) => Number.isInteger(run.status) && run.status >= 100 && run.status <= 599 && run.body ? { status: run.status, body: run.body } : null;

export function RawEvent({ hops, selected, onSelect, view = true }) {
  const chosen = view ? hops.find((hop) => hop.n === selected) : null;
  return <section className="raw-event" aria-label="Raw event" data-testid={view ? "raw-event" : undefined}>
    <p className="muted">The disclosed hop records of this one mock run. Choose a row for its full request and response; nothing here executes them.</p>
    <div className="raw-event__list">{hops.map((hop) => <button type="button" key={hop.n} data-testid={view ? `raw-event-step-${hop.n}` : undefined} aria-pressed={selected === hop.n} onClick={() => onSelect(hop.n)}><span>{hop.n}</span><strong>{visible(hop.title || hop.kind)}</strong><code>{visible(hop.kind)}</code><span>{visible(hop.verdict)}</span></button>)}</div>
    {chosen ? <Json value={chosen} label={`Raw event for step ${chosen.n}`} testId="raw-selected-json" /> : <p className="muted">Select an event to see its disclosed JSON envelope.</p>}
  </section>;
}

function RequestShape({ useCase }) {
  const [open, setOpen] = useState(false);
  const [operation, setOperation] = useState("transfer");
  const shape = { method: "POST", path: "/api/transfer", body: requestShape(useCase) };
  return <section className="request-shape">
    <button type="button" className="link" data-testid="request-shape-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>Mock API request shape</button>
    {open && <div data-testid="request-shape">
      <p className="muted">Swagger-shaped documentation only: example only; it sends nothing. It is not a live OpenAPI specification or an executable action.</p>
      <label htmlFor="run-operation">Operation<select id="run-operation" data-testid="operation-select" value={operation} onChange={(event) => setOperation(event.target.value)}><option value="transfer">POST /api/transfer</option><option value="unknown">Unknown operation</option></select></label>
      {operation !== "transfer" ? <p className="field-error" role="alert">Unknown operation; no request was sent.</p> : <Json value={shape} label="Mock POST transfer request" testId="request-shape-json" />}
    </div>}
  </section>;
}

function EvidenceView({ view, hops, shown, live, runKey, selected, onSelect, imported }) {
  if (!hops.length) return <section className="panel evidence-empty"><h3>{LABELS[view]}</h3><p className="muted">{STARTER[view]}</p></section>;
  if (view === "sequence") return <SequenceView hops={shown} castHops={hops} actorStrip={false} selected={selected} onSelect={onSelect} />;
  if (view === "reel") return <div className="reel-main" aria-label="Movie reel"><MovieReel hops={shown} selected={selected} onSelect={onSelect} /></div>;
  if (view === "topology") return <TopologyView hops={hops} shown={shown} selected={selected} onSelect={onSelect} JsonView={Json} />;
  if (view === "tokens") return <TokensView shown={shown} selected={selected} onSelect={onSelect} JsonView={Json} />;
  if (view === "flow") return <FlowView hops={hops} shown={shown} selected={selected} onSelect={onSelect} runKey={runKey} controls={imported ? null : live} JsonView={Json} />;
  return null; // Raw event is the app-owned sibling of the unchanged five canonical views below.
}

export default function RunEvidence({ run, live, ran, turns, selected, onSelect, onCloseDetail, working, imported, onImport, onLeave }) {
  const [view, setView] = useState(readView);
  const [drawer, setDrawer] = useState(null);
  const [decisions, setDecisions] = useState(false);
  const [notice, setNotice] = useState(null);
  const importToken = useRef(0);
  const lastReset = useRef({ liveKey: run.liveKey ?? run.key, imported: Boolean(imported) });
  const liveKey = live.runKey ?? run.liveKey ?? (imported ? lastReset.current.liveKey : run.key);
  useEffect(() => {
    const wasImported = lastReset.current.imported;
    if ((lastReset.current.liveKey !== liveKey) || (wasImported && !imported)) setNotice(null);
    if (lastReset.current.liveKey !== liveKey || lastReset.current.imported !== Boolean(imported)) { setDrawer(null); setDecisions(false); }
    lastReset.current = { liveKey, imported: Boolean(imported) };
  }, [liveKey, imported, run.key]);
  useEffect(() => () => { importToken.current += 1; }, []);
  const shown = imported ? run.hops : live.shown;
  const hops = run.hops || [];
  const complete = Boolean(imported || (live.done && hops.length && shown.length >= hops.length));
  const chooseView = (next) => { setView(next); try { localStorage.setItem("hmlab.evidenceView", next); } catch { /* in-memory preference is enough */ } };
  const selectHop = (n) => {
    if (n === null || n === undefined) { setDrawer(null); onCloseDetail?.(); return; }
    onSelect(n); setDrawer(n);
  };
  const currentHop = shown.find((hop) => hop.n === drawer);
  const response = imported ? imported.response : httpResponse(run);
  const record = { title: titleOf(ran), turns, hops, ...response };
  const download = (format) => {
    const base = `airguard-run-${run.key || "import"}`;
    downloadRun(format === "json" ? runJson(record) : runMarkdown(record), `${base}.${format === "json" ? "json" : "md"}`, format === "json" ? "application/json" : "text/markdown");
  };
  const importFile = async (event) => {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    const token = ++importToken.current;
    try {
      if (picked.size > 512 * 1024) throw new Error("Choose an agent-run JSON file smaller than 512 KB.");
      const text = await readFileText(picked);
      if (token !== importToken.current) return;
      const parsed = parseRunFile(text);
      onSelect(null); chooseView("raw"); setDrawer(null); setDecisions(false);
      onImport(parsed);
      setNotice({ tone: "info", text: `Imported ${parsed.hops.length} disclosed hops as a read-only local replay. No API call was sent.${parsed.response ? " Its exported HTTP response is shown as record data, not a new execution." : " The file has no HTTP response, so no verdict is claimed."}` });
    } catch (error) { setNotice({ tone: "error", text: `${error.message} The current run is unchanged.` }); }
  };
  return <section className="evcol run-evidence" aria-label="Evidence" data-testid="evidence-column">
    <header className="evcol__head">
      <h2 className="evcol__title">Evidence</h2>
      <span className="muted" data-testid="evidence-count">{imported ? `Imported · read-only · ${titleOf(ran)}` : hops.length ? `${titleOf(ran)} · ${live.revealed} of ${hops.length} hops · MOCK engine` : "nothing run yet"}</span>
      {!imported && working && <button type="button" className="evcol__act" onClick={live.skip} data-testid="skip-reveal">Show all steps</button>}
      {!imported && hops.length > 0 && <button type="button" className="evcol__act" aria-disabled={complete ? undefined : "true"} aria-describedby={complete ? undefined : "run-act-why"} onClick={() => complete && live.replay()} data-testid="replay-run">Replay</button>}
      {hops.length > 0 && <button type="button" className="evcol__act" aria-disabled={complete ? undefined : "true"} aria-describedby={complete ? undefined : "run-act-why"} onClick={() => complete && saveRun({ turns, hops })} data-testid="save-run">Save run (JSON)</button>}
      {hops.length > 0 && !complete && <span id="run-act-why" className="sr-only">Available when the run is complete.</span>}
      <label className="run-import">Import run<input type="file" data-testid="import-run" accept=".json,application/json" onChange={importFile} /></label>
      <button type="button" className="evcol__act" data-testid="download-json" aria-disabled={!hops.length || undefined} onClick={() => hops.length && download("json")}>Download JSON</button>
      <button type="button" className="evcol__act" data-testid="download-markdown" aria-disabled={!hops.length || undefined} onClick={() => hops.length && download("markdown")}>Download Markdown</button>
      <button type="button" className="evcol__act" data-testid="decisions-toggle" aria-expanded={decisions} aria-controls="run-decisions" onClick={() => setDecisions((value) => !value)}>Decisions</button>
      {imported && <button type="button" className="evcol__act" data-testid="leave-import" onClick={onLeave}>Back to live runner</button>}
    </header>
    {notice && <div className="notice" data-tone={notice.tone} role={notice.tone === "error" ? "alert" : "status"} data-testid="import-notice"><p className="notice__body">{notice.text}</p></div>}
    {run.reply && <div className="verdict" data-verdict={run.reply.outcome === "PERMIT" ? "allow" : run.reply.outcome === "HOLD" ? "wait" : "deny"} data-testid="verdict-banner"><strong className="verdict__word">{run.reply.outcome === "PERMIT" ? "ALLOWED" : run.reply.outcome === "HOLD" ? "WAITING FOR APPROVAL" : run.reply.outcome}</strong><p className="verdict__why">{run.reply.text}</p></div>}
    {!hops.length && <section className="ev-starter card" aria-label="What you will see after the first run" data-testid="evidence-starter"><p className="kicker">What you will see after the first run</p><ul className="ev-starter__cast">{["agent", "gateway", "mcp"].map((id) => <li key={id} className="ev-starter__tile" style={{ "--lane": laneVar(id) }} data-testid={`starter-actor-${id}`}><span className="ev-ini" aria-hidden="true">{actorOf(id).initials}</span><span>{actorOf(id).label}</span></li>)}</ul></section>}
    <div>
      <div className="evtabs seg run-evidence-tabs" role="group" aria-label="Evidence view" data-testid="evidence-tabs">{VIEWS.map((name) => <button type="button" key={name} data-view={name} data-testid={`evtab-${name}`} aria-controls="evpanel" aria-pressed={view === name} onClick={() => chooseView(name)}>{LABELS[name]}</button>)}</div>
      <div id="evpanel" className="evcol__panel" role="region" aria-label={`${LABELS[view]} view`} data-testid="evpanel" data-view={view}>
        <div data-testid="evidence-stock-view" hidden={view === "raw"}>
        <EvidenceView view={view} hops={hops} shown={shown} live={live} runKey={run.key} selected={selected} onSelect={selectHop} imported={imported} />
          {!imported && ["topology", "tokens"].includes(view) && shown.length > 0 && <aside className="reel-vertical" aria-label="Movie reel, one row"><MovieReel hops={shown} selected={selected} onSelect={selectHop} /></aside>}
        </div>
        {view === "raw" && hops.length > 0 && <RawEvent hops={shown} selected={selected} onSelect={selectHop} />}
      </div>
    </div>
    {decisions && <section id="run-decisions" className="panel run-decisions" data-testid="run-decisions"><h2>Decisions</h2><p className="muted">Every row is a recorded mock hop, not a new or inferred policy decision.</p>{shown.length ? <ol>{shown.map((hop) => <li key={hop.n}><strong>{visible(hop.kind)}</strong>: {visible(hop.verdict)} <span className="muted">Recorded mock hop · step {hop.n}</span></li>)}</ol> : <p>No decisions have been recorded in this run.</p>}</section>}
    <p className="muted" data-testid="agent-run-engine-note">This tab always runs the lab's mock engine, whatever the Mock | Real switch says, and its hops are labelled MOCK. Real runs and their full PingOne device authentication are on the <a href="#gate">Transfer gate</a> tab. Importing a local record never executes its request.</p>
    <FloatingDialog isOpen={Boolean(currentHop)} onClose={() => { setDrawer(null); onCloseDetail?.(); }} title={`Step ${drawer} detail · read-only`} placement="right" disablePopOut testId="run-detail-dialog" focusKey={drawer} defaultWidth={880} defaultHeight={650} storageKey="hmlab.runDetail" singletonKey="hmlab-run-detail">{currentHop ? <><details className="raw-event-disclosure" open><summary>Raw event JSON</summary><Json value={currentHop} label={`Raw event for step ${currentHop.n}`} testId="raw-event-json" /></details><StepDetailPanel hops={shown} selected={currentHop.n} onSelect={selectHop} onClose={() => { setDrawer(null); onCloseDetail?.(); }} JsonView={Json} /><RequestShape useCase={ran} /></> : null}</FloatingDialog>
  </section>;
}
