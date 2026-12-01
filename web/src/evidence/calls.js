import { visible } from "./safeText";

const SECRET = /authorization|cookie|set-cookie|api[-_]?key|client[-_]?secret|code[-_]?verifier|password|secret|private[-_]?key/i;
const SECRET_NAME = /^[A-Za-z][A-Za-z0-9_.-]*$/;
const sensitive = (key) => SECRET.test(String(key).replace(/[_.-]/g, ""));
const REQUEST_LINE = /^\s*(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)(?:\s+HTTP\/\d(?:\.\d)?)?\s*$/i;
const RESPONSE_STATUS = /^\s*HTTP\/\d(?:\.\d)?\s+(\d{3})(?=\r?$|\s)(?:[ \t]+([^\r\n]+))?/i;

export const secretHeader = (name) => SECRET_NAME.test(String(name)) && sensitive(name);
export const headerText = (headers) => Object.entries(headers || {}).map(([name, value]) => `${visible(name)}: ${secretHeader(name) ? "<hidden>" : visible(recordedDetail(Array.isArray(value) ? value.join(", ") : value ?? ""))}`).join(" · ");

function redactObject(value) {
  if (Array.isArray(value)) return value.map(recordedDetail);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, secretHeader(key) ? "<hidden>" : recordedDetail(item)]));
}

function redactJsonKeys(text) {
  let out = "", at = 0;
  const key = /"([A-Za-z][A-Za-z0-9_.-]*)"\s*:\s*/g;
  for (let match; (match = key.exec(text));) {
    if (!secretHeader(match[1])) continue;
    const after = key.lastIndex;
    const rest = text.slice(after);
    const value = rest.match(/^(?:"(?:\\.|[^"\\])*"|[^,\r\n}\]]+)/);
    if (!value) continue;
    out += text.slice(at, after) + '"<hidden>"';
    at = after + value[0].length;
    key.lastIndex = at;
  }
  return out + text.slice(at);
}

function redactText(text) {
  const source = String(text);
  // Keep all outer payload whitespace. Replace only nested JSON string literals: a nested
  // object/array/string gets this same sanitization, however many JSON encoding layers it has.
  const nested = source.replace(/"(?:\\.|[^"\\])*"/g, (literal) => {
    let value;
    try { value = JSON.parse(literal); } catch { return literal; }
    if (typeof value !== "string") return literal;
    // Remove one escaping layer at a time: plain JSON first, then literal escaped JSON. Each
    // layer is re-encoded with JSON.stringify so only actual redactions change the source text.
    const candidates = [redactText(value), redactText(value.replace(/\\(?=")/g, ""))];
    const safe = candidates.find((candidate) => candidate !== value);
    return safe === undefined ? literal : JSON.stringify(safe);
  });
  return redactJsonKeys(nested).replace(/(^|\r?\n)(\s*[A-Za-z][A-Za-z0-9-]*)(\s*:\s*)([^\r\n]*)/g, (whole, start, name, separator, value) => secretHeader(name) && !/[\r\n]/.test(value) ? `${start}${name}${separator}<hidden>` : whole)
    .replace(/(^|[?&\s"'])((?:client[_-]secret|code[_-]verifier|password|api[_-]key|private[_-]key))=([^&\s"']*)/gim, "$1$2=<hidden>");
}

// Every path into the line, detail and its copying JSON view gets this redaction, including textual HTTP/JSON/form records.
// Sensitive field names are deliberately bounded: legitimate access_token / actor_token / subject_token values stay visible.
export function recordedDetail(value) {
  if (typeof value === "string") return redactText(value);
  return redactObject(value);
}

const httpStatus = (value) => {
  if (typeof value === "string" && !/^\s*\d+\s*$/.test(value)) return undefined;
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (typeof value === "number" && (!Number.isFinite(value) || !Number.isInteger(value))) return undefined;
  const status = Number(value);
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined;
};

function requestOf(hop = {}) {
  if (!hop || typeof hop !== "object") return null;
  const request = hop.request;
  if (typeof request === "string") {
    if (!request.trim()) return null;
    const first = request.split(/\r?\n/, 1)[0];
    const match = first.match(REQUEST_LINE);
    return { method: match?.[1].toUpperCase(), url: match ? recordedDetail(match[2]) : undefined, text: visible(recordedDetail(request)) };
  }
  if (!request || typeof request !== "object" || !Object.keys(request).length) return null;
  return {
    method: typeof request.method === "string" ? request.method.toUpperCase() : undefined,
    url: typeof request.url === "string" ? recordedDetail(request.url) : undefined,
    headers: headerText(request.headers),
    body: recordedDetail(request.body),
    text: !request.method && !request.url && request.text ? visible(recordedDetail(request.text)) : !request.method && !request.url ? "No recorded request line" : undefined,
  };
}

function responseOf(hop = {}) {
  if (!hop || typeof hop !== "object") return {};
  const response = hop.response;
  if (typeof response === "string") {
    const match = response.match(RESPONSE_STATUS);
    return { status: httpStatus(match?.[1]), statusText: match?.[2] };
  }
  if (!response || typeof response !== "object") return {};
  return { status: httpStatus(response.status) };
}

// The only implicit pairing is an unambiguous reverse hop between the same two actors. A narrative, a route,
// an adjacent call or an actor's participation never establishes causality. The lab can always supply answers: n.
export function callOf(hop, hops = []) {
  const own = requestOf(hop);
  if (own) return { request: own, response: responseOf(hop), hop, kind: "recorded" };
  if (hop?.answers != null) {
    const source = hops.find((candidate) => candidate && candidate.n === hop.answers && candidate.from === hop.to && candidate.to === hop.from && requestOf(candidate));
    if (source) return { request: requestOf(source), response: responseOf(hop), originalResponse: responseOf(source), hop: source, answer: true, kind: "answer" };
    return { kind: "none" };
  }
  if (!hop || hop.from === hop.to) return { kind: "none" };
  // Later hops are never answers to earlier ones, and explicitly answered calls are not candidates again.
  const index = hops.indexOf(hop);
  const before = hops.filter((candidate) => candidate && candidate !== hop && candidate.from === hop.to && candidate.to === hop.from && requestOf(candidate) && (Number.isFinite(hop.n) && Number.isFinite(candidate.n) ? candidate.n < hop.n : hops.indexOf(candidate) < index));
  const answered = new Set(hops.map((candidate) => candidate?.answers).filter((n) => n != null));
  const unique = before.filter((candidate) => !answered.has(candidate.n));
  if (unique.length !== 1) return { kind: "none" };
  return { request: requestOf(unique[0]), response: responseOf(hop), originalResponse: responseOf(unique[0]), hop: unique[0], answer: true, inferred: true, kind: "answer" };
}

export const callText = (call, { compact = false } = {}) => {
  if (!call?.request) return "No recorded request";
  const { request } = call;
  let endpoint = request.url || "";
  if (compact && endpoint) {
    try { endpoint = new URL(endpoint).pathname + new URL(endpoint).search; } catch { endpoint = endpoint.split(" ")[0]; }
  }
  if (!call.request.method && !call.request.url) return visible(request.text || "No recorded request line");
  return visible([request.method, endpoint].filter(Boolean).join(" ") || "No recorded request line");
};

export const statusOf = (call) => httpStatus(call?.response?.status) == null ? null : `${httpStatus(call.response.status)}${call.response.statusText ? ` ${visible(call.response.statusText)}` : ""}`;
