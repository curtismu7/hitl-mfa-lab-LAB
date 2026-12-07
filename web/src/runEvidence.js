export const RUN_FORMAT = "agent-run/1";
export const MAX_RUN_FILE = 512 * 1024;

const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" ? value : null;
const hop = (value) => object(value) && Number.isSafeInteger(value.n) && value.n > 0 && typeof value.kind === "string" && typeof value.verdict === "string";

// An import is a local, read-only replay of data this UI exported. It never executes its request or turns
// an arbitrary body into a decision. Without the separately exported HTTP answer there is no verdict.
export function parseRunFile(source) {
  if (typeof source !== "string" || source.length > MAX_RUN_FILE) throw new Error("Choose an agent-run JSON file smaller than 512 KB.");
  let value;
  try { value = JSON.parse(source); } catch { throw new Error("This is not valid JSON. Choose a run exported by this lab."); }
  if (!object(value) || value.format !== RUN_FORMAT || !Array.isArray(value.hops) || value.hops.length < 1 || value.hops.length > 250 || !value.hops.every(hop)) throw new Error("This is not a supported agent run. Choose a run exported by this lab.");
  if (new Set(value.hops.map((h) => h.n)).size !== value.hops.length) throw new Error("This run has duplicate step numbers and cannot be imported.");
  const turns = (value.turns || []).map((turn) => ({ you: text(turn.you), who: text(turn.who), text: text(turn.text), outcome: text(turn.outcome) }));
  if (value.source !== undefined && !["mock", "real"].includes(value.source)) throw new Error("This run has an unknown evidence source.");
  if (value.response !== undefined && (!object(value.response) || !Number.isInteger(value.response.status) || value.response.status < 100 || value.response.status > 599 || !object(value.response.body) || (value.response.body.decision !== undefined && !["PERMIT", "DENY", "STEP_UP", "HOLD", "REFUSED", "UNKNOWN"].includes(value.response.body.decision)))) throw new Error("The response in this run is invalid; it cannot become a decision.");
  if (value.turns !== undefined && (!Array.isArray(value.turns) || value.turns.length > 250 || !value.turns.every(object))) throw new Error("This run has an invalid conversation and cannot be imported.");
  return {
    format: RUN_FORMAT,
    hops: value.hops,
    turns,
    title: text(value.title),
    source: value.source === "real" ? "real" : "mock",
    response: object(value.response) && Number.isInteger(value.response.status) && object(value.response.body)
      ? { status: value.response.status, body: value.response.body } : null,
  };
}

export const runJson = (run) => JSON.stringify({
  format: RUN_FORMAT,
  title: run.title || null,
  source: run.source === "real" || run.body?.real === true ? "real" : "mock",
  turns: run.turns || [],
  hops: run.hops || [],
  ...(run.status !== null && run.status !== undefined && run.body ? { response: { status: run.status, body: run.body } } : {}),
}, (key, value) => typeof value === "function" ? undefined : value, 2) + "\n";

export function runMarkdown(run) {
  const safe = (value) => String(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");
  const esc = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const turns = (run.turns || []).filter((turn) => turn.you || turn.text);
  const source = run.source === "real" || run.body?.real === true ? "the Real AI Gateway" : "this lab's mock engine";
  return `# ${run.title || "Agent run"}\n\n` +
    `Read-only evidence from ${source}. Importing or reading this file executes nothing.\n\n` +
    (run.status !== null && run.status !== undefined ? `HTTP status: ${run.status}\n\n` : "") +
    "## Conversation\n\n" + (turns.length ? turns.map((turn) => `- **${turn.you || turn.who || "Agent"}**${turn.outcome ? ` (${turn.outcome})` : ""}${turn.text ? `: ${turn.text}` : ""}`).join("\n") : "No conversation was recorded.") +
    "\n\n## Hops\n\n| Step | Kind | Outcome | From | To |\n|---:|---|---|---|---|\n" +
    (run.hops || []).map((hop) => `| ${hop.n} | ${safe(hop.kind)} | ${safe(hop.verdict)} | ${safe(hop.from)} | ${safe(hop.to)} |`).join("\n") +
    "\n\n## Raw event\n\n" + (run.body ? `\`\`\`json\n${JSON.stringify(run.body, null, 2).replaceAll("```", "` ` `")}\n\`\`\`\n\n` : "") + (run.hops || []).map((hop) => `<details><summary>Step ${hop.n}: ${esc(hop.title || hop.kind)}</summary>\n\n\`\`\`json\n${JSON.stringify(hop, null, 2).replaceAll("```", "` ` `")}\n\`\`\`\n\n</details>`).join("\n\n") + "\n";
}

export function readFileText(file) {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== "function") { reject(new Error("This browser cannot read a local run file.")); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("The local run file could not be read."));
    reader.readAsText(file);
  });
}

export function downloadRun(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const requestShape = (useCase) => ({ tool: useCase.call?.tool, amount: useCase.call?.amount, ...(useCase.declaredStepUp ? { step_up_method: useCase.declaredStepUp } : {}) });
