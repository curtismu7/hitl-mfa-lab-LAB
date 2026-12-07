// Run file tab (owner answer 2026-12-06, Agent + Evidence sweep): the evidence column of the Agent run tab is exactly the shared five
// views, so what the lab's own wrapper (RunEvidence.jsx, removed) did beside them lives here, whole: the Raw event view (each step's JSON),
// Import run as a read-only local replay with "Back to live runner" (512 KB cap and the notice), the JSON and Markdown downloads,
// Decisions, and the Mock API request shape. Nothing here executes a request: an import is shown, never run.
import { useEffect, useRef, useState } from "react";
import EvidenceColumn from "./agent-run/EvidenceColumn.jsx";
import { Json } from "./components/JsonPane.jsx";
import { visible } from "./safeText.js";
import { replyOf } from "./AgentRunTab.jsx";
import { downloadRun, MAX_RUN_FILE, parseRunFile, readFileText, requestShape, runJson, runMarkdown } from "./runEvidence.js";

export function RawEvent({ hops, selected, onSelect }) {
  const chosen = hops.find((hop) => hop.n === selected);
  return <section className="raw-event panel" aria-labelledby="raw-event-title" data-testid="raw-event">
    <h2 id="raw-event-title">Raw event</h2>
    <p className="muted">The disclosed hop records of this run. Choose a row for its full request and response; nothing here executes them.</p>
    <div className="raw-event__list">{hops.map((hop) => <button type="button" key={hop.n} data-testid={`raw-event-step-${hop.n}`} aria-pressed={selected === hop.n} onClick={() => onSelect(hop.n)}><span>{hop.n}</span><strong>{visible(hop.title || hop.kind)}</strong><code>{visible(hop.kind)}</code><span>{visible(hop.verdict)}</span></button>)}</div>
    {chosen ? <Json value={chosen} label={`Raw event for step ${chosen.n}`} testId="raw-selected-json" /> : <p className="muted">Select an event to see its disclosed JSON envelope.</p>}
  </section>;
}

function RequestShape({ useCase }) {
  const [open, setOpen] = useState(false);
  const [operation, setOperation] = useState("transfer");
  const shape = { method: "POST", path: "/api/transfer", body: useCase ? requestShape(useCase) : { tool: "create_transfer", amount: 300 } };
  return <section className="request-shape panel">
    <button type="button" className="link" data-testid="request-shape-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>Mock API request shape</button>
    {open && <div data-testid="request-shape">
      <p className="muted">Swagger-shaped documentation only: example only; it sends nothing. It is not a live OpenAPI specification or an executable action.</p>
      <label htmlFor="run-operation">Operation<select id="run-operation" data-testid="operation-select" value={operation} onChange={(event) => setOperation(event.target.value)}><option value="transfer">POST /api/transfer</option><option value="unknown">Unknown operation</option></select></label>
      {operation !== "transfer" ? <p className="field-error" role="alert">Unknown operation; no request was sent.</p> : <Json value={shape} label="Mock POST transfer request" testId="request-shape-json" />}
    </div>}
  </section>;
}

export default function RunFileTab({ record, onLeave }) {
  const [imported, setImported] = useState(null);
  const [notice, setNotice] = useState(null);
  const [selected, setSelected] = useState(null);
  const [decisions, setDecisions] = useState(false);
  const importToken = useRef(0);
  useEffect(() => () => { importToken.current += 1; }, []);
  const shownRecord = imported || record;
  const hops = shownRecord?.hops || [];
  const response = imported ? imported.response : record?.response || null;
  const title = shownRecord?.title || (imported ? "Imported agent run" : null);
  const source = shownRecord?.source === "real" || response?.body?.real === true ? "real" : "mock";
  const engine = source === "real" ? "REAL gateway" : "MOCK engine";
  const recorded = source === "real" ? "real" : "mock";
  const file = { title, source, turns: shownRecord?.turns || [], hops, status: response?.status ?? null, body: response?.body || null };

  const download = (format) => {
    if (!hops.length) return;
    const base = imported ? "hitl-mfa-run-import" : "hitl-mfa-run";
    downloadRun(format === "json" ? runJson(file) : runMarkdown(file), `${base}.${format === "json" ? "json" : "md"}`, format === "json" ? "application/json" : "text/markdown");
  };
  const importFile = async (event) => {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    const token = ++importToken.current;
    try {
      if (picked.size > MAX_RUN_FILE) throw new Error("Choose an agent-run JSON file smaller than 512 KB.");
      const text = await readFileText(picked);
      if (token !== importToken.current) return;
      const parsed = parseRunFile(text);
      setSelected(null); setDecisions(false);
      setImported(parsed);
      setNotice({ tone: "info", text: `Imported ${parsed.hops.length} disclosed hops as a read-only local replay. No API call was sent.${parsed.response ? " Its exported HTTP response is shown as record data, not a new execution." : " The file has no HTTP response, so no verdict is claimed."}` });
    } catch (error) { if (token === importToken.current) setNotice({ tone: "error", text: `${error.message} The current run is unchanged.` }); }
  };
  const leave = () => { importToken.current += 1; setImported(null); setNotice(null); setSelected(null); onLeave?.(); };
  const decision = imported && response ? replyOf(response.body, response.status) : null; // the same reading the Agent run tab gives a live answer

  return <section className="run-file" aria-labelledby="run-file-title" data-testid="run-file">
    <header className="run-file__head panel">
      <h2 id="run-file-title">Run file</h2>
      <p className="muted" data-testid="run-file-source">{imported ? `Imported · read-only · ${title}` : record ? `Last Agent run: ${title} · ${hops.length} hops · ${engine}` : "No run yet. Run a prompt on the Agent run tab, or import a run file this lab exported."}</p>
      <div className="run-file__actions">
        <label className="run-import">Import run<input type="file" data-testid="import-run" accept=".json,application/json" onChange={importFile} /></label>
        <button type="button" className="primary" data-testid="download-json" aria-disabled={!hops.length || undefined} onClick={() => download("json")}>Download JSON</button>
        <button type="button" data-testid="download-markdown" aria-disabled={!hops.length || undefined} onClick={() => download("markdown")}>Download Markdown</button>
        <button type="button" data-testid="decisions-toggle" aria-expanded={decisions} aria-controls="run-decisions" aria-disabled={!hops.length || undefined} onClick={() => hops.length && setDecisions((value) => !value)}>Decisions</button>
        {imported && <button type="button" data-testid="leave-import" onClick={leave}>Back to live runner</button>}
      </div>
      {notice && <div className="notice" data-tone={notice.tone} role={notice.tone === "error" ? "alert" : "status"} data-testid="import-notice"><p className="notice__body">{notice.text}</p></div>}
      <p className="muted">Importing a local record never executes its request.</p>
    </header>
    {decisions && hops.length > 0 && <section id="run-decisions" className="panel run-decisions" data-testid="run-decisions"><h2>Decisions</h2><p className="muted">Every row is a recorded {recorded} hop, not a new or inferred policy decision.</p><ol>{hops.map((hop) => <li key={hop.n}><strong>{visible(hop.kind)}</strong>: {visible(hop.verdict)} <span className="muted">Recorded {recorded} hop · step {hop.n}</span></li>)}</ol></section>}
    {imported && <div className="run-file__replay"><EvidenceColumn hops={hops} shown={hops} selected={selected} onSelect={setSelected} onCloseDetail={() => setSelected(null)} decision={decision} started defaultView="sequence" JsonView={Json} labId="/hitl-mfa-lab/run-file/" hint="A read-only replay of the imported file." /></div>}
    {hops.length > 0 && <RawEvent hops={hops} selected={selected} onSelect={setSelected} />}
    <RequestShape useCase={imported ? null : record?.useCase} />
  </section>;
}
