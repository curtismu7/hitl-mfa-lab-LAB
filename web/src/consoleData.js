// Lab-owned data preparation for the shared ConsoleViews, without inventing its view or component API.
// Every value is a reference to, or is read from, the Details record. Deriving data never starts a transfer.
import { promptOf as storyPromptOf } from "./AgentRunTab.jsx";
import { tokensOf } from "./agent-run/tokenChain.js";

// Same precedence and order as the Details prompt list: a replay/reused receipt is a refusal example, not another human-beat example.
const groupOf = (scenario) => scenario.call?.replay || scenario.call?.reuseReceiptFor || scenario.expected === "DENY" ? "Refused, or asked again" : scenario.expected === "PERMIT" ? "Runs on its own" : "A person decides";
const groups = ["Runs on its own", "A person decides", "Refused, or asked again"];
const recordOf = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : null;
// Keep well-formed run arrays by reference: a later view receives the exact Details evidence, not a copied or rewritten account.
const recordsOf = (value) => Array.isArray(value) && Array.from(value).every(recordOf) ? value : [];

export function consolePrompts(scenarios) {
  if (!Array.isArray(scenarios)) return [];
  return groups.map((label) => ({
    label,
    items: scenarios.filter((scenario) => recordOf(scenario) && typeof scenario.id === "string" && groupOf(scenario) === label).map((scenario) => ({
      id: scenario.id,
      title: scenario.title,
      text: storyPromptOf(scenario),
      scenario,
    })),
  })).filter((group) => group.items.length);
}

const traceIdOf = (hop) => {
  const traceparent = hop?.traceparent || hop?.trace?.request?.headers?.traceparent;
  return typeof traceparent === "string" && /^00-[a-f0-9]{32}-[a-f0-9]{16}-[a-f0-9]{2}$/i.test(traceparent) ? traceparent.slice(3, 35) : null;
};

export function consoleRunData(record, scenarios) {
  const source = record && typeof record === "object" ? record : {};
  const hops = recordsOf(source.hops);
  const turns = recordsOf(source.turns);
  const response = recordOf(source.response);
  const traceIds = [...new Set([source.traceparent, ...hops.map(traceIdOf)].filter((id) => typeof id === "string" && /^[a-f0-9]{32}$/i.test(id)))];
  const tokens = tokensOf(hops);
  const hasRun = hops.length > 0 || turns.length > 0 || response !== null;
  return {
    hasRun,
    title: typeof source.title === "string" ? source.title : null,
    source: source.source === "real" ? "real" : "mock",
    mock: source.source !== "real",
    promptGroups: consolePrompts(scenarios),
    hops,
    turns,
    response,
    http: response,
    traceIds,
    tokens,
    tokenMessage: tokens.length ? null : hasRun ? "This run disclosed no tokens." : "No run yet, so there are no tokens to show.",
  };
}
