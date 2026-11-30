import Json from "./Json";
import GateIcon from "./GateIcon";
import { visible } from "../safeText";
import "./TokenReel.css";

// The state of a card is a word in a chip with a shape (CSS), so colour is never the only signal: done, now, next, blocked.
const TONE = { done: "ok", now: "wait", next: "neutral", blocked: "deny" };
const TAG_TONE = { REAL: "info", INFERRED: "neutral" };
const TAG_TITLE = { REAL: "Returned by your real gateway", INFERRED: "Not reported to the lab: read from the outcome" };

/** The token reel: the credentials of the current run as numbered cards, in the order they appear.
 * Every card is a MOCK credential. Fields are shown raw (education); nothing here is a real secret. */
export default function TokenReel({ cards }) {
  if (!cards.length) {
    return (
      <div className="notice" data-tone="empty" data-testid="reel-empty">
        <GateIcon name="empty" className="ic notice__icon" />
        <span className="notice__title">No credentials yet</span>
        <span className="notice__body">Run a scenario and they appear here, one card per credential.</span>
      </div>
    );
  }
  return (
    <ol className="reel" data-testid="token-reel" aria-label="Token reel: credentials in the order they appear">
      {cards.map((c, i) => (
        <li key={c.id} className="card" data-card={c.status} data-testid={`reel-${c.id}`} aria-current={c.status === "now" ? "step" : undefined}>
          <header className="reel__head">
            <span className="stepn" aria-hidden="true">{i + 1}</span>
            <h3>{c.title}</h3>
            <span className="chip" data-tone={TAG_TONE[c.tag] || "neutral"} title={TAG_TITLE[c.tag] || "Issued by this lab's mock gate, never a real credential"}>{c.tag || "MOCK"}</span>
          </header>
          <p className="reel__state"><span className="chip" data-tone={TONE[c.status] || "neutral"} data-testid={`reel-${c.id}-state`}>{c.state}</span></p>
          <dl className="kv">
            {Object.entries(c.fields).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{visible(String(v))}</dd></div>
            ))}
          </dl>
          {c.note && <p className="reel__note">{c.note}</p>}
          <details className="raw">
            <summary>Raw</summary>
            <Json value={c.fields} label={`${c.title}${c.tag === "REAL" || c.tag === "INFERRED" ? "" : " (mock)"}`} />
          </details>
        </li>
      ))}
    </ol>
  );
}
