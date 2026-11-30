import { useCountdown } from "../useCountdown";

function Count({ deadline }) {
  const c = useCountdown(deadline);
  if (c.seconds === null) return null;
  return <span className="gate-count" data-testid="gate-count" data-expired={c.done ? "true" : undefined}>{c.done ? "expired" : `expires in ${c.text}`}</span>;
}

/**
 * The progress of one gated call as a list: Request, Policy, Human, Receipt, Executed. Each step shows a word and a shape (CSS draws the shape
 * from data-state), and the current one carries aria-current="step". It is not a live region: the Now line above the flow is the one announcer.
 * `deadlines` ({ human, receipt }, epoch ms) add a ticking "expires in m:ss" to the step that is current while its window is open.
 */
export default function GateSteps({ model, deadlines = {} }) {
  return (
    <section className="gate-steps" aria-label="Progress of this call" data-testid="gate-steps" data-waiting={model.steps.some((x) => x.state === "current") ? "true" : undefined}>
      <ol className="gate-steps__list" role="list">
        {model.steps.map((x, i) => (
          <li key={x.id} className="gate-steps__item" data-state={x.state} aria-current={x.state === "current" ? "step" : undefined} data-testid={`gate-step-${x.id}`}>
            <span className="gate-steps__mark" aria-hidden="true">{i + 1}</span>
            <span className="gate-steps__name">{x.label}</span>
            <span className="gate-steps__word">{x.word}{x.state === "current" && deadlines[x.id] != null && <> <Count deadline={deadlines[x.id]} /></>}</span>
          </li>
        ))}
      </ol>
      <p className="gate-steps__summary">{model.summary}</p>
    </section>
  );
}
