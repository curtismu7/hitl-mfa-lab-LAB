import { announceStep, workspaceFetch } from "./workspace";

export async function getJson(url) {
  const r = await workspaceFetch(url, { method: "GET" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// POST /api/policy: set this workspace's transfer-gate bands (the admin IS the visitor here).
export async function setPolicy(payload) {
  // The scenario's setup write is not a run of its own (Story waits for runs: one chip press is one run, the transfer): it still tells the run record to read again.
  const r = await workspaceFetch("/api/policy", { method: "POST", body: JSON.stringify(payload), announce: false }).finally(announceStep);
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

export const getPolicy = () => getJson("/api/policy");

// POST /api/mode: the rule 19 Mock/Real toggle. 409 when Real is not configured.
export async function setMode(source) {
  const r = await workspaceFetch("/api/mode", { method: "POST", body: JSON.stringify({ source }) });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

// POST /api/transfer: one agent tool call through the transfer gate. 428 (a human beat is
// required) and 403 (deny) are DATA here, not errors.
export async function runTool(payload, { approvalId = null, retry = false } = {}) {
  // The retry of a call a Privilege gateway held carries the approval id in X-Procyon-Approval-Id. Any retry after a human beat is marked
  // X-Hmlab-Retry (rule 27), so a retry the gate blocks again, with nothing to present, still joins the run that holds the approver's answer.
  const headers = { ...(approvalId ? { "X-Procyon-Approval-Id": approvalId } : {}), ...(retry ? { "X-Hmlab-Retry": "1" } : {}) };
  const r = await workspaceFetch("/api/transfer", { method: "POST", body: JSON.stringify(payload), ...(Object.keys(headers).length ? { headers } : {}) });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

// MFA step-up (UC7).
export const startMfa = (payload) => postJson("/api/mfa/challenge", payload);
export const verifyMfa = (payload) => postJson("/api/mfa/verify", payload);
export const startRealOtp = (payload) => postJson("/api/mfa/real-otp/challenge", payload);
export const selectRealOtpDevice = (payload) => postJson("/api/mfa/real-otp/select", payload);
export const verifyRealOtp = (payload) => postJson("/api/mfa/real-otp/verify", payload);
export async function pollRealOtp(method) {
  const r = await workspaceFetch(`/api/mfa/real-otp/poll${method ? `?method=${encodeURIComponent(method)}` : ""}`, { method: "GET" });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}
export const realOtpStatus = () => getJson("/api/mfa/real-otp/status");

// PingID push (mock): fire the push, poll until the phone answers, and (the mock phone) answer it.
export const startPush = (payload) => postJson("/api/mfa/push", payload);
// Rule 27: the server records a lapse when a poll first finds it, so the first poll that reports one tells the panel to read its record again (once per id).
const lapseSeen = new Set();
const lapseAnswer = (id, answer, word) => { if (answer?.status === word && !lapseSeen.has(id)) { lapseSeen.add(id); announceStep(); } return answer; };
export const pollPush = (id) => getJson(`/api/mfa/poll/${encodeURIComponent(id)}`).then((a) => lapseAnswer(id, a, "failed"));
export const respondPush = (id, decision) => postJson(`/api/mfa/push/${encodeURIComponent(id)}/respond`, { decision });

// PingID setup wizard: the measured enrolment chain, per workspace.
export const pingidStatus = () => getJson("/api/pingid/status");
export const pingidStep = (stepId) => postJson("/api/pingid/step", { stepId });
export const pingidReset = () => postJson("/api/pingid/reset", {});

// HITL consent (UC8): respond to the surfaced challenge; approval mints the receipt.
export const respondConsent = (payload) => postJson("/api/consent/respond", payload);

// CIBA (UC22): bc-authorize, poll, and the out-of-band approve/deny from the phone panel.
export const bcAuthorize = (payload) => postJson("/api/ciba/bc-authorize", payload);
export const pollCiba = (authReqId) => getJson(`/api/ciba/poll/${encodeURIComponent(authReqId)}`).then((a) => lapseAnswer(authReqId, a, "expired"));
export const respondCiba = (payload) => postJson("/api/ciba/respond", payload);
// Demo knob: let a pending request expire now instead of waiting out the TTL.
export const expireCiba = (authReqId) => postJson("/api/ciba/expire", { authReqId });
export const pendingCiba = () => getJson("/api/ciba/pending");

async function postJson(url, payload, opts = {}) {
  const r = await workspaceFetch(url, { method: "POST", body: JSON.stringify(payload), ...opts });
  let body = {};
  try { body = await r.json(); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, body };
}

export const resetWorkspace = () => workspaceFetch("/api/reset", { method: "POST", body: "{}" }).then((r) => r.ok);

// Real (owner-run): one real tools/call to the Privilege gateway configured in the lab's .env; approvalId makes it the retry. Structured JSON on every outcome.
// The answer says whether it added to the run's record (runObservability.recorded): a retry that is held again adds nothing, so only an answer that did asks the panel to read again.
export async function callRealPrivilege(approvalId = null, { tool, amount, quiet = false } = {}) {
  const body = {};
  if (approvalId) body.approvalId = approvalId;
  if (tool) body.tool = tool;
  if (amount !== undefined && amount !== null) body.amount = amount;
  const r = await postJson("/api/privilege/real/call", body, { announce: false });
  if (!quiet && r.body?.runObservability?.recorded) announceStep();
  return r;
}

// The Privilege console's HITL Requests (mock): list what is held, and decide one. Approving needs a PingID confirmation.
export const getPrivilegeQueue = () => getJson("/api/privilege/hitl");
export const decidePrivilege = (id, payload) => postJson(`/api/privilege/hitl/${encodeURIComponent(id)}/decide`, payload);

// Rule 27: the record of the newest run of the CURRENT mode. A record (with rows), { record: null, message } before a run, or { error, message }
// for anything that is not a record (a structured error, an HTML page, a body that is not JSON).
export async function getRunObservability() {
  const r = await workspaceFetch("/api/run-observability", { method: "GET", cache: "no-store" });
  const body = await r.json().catch(() => null);
  const isObject = body !== null && typeof body === "object" && !Array.isArray(body);
  if (r.status === 200 && isObject && Array.isArray(body.rows)) return body;
  if (r.status === 200 && isObject && body.record === null) return { record: null, message: typeof body.message === "string" ? body.message : "No run yet." };
  return {
    error: (isObject && typeof body.error === "string" && body.error) || (r.status === 200 ? "bad_answer" : `http_${r.status}`),
    message: (isObject && typeof body.message === "string" && body.message) || (r.status === 200 ? "The lab answered something that is not a run record." : `The run record could not be read (HTTP ${r.status}).`),
  };
}
