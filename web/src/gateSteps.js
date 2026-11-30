// Pure helpers for the Transfer gate's progress views. No React, no network, no new flow state: they only read what the page already holds
// (the run the gate answered, the beat that is open, and what the human minted). Decision logic is untouched; this only describes it.
import { beatOf, isPaused } from "./liveFlow";

const STEPS = [["request", "Request"], ["policy", "Policy"], ["human", "Human"], ["receipt", "Receipt"], ["executed", "Executed"]];
const DENIED = ["consent_denied", "push_denied", "ciba_denied", "approval_rejected"];
const WAITING = {
  hitl: "waiting for consent",
  mfa: "waiting for the device code",
  push: "waiting for the PingID answer",
  ciba: "waiting for the phone (CIBA)",
  privilege: "waiting for the approver in HITL Requests",
};

/** Which beat the human step is about, from the run itself (the open dialog's kind says "mfa" for both MFA and push). */
const humanBeat = (run) => beatOf(run) || "hitl";

/**
 * The five steps of one gated call: Request, Policy, Human, Receipt, Executed.
 * state: done | current | stopped | skipped | pending. Every step carries a word, so no state is told by colour alone.
 * `beat` is the open dialog (or null when it was dismissed or never opened); `issued.receipt` is set once the human minted a credential;
 * `realLapsed` is true when a Real hold ran out before anyone approved it.
 */
export function gateSteps({ run, beat = null, issued = {}, realLapsed = false }) {
  const s = (words) => STEPS.map(([id, label], i) => ({ id, label, state: words[i][0], word: words[i][1] }));
  let rows;
  if (!run) {
    rows = [["pending", "not started"], ["pending", "not started"], ["pending", "not started"], ["pending", "not started"], ["pending", "not started"]];
  } else if (run.error === "real_refused") {
    rows = [["done", "sent"], ["stopped", "the gateway refused it"], ["pending", "not reached"], ["pending", "not reached"], ["pending", "not run"]];
  } else if (run.decision === "DENY") {
    rows = [["done", "sent"], ["stopped", "refused: over the ceiling"], ["pending", "not reached"], ["pending", "not reached"], ["pending", "not run"]];
  } else if (run.receipt && run.decision !== "DENY") {
    const real = run.real;
    rows = [["done", "sent"], ["done", "allowed"], ["done", real ? "approved (inferred)" : "approved"], ["done", real ? "approval id used" : "spent once"], ["done", "ran"]];
  } else if (DENIED.includes(run.error)) {
    rows = [["done", "sent"], ["done", "held"], ["stopped", run.error === "approval_rejected" ? "rejected" : "denied"], ["pending", "none issued"], ["pending", "not run"]];
  } else if (isPaused(run) && issued.receipt) {
    rows = [["done", "sent"], ["done", "held"], ["done", "approved"], ["current", "receipt issued, retrying the call"], ["pending", "not run"]];
  } else if (isPaused(run)) {
    const kind = humanBeat(run);
    let human;
    if (run.real && realLapsed) human = ["stopped", "the hold lapsed"];
    else if (run.real) human = ["current", "waiting for the real PingID push"];
    else if (beat) human = ["current", WAITING[kind]];
    else human = ["current", "paused: approval dismissed"];
    rows = [["done", "sent"], ["done", "held"], human, ["pending", "not issued yet"], ["pending", "not run"]];
  } else {
    // PERMIT with no human beat: nothing to ask, nothing to spend.
    rows = [["done", "sent"], ["done", "allowed"], ["skipped", "not needed"], ["skipped", "not needed"], ["done", "ran"]];
  }
  const steps = s(rows);
  const index = steps.findIndex((x) => x.state === "current" || x.state === "stopped");
  let summary;
  if (!run) summary = "No run yet.";
  else if (index < 0) summary = "All 5 steps done.";
  else summary = `${steps[index].state === "stopped" ? "Stopped at step" : "Step"} ${index + 1} of 5, ${steps[index].label}: ${steps[index].word}.`;
  return { steps, index, total: 5, summary };
}

/** The chip on the Now line: Idle, Working, Held, Done or Stopped, with the tone the chip is drawn in. */
export function nowState(run, running) {
  if (running) return { tone: "info", word: "Working" };
  if (!run) return { tone: "neutral", word: "Idle" };
  if (run.decision === "DENY" || run.decision === "REFUSED" || run.error === "real_refused" || DENIED.includes(run.error)) return { tone: "deny", word: "Stopped" };
  if (isPaused(run)) return { tone: "wait", word: "Held" };
  return { tone: "ok", word: "Done" };
}
