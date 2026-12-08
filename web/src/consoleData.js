// Lab-owned data preparation for the shared ConsoleViews, without inventing its view or component API.
// Every value is a reference to, or is read from, the Details record. Deriving data never starts a transfer.
import { promptOf as storyPromptOf } from "./AgentRunTab.jsx";
import { tokensOf } from "./agent-run/tokenChain.js";

const groups = [
  { label: "Runs on its own", match: (scenario) => scenario.expected === "PERMIT" && !scenario.call?.replay && !scenario.call?.reuseReceiptFor },
  { label: "A person decides", match: (scenario) => scenario.expected === "HITL" || scenario.expected === "STEP_UP" },
  { label: "Refused, or asked again", match: (scenario) => scenario.expected === "DENY" || !!scenario.call?.replay || !!scenario.call?.reuseReceiptFor },
];

export function consolePrompts(scenarios) {
  if (!Array.isArray(scenarios)) return [];
  return groups.map(({ label, match }) => ({
    label,
    items: scenarios.filter((scenario) => scenario && typeof scenario.id === "string" && match(scenario)).map((scenario) => ({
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
  const hops = Array.isArray(source.hops) ? source.hops : [];
  const turns = Array.isArray(source.turns) ? source.turns : [];
  const response = source.response && typeof source.response === "object" ? source.response : null;
  const traceIds = [...new Set([source.traceparent, ...hops.map(traceIdOf)].filter((id) => typeof id === "string" && /^[a-f0-9]{32}$/i.test(id)))];
  const tokens = tokensOf(hops);
  return {
    hasRun: hops.length > 0 || turns.length > 0 || response !== null,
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
    tokenMessage: tokens.length ? null : "No run yet, so there are no tokens to show.",
  };
}
