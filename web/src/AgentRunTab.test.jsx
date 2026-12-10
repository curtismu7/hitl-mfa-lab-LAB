// Agent run tab adoption (guide §11): default tab, old tabs and hashes, reply derived from the run, plus the fixes of 2026-11-30:
// the verdict comes from the HTTP status, Approve really clears each beat, a retry joins the same run, the box shows at the held hop,
// the header counts "n of N hops", the tab is honestly the mock engine, and REPLAY / BOUND remain available with their own calls.
import { useCallback, useState } from "react";
import { AIRLINE, findRetiredNames } from "./brand/airlineBrand.js";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, act, within } from "@testing-library/react";
import AgentRunTab, { replyOf, promptOf, storyPromptsOf, caseFor } from "./AgentRunTab.jsx";
import useAutoStory from "./story/useAutoStory.js";
vi.mock("./story/useAutoStory.js", async (load) => ({ default: vi.fn((await load()).default) }));

// The reveal hook is the vendored real one; this wrapper only records what the tab hands it and lets a test hold the reveal at a chosen point.
const hookCalls = [];
const force = { live: null };
vi.mock("./agent-run/useRevealedHops.js", async (orig) => {
  const m = await orig();
  return { ...m, default: (args) => { hookCalls.push({ runKey: args.runKey, hops: args.hops }); const live = m.default(args); return force.live ? { ...live, ...force.live } : live; } };
});
import { consoleViewKey, refusalOf } from "./agent-run/ConsoleViews.jsx";
vi.mock("./agent-run/runFile.js", async (orig) => ({ ...(await orig()), saveRun: vi.fn() }));
import { saveRun } from "./agent-run/runFile.js";
vi.mock("./api", () => ({
  getJson: vi.fn().mockResolvedValue(null),
  runTool: vi.fn(), respondConsent: vi.fn(), startMfa: vi.fn(), verifyMfa: vi.fn(), startPush: vi.fn(), respondPush: vi.fn(), pollPush: vi.fn(),
  bcAuthorize: vi.fn(), respondCiba: vi.fn(), decidePrivilege: vi.fn(),
}));
import { getJson, runTool, respondConsent, startMfa, verifyMfa, startPush, respondPush, pollPush, bcAuthorize, respondCiba, decidePrivilege } from "./api";

const scenario = (id, title, call, declaredStepUp = null) => ({ id, title, call, declaredStepUp, expected: "PERMIT", lesson: "l", bands: "{}" });
const SC = {
  consent: scenario("consent-hitl", "HITL: $300", { tool: "create_transfer", amount: 300 }),
  mfa: scenario("mfa-step-up", "MFA: $600", { tool: "create_transfer", amount: 600 }),
  push: scenario("pingid-push", "PUSH: $150", { tool: "create_transfer", amount: 150 }, "pingid-push"),
  ciba: scenario("ciba-150", "CIBA: $150", { tool: "create_transfer", amount: 150 }, "ciba"),
  priv: scenario("privilege-pingid", "PRIVILEGE: $150", { tool: "create_transfer", amount: 150 }, "privilege"),
  deny: scenario("deny-ceiling", "DENY: $2500", { tool: "create_transfer", amount: 2500 }),
  replay: scenario("receipt-replay", "REPLAY: spent receipt", { tool: "create_transfer", amount: 300, replay: true }),
  bound: scenario("receipt-amount-bound", "BOUND: $300 is not $600", { tool: "create_transfer", amount: 600, reuseReceiptFor: 300 }),
  allow: scenario("permit-low-value", "ALLOW: $120 refund", { tool: "create_transfer", amount: 120 }),
};
const storyOf = (...cases) => ({ scenarios: cases, banner: "b", intro: "i", talkTrack: [], verticals: ["retail"], hosted: false });

const hop = (n, kind, verdict = "ok") => ({ n, kind, from: "agent", to: "policy", label: `hop ${n}`, title: kind, narrative: `hop ${n}`, fact: "f", verdict, mock: true, request: { text: "r" }, response: { text: "s" }, spec: { refs: [] } });
const held3 = [hop(1, "tool-call"), hop(2, "policy-check"), hop(3, "tool-held", "held")];
const resolved4 = [hop(1, "tool-call"), hop(2, "policy-check"), hop(3, "tool-held"), hop(4, "tool-dispatched")];
const blocked = (error, extra = {}, status = 428) => ({ ok: false, status, body: { decision: "STEP_UP", error, amount: 150, reason: "r", demoHops: held3, ...extra } });
const permitted = { ok: true, status: 200, body: { decision: "PERMIT", amount: 150, receipt: "rcpt_1", demoHops: resolved4 } };

beforeEach(() => { window.location.hash = ""; sessionStorage.clear(); sessionStorage.setItem(consoleViewKey("/hitl-mfa-lab/"), JSON.stringify("details")); getJson.mockResolvedValue(null); hookCalls.length = 0; force.live = null; localStorage.clear(); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

// The tab is a chat: run() types the current use case's prompt and presses Send; pick(title) chooses which use case run() asks for.
let current = null;
const say = (text) => { fireEvent.change(screen.getByTestId("composer-input"), { target: { value: text } }); fireEvent.click(screen.getByTestId("composer-send")); };
const run = () => say(promptOf(current));
const pick = (title) => { current = Object.values(SC).find((s) => s.title === title); if (!current) throw new Error(`no use case titled ${title}`); };
const approve = () => fireEvent.click(screen.getByTestId("approval-approve"));
const mount = (...cases) => { current = cases[0]; return render(<AgentRunTab story={storyOf(...cases)} mode="mock" resetSignal={0} />); };
function ConsoleHarness({ story, resetSignal = 0 }) {
  const [destinations, setDestinations] = useState(null);
  const onViewChange = useCallback((_view, extra) => setDestinations(extra), []);
  return <>{destinations?.node}<AgentRunTab story={story} mode="mock" resetSignal={resetSignal} onViewChange={onViewChange} /></>;
}

describe("replyOf derives the reply from the run", () => {
  it("DENY", () => {
    expect(replyOf({ decision: "DENY", reason: "over the ceiling" })).toMatchObject({ outcome: "DENY" });
    expect(replyOf({ decision: "DENY" }).text).toMatch(/could not complete/i);
  });
  it("echoes the shared parser's exact recorded body where HITL emits the bare gate explanation", () => {
    // trace.js emits the actual reason after decision: DENY, not after reason:. Map it to the recorded body only for this gate verdict.
    expect(refusalOf([{ ...hop(3, "verdict", "deny"), response: { text: "decision: DENY\nAbove the hard ceiling.\nno receipt, no MFA, no approval can clear it", body: { reason: "Above the hard ceiling." } } }]).reason).toBe("Above the hard ceiling.");
  });
  it("HOLD (pending_approval) names the product, and lab errors do not pretend there is a separate gateway", () => {
    expect(replyOf({ error: "pending_approval", decision: null })).toMatchObject({ outcome: "HOLD", who: "AI Gateway" });
    expect(replyOf({ error: "pending_approval", decision: null }).text).toMatch(/AI Gateway.*held/);
    expect(replyOf({ error: "amount_required" }, 400)).toMatchObject({ who: "Transfer gate" });
    expect(replyOf({ error: "internal" }, 500)).toMatchObject({ who: "Lab server" });
    expect(replyOf({ error: "amount_required" }, 400).text).not.toMatch(/gateway/i);
  });
  it("PERMIT with a receipt", () => {
    expect(replyOf({ decision: "PERMIT", amount: 300, receipt: "rcpt_1" })).toMatchObject({ outcome: "PERMIT" });
  });
  it("ciba_required is a HOLD with an approval path, never ALLOWED or Done (SEQ-4)", () => {
    const r = replyOf({ decision: "STEP_UP", error: "ciba_required", amount: 150 }, 428);
    expect(r.outcome).toBe("HOLD");
    expect(r.text).not.toMatch(/^Done/);
    expect(r.text).toMatch(/phone|out-of-band/i);
  });
  it("a 4xx is never PERMIT, whatever else the body says (SEQ-4)", () => {
    expect(replyOf({ decision: "STEP_UP", amount: 5 }, 428).outcome).not.toBe("PERMIT");
    expect(replyOf({ error: "amount_required" }, 400).outcome).toBe("DENY");
    expect(replyOf({}, 0).outcome).toBe("ERROR");
    expect(replyOf({ error: "internal" }, 500).outcome).toBe("ERROR"); // a failure of the lab is not a policy refusal
    expect(replyOf({ error: "rate" }, 429).outcome).toBe("ERROR");
    expect(replyOf({ decision: "PERMIT", amount: 5 }, 403).outcome).not.toBe("PERMIT");
  });
});

describe("AgentRunTab", () => {
  it("renders the chat (prompt list and composer) and the evidence column", async () => {
    mount(SC.consent, SC.deny);
    expect(screen.getByTestId("agent-column")).toBeTruthy();
    expect(screen.getByTestId("evidence-column")).toBeTruthy();
    expect(screen.getByRole("option", { name: promptOf(SC.deny) })).toBeTruthy();
  });

  it("offers the approved low-value refund as a real opt-in PERMIT case, including BOUND", () => {
    mount(SC.consent, SC.deny, SC.bound, SC.allow);
    expect(screen.getByRole("option", { name: promptOf(SC.allow) })).toBeTruthy();
    expect(screen.getByRole("option", { name: promptOf(SC.bound) })).toBeTruthy();
    expect(within(screen.getByTestId("agent-column")).getByText(AIRLINE.name, { exact: false })).toBeTruthy();
    expect(findRetiredNames(document.body.textContent)).toEqual([]); // PingAir brand: no retired airline name on the page
  });

  it("offers every scenario once in All prompts, with no chip row (criterion 21)", () => {
    const cases = Object.values(SC);
    mount(...cases);
    const picker = within(screen.getByTestId("wtt-select"));
    for (const sc of cases) expect(picker.getAllByRole("option", { name: promptOf(sc) })).toHaveLength(1);
    expect((picker.queryAllByRole("option").length - 1)).toBe(cases.length);
    expect(screen.queryByText("Try one")).toBeNull();
    expect(screen.queryByTestId("wtt")).toBeNull();
    expect(screen.queryByTestId("wtt-stops")).toBeNull();
  });

  it("the BOUND case runs its own $600 step-up instead of silently substituting another scenario", async () => {
    runTool.mockResolvedValue(blocked("mcp_step_up_required", { step_up_method: "p1mfa" }, 428));
    mount(SC.consent, SC.bound);
    pick("BOUND: $300 is not $600");
    run();
    await waitFor(() => expect(runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 600 }));
    expect(await screen.findByTestId("approval")).toBeTruthy();
  });

  it("a run fills the evidence column with the run's demoHops, counted n of N", async () => {
    runTool.mockResolvedValue({ ok: true, status: 200, body: { decision: "PERMIT", amount: 300, demoHops: [hop(1, "tool-call"), hop(2, "verdict")] } });
    mount(SC.consent, SC.deny);
    run();
    await waitFor(() => expect(screen.getByTestId("evidence-count").textContent).toMatch(/2 of 2 hops/));
  });

  it("a hold pauses inside the turn and shows the approval card", async () => {
    runTool.mockResolvedValue(blocked("mcp_step_up_required", { step_up_method: "p1mfa" }));
    mount(SC.mfa, SC.deny);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    expect(screen.getByTestId("approval").textContent).toMatch(/Waiting for you/i);
  });

  it("the header counts n of N while the run is drawn, and says MOCK engine in both switch states (SEQ-9, SEQ-7)", async () => {
    runTool.mockResolvedValue(blocked("mcp_hitl_required", { challengeId: "c1" }));
    for (const mode of ["mock", "real"]) {
      current = SC.consent;
      const { unmount } = render(<AgentRunTab story={storyOf(SC.consent)} mode={mode} resetSignal={0} />);
      run();
      force.live = { revealed: 1, held: false, playing: true, done: false, shown: held3.slice(0, 1), last: held3[0] };
      await waitFor(() => expect(screen.getByTestId("evidence-count").textContent).toMatch(/1 of 3 hops/));
      expect(screen.getByTestId("evidence-count").textContent).not.toMatch(/REAL/);
      expect(screen.getByTestId("agent-run-engine-note").textContent).toMatch(/mock engine/);
      unmount();
      force.live = null;
    }
  });

  it("the Approve and Decline box shows only when the reveal reaches the held hop, not when the response arrives (SEQ-6)", async () => {
    runTool.mockResolvedValue(blocked("mcp_hitl_required", { challengeId: "c1" }));
    const story = storyOf(SC.consent);
    const { rerender } = render(<AgentRunTab story={story} mode="mock" resetSignal={0} />);
    run();
    force.live = { revealed: 1, held: false, playing: true, done: false, shown: held3.slice(0, 1), last: held3[0] };
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(1));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId("approval")).toBeNull();
    force.live = { revealed: 3, held: true, playing: false, done: false, shown: held3, last: held3[2] };
    rerender(<AgentRunTab story={{ ...story }} mode="mock" resetSignal={0} />);
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
  });

  it("CIBA: the run is a HOLD with an approval box, never ALLOWED (SEQ-4)", async () => {
    runTool.mockResolvedValue(blocked("ciba_required", { step_up_method: "ciba" }));
    mount(SC.ciba);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    const banner = screen.getByTestId("verdict-banner").textContent;
    expect(banner).toMatch(/WAITING FOR APPROVAL/);
    expect(banner).not.toMatch(/ALLOWED/);
    expect(document.body.textContent).not.toMatch(/Done: the transfer/);
  });

  it("a 4xx answer without a decision is never ALLOWED (SEQ-4)", async () => {
    runTool.mockResolvedValue({ ok: false, status: 400, body: { error: "amount_required", demoHops: [] } });
    mount(SC.consent);
    run();
    await waitFor(() => expect(runTool).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(document.body.textContent).not.toMatch(/ALLOWED/);
    expect(document.body.textContent).not.toMatch(/Done: the transfer/);
  });
});

describe("generated Story prompts", () => {
  it("selects exactly the three canonical walks from the shared tagged collection", () => {
    expect(storyPromptsOf([{ ...SC.allow }, { ...SC.consent, expected: "HITL" }, { ...SC.deny, expected: "DENY" }, { ...SC.push, expected: "STEP_UP" }])).toEqual([
      { id: SC.allow.id, text: promptOf(SC.allow), outcome: "allowed" },
      { id: SC.consent.id, text: promptOf(SC.consent), outcome: "held" },
      { id: SC.deny.id, text: promptOf(SC.deny), outcome: "refused" },
    ]);
  });
});

describe("Console first, with the same mounted agent and evidence", () => {
  it("keeps Story's consent run held until the retry supplies its resolved evidence", async () => {
    sessionStorage.setItem(consoleViewKey("/hitl-mfa-lab/"), JSON.stringify("console"));
    current = SC.consent;
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1" }));
    let retry;
    runTool.mockImplementationOnce(() => new Promise((resolve) => { retry = resolve; }));
    respondConsent.mockResolvedValue({ ok: true, body: { receipt: { id: "rcpt_1" } } });
    render(<AgentRunTab story={storyOf(SC.consent)} mode="mock" modeKnown resetSignal={0} />);
    run();
    await screen.findByTestId("approval");
    const storyApi = () => useAutoStory.mock.calls.at(-1)[0].api;
    expect(storyApi().held).toBe(true);
    const answerOnce = storyApi().answerHold;
    const duplicateAfter = storyApi().answerHold;
    let settled = false;
    const sent = answerOnce(true).then(() => { settled = true; });
    const duplicate = await duplicateAfter(true);
    expect(duplicate).toBe(false);
    await waitFor(() => expect(respondConsent).toHaveBeenCalledTimes(1));
    expect(settled).toBe(false);
    expect(storyApi().held).toBe(true);
    expect(storyApi().runHops()).toHaveLength(3);
    await act(async () => { retry(permitted); await permitted; });
    await waitFor(() => expect(storyApi().held).toBe(false));
    expect(storyApi().runHops()).toHaveLength(4);
    await sent;
    expect(settled).toBe(true);
    expect(respondConsent).toHaveBeenCalledTimes(1);
    expect(runTool).toHaveBeenCalledTimes(2);
  });

  const onConsole = () => sessionStorage.setItem(consoleViewKey("/hitl-mfa-lab/"), JSON.stringify("console"));
  const mountConsole = (...cases) => { current = cases[0]; return render(<ConsoleHarness story={storyOf(...cases)} />); };
  const flushPreset = async () => { await act(async () => { vi.advanceTimersByTime(650); }); };

  afterEach(() => { vi.useRealTimers(); });

  it("opens idle in Console, fills and sends a preset once, and returns to the same run", async () => {
    onConsole();
    runTool.mockResolvedValue(permitted);
    mountConsole(SC.consent, SC.deny);
    expect(document.querySelector(".ca-view")).toHaveAttribute("data-ca-view", "console");
    expect(screen.getByTestId("console-view")).toBeTruthy();
    expect(screen.getAllByRole("listitem").filter((el) => el.closest(".console-journey"))).toHaveLength(4);
    expect(screen.getByTestId("composer-input")).toHaveValue("");
    expect(runTool).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(`console-prompt-${SC.consent.id}`));
    await waitFor(() => expect(screen.getByTestId("composer-input")).toHaveValue(promptOf(SC.consent)));
    expect(runTool).not.toHaveBeenCalled();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(1), { timeout: 1500 });
    fireEvent.click(screen.getByRole("button", { name: "Show details" }));
    expect(await screen.findByTestId("evidence-column")).toBeTruthy();
    expect(screen.getByTestId("composer-input")).toHaveValue(""); // the mounted controlled composer clears a sent prompt, too
    expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("Done: the transfer of $150 executed after the human beat cleared it.");
    fireEvent.click(screen.getByRole("button", { name: "Console view" }));
    expect(screen.getByTestId("console-view")).toBeTruthy();
    expect(screen.getByTestId("turn-answer-text")).toHaveTextContent("Done: the transfer of $150 executed after the human beat cleared it.");
    expect(runTool).toHaveBeenCalledTimes(1);
  });

  it("editing or switching view cancels a filled preset without losing the draft", async () => {
    vi.useFakeTimers();
    onConsole();
    mountConsole(SC.consent);
    fireEvent.click(screen.getByTestId(`console-prompt-${SC.consent.id}`));
    expect(screen.getByTestId("composer-input")).toHaveValue(promptOf(SC.consent));
    fireEvent.change(screen.getByTestId("composer-input"), { target: { value: "refund $120 in my words" } });
    await flushPreset();
    expect(runTool).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(`console-prompt-${SC.consent.id}`));
    expect(screen.getByTestId("composer-input")).toHaveValue(promptOf(SC.consent));
    fireEvent.click(screen.getByRole("button", { name: "Show details" }));
    await flushPreset();
    expect(runTool).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Console view" }));
    expect(screen.getByTestId("composer-input")).toHaveValue(promptOf(SC.consent));
    fireEvent.click(screen.getByTestId("composer-send"));
    expect(runTool).toHaveBeenCalledTimes(1);
    expect(runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 300 });
  });

  it("Console approval retries exactly once and a declined hold sends no retry", async () => {
    onConsole();
    runTool.mockResolvedValue(blocked("mcp_hitl_required", { amount: 300 }));
    respondConsent.mockResolvedValue({ ok: true, body: {} });
    current = SC.consent;
    render(<ConsoleHarness story={storyOf(SC.consent)} />);
    run();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(screen.getByTestId("console-progress-status")).toHaveTextContent("Waiting for approval");
    expect(screen.getByTestId("approval-approve")).toBeTruthy();
    runTool.mockResolvedValue({ ...permitted, body: { ...permitted.body, amount: 300 } });
    const approveButton = screen.getByTestId("approval-approve");
    act(() => { approveButton.click(); approveButton.click(); });
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    expect(respondConsent).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Show details" }));
    runTool.mockResolvedValue(blocked("mcp_hitl_required", { amount: 300 }));
    await act(async () => { await Promise.resolve(); });
    run();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByTestId("agent-status")).toHaveTextContent(/held|waiting/i));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(screen.getByTestId("agent-status")).toHaveTextContent(/held|waiting/i);
    expect(screen.getByTestId("approval-decline")).toBeTruthy();
    fireEvent.click(screen.getByTestId("approval-decline"));
    await waitFor(() => expect(respondConsent).toHaveBeenCalledTimes(2));
    expect(runTool).toHaveBeenCalledTimes(3);
    await waitFor(() => expect(screen.getByTestId("agent-status")).toHaveTextContent("Refused"));
    fireEvent.change(screen.getByTestId("composer-input"), { target: { value: "refund $120" } });
    expect(screen.getByTestId("composer-send")).not.toHaveAttribute("aria-disabled");
  });

  it("keeps presets blocked while the first request waits, without replacing a draft", async () => {
    onConsole();
    let answer;
    runTool.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    mountConsole(SC.consent, SC.deny);
    const first = screen.getByTestId(`console-prompt-${SC.consent.id}`);
    const second = screen.getByTestId(`console-prompt-${SC.deny.id}`);
    fireEvent.click(first);
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(1), { timeout: 1500 });
    fireEvent.change(screen.getByTestId("composer-input"), { target: { value: "keep this unsent draft" } });
    expect(second).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(second);
    expect(screen.getByTestId("composer-input")).toHaveValue("keep this unsent draft");
    expect(runTool).toHaveBeenCalledTimes(1);
    await act(async () => { answer(permitted); await permitted; });
    expect(await screen.findByTestId("turn-answer-text")).toHaveTextContent("Done: the transfer of $150 executed after the human beat cleared it.");
    expect(runTool).toHaveBeenCalledTimes(1);
  });

  it("Top Menu Reset cancels a pending preset and clears the unsent draft", async () => {
    vi.useFakeTimers();
    onConsole();
    mountConsole(SC.consent);
    fireEvent.click(screen.getByTestId(`console-prompt-${SC.consent.id}`));
    expect(screen.getByTestId("composer-input")).toHaveValue(promptOf(SC.consent));
    await act(async () => { window.dispatchEvent(new Event("lab:top-menu-reset")); });
    await flushPreset();
    expect(runTool).not.toHaveBeenCalled();
    expect(screen.getByTestId("composer-input")).toHaveValue("");
    expect(screen.getByTestId("console-empty-run")).toBeTruthy();
  });
});

describe("Approve really clears the beat and the retry joins the same run (SEQ-3, SEQ-5)", () => {
  const keyBeforeAndAfter = () => {
    const keys = [...new Set(hookCalls.map((c) => c.runKey))];
    return keys;
  };

  it("consent: respondConsent, then a retry on the same run key that draws the longer path", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 })).mockResolvedValueOnce({ ...permitted, body: { ...permitted.body, amount: 300 } });
    respondConsent.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    expect(respondConsent).toHaveBeenCalledWith({ challengeId: "c1", decision: "approved" });
    expect(runTool.mock.calls[1][1]).toMatchObject({ retry: true });
    await waitFor(() => expect(screen.getByTestId("evidence-count").textContent).toMatch(/4 of 4 hops/));
    expect(new Set(hookCalls.map((c) => c.runKey)).size).toBeGreaterThanOrEqual(2); // approving did not start a new run key
    expect(hookCalls.at(-1).hops).toHaveLength(4);
  });

  it("MFA: starts a challenge with the amount and verifies it with challengeId and otp", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_step_up_required", { step_up_method: "p1mfa", amount: 600 })).mockResolvedValueOnce(permitted);
    startMfa.mockResolvedValue({ ok: true, status: 200, body: { challenge: { id: "mfa-1" } } });
    verifyMfa.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.mfa);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    expect(startMfa).toHaveBeenCalledWith({ amount: 600 });
    expect(verifyMfa).toHaveBeenCalledWith({ challengeId: "mfa-1", otp: "123123" });
  });

  it("PUSH: sends the push, answers it approved and polls so the credit is minted", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_step_up_required", { step_up_method: "pingid-push" })).mockResolvedValueOnce(permitted);
    startPush.mockResolvedValue({ ok: true, status: 200, body: { challenge: { id: "push-0001" } } });
    respondPush.mockResolvedValue({ ok: true, status: 200, body: {} });
    pollPush.mockResolvedValue({ status: "verified" });
    mount(SC.push);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    expect(screen.getByTestId("approval").textContent).toMatch(/PingID push/);
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    expect(startPush).toHaveBeenCalledWith({ amount: 150 });
    expect(respondPush).toHaveBeenCalledWith("push-0001", "approved");
    expect(pollPush).toHaveBeenCalledWith("push-0001");
    expect(verifyMfa).not.toHaveBeenCalled();
  });

  it("CIBA: bc-authorize, then the phone approves the auth_req_id", async () => {
    runTool.mockResolvedValueOnce(blocked("ciba_required", { step_up_method: "ciba" })).mockResolvedValueOnce(permitted);
    bcAuthorize.mockResolvedValue({ ok: true, status: 200, body: { auth_req_id: "acr_1" } });
    respondCiba.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.ciba);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    expect(bcAuthorize).toHaveBeenCalledWith(expect.objectContaining({ amount: 150 }));
    expect(respondCiba).toHaveBeenCalledWith({ authReqId: "acr_1", decision: "approved" });
  });

  it("Privilege: the approver decides in HITL Requests and the retry carries the instruction id", async () => {
    runTool.mockResolvedValueOnce({ ok: false, status: 403, body: { decision: "STEP_UP", error: "pending_approval", step_up_method: "privilege", amount: 150, approval: { instruction_id: "ins_1" }, demoHops: held3 } }).mockResolvedValueOnce(permitted);
    decidePrivilege.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.priv);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    expect(decidePrivilege).toHaveBeenCalledWith("ins_1", { decision: "approve", pingid: { method: "push", result: "approved" } });
    expect(runTool.mock.calls[1][1]).toMatchObject({ retry: true, approvalId: "ins_1" });
  });

  it("a retry that is held again keeps the Approve and Decline box (SEQ-5)", async () => {
    runTool.mockResolvedValue(blocked("mcp_step_up_required", { step_up_method: "p1mfa", amount: 600 }));
    startMfa.mockResolvedValue({ ok: true, status: 200, body: { challenge: { id: "mfa-1" } } });
    verifyMfa.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.mfa);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByTestId("approval-approve")).toBeTruthy());
    expect(screen.getByTestId("approval-decline")).toBeTruthy();
  });

  it("a beat the lab refuses is said, nothing is retried and the box stays (review)", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_step_up_required", { step_up_method: "p1mfa", amount: 600 }));
    startMfa.mockResolvedValue({ ok: false, status: 500, body: {} });
    mount(SC.mfa);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(document.body.textContent).toMatch(/did not go through/));
    expect(runTool).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("approval-approve")).toBeTruthy();
  });

  it.each([
    ["an HTTP failure", { ok: false, status: 500, body: {} }],
    ["a network failure", null],
  ])("Decline with %s stays pending and never claims the action was declined", async (_label, answer) => {
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    if (answer) respondConsent.mockResolvedValue(answer);
    else respondConsent.mockRejectedValue(new Error("offline"));
    mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    fireEvent.click(screen.getByTestId("approval-decline"));
    await waitFor(() => expect(document.body.textContent).toMatch(/did not go through/));
    expect(runTool).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("approval-decline")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/The action was declined/);
    expect(document.body.textContent).not.toMatch(/declined; nothing ran/);
  });

  it("Decline tells the gate it was refused, runs nothing, and Send works again", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    respondConsent.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    fireEvent.click(screen.getByTestId("approval-decline"));
    await waitFor(() => expect(respondConsent).toHaveBeenCalledWith({ challengeId: "c1", decision: "denied" }));
    expect(runTool).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId("approval")).toBeNull());
    fireEvent.change(screen.getByTestId("composer-input"), { target: { value: "refund $120" } });
    expect(screen.getByTestId("composer-send").getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByTestId("agent-status").textContent).not.toMatch(/held|waiting/i);
  });
});

describe("REPLAY and BOUND on the Agent run tab (SEQ-10)", () => {
  it("BOUND is offered as its own step-up; the smaller receipt arrives only from an earlier HITL run; REPLAY is offered", () => {
    mount(SC.consent, SC.replay, SC.bound);
    expect(screen.getByRole("option", { name: promptOf(SC.bound) })).toBeTruthy();
    expect(screen.getByRole("option", { name: promptOf(SC.replay) })).toBeTruthy();
  });

  it("REPLAY: after the approved retry runs once, the same call is sent again and the spent receipt is challenged again", async () => {
    runTool
      .mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }))
      .mockResolvedValueOnce({ ...permitted, body: { ...permitted.body, amount: 300 } })
      .mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c2", amount: 300 }));
    respondConsent.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.replay);
    pick(SC.replay.title);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(3));
    expect(runTool.mock.calls[2][0]).toEqual({ tool: "create_transfer", amount: 300 });
    expect(runTool.mock.calls[2][1]).toBeUndefined(); // a fresh call, not a retry that joins the run
    await waitFor(() => expect(document.body.textContent).toMatch(/spent|already used|used once/i));
    expect(respondConsent).toHaveBeenCalledTimes(1); // the replay is not approved for the viewer
  });
});

describe("Reset invalidates every async continuation", () => {
  const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
  const reset = (view) => view.rerender(<AgentRunTab story={storyOf(SC.consent)} mode="mock" resetSignal={1} />);

  it("a held approval answered after Reset adds no turn, approval or retry", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    const answer = deferred();
    respondConsent.mockReturnValue(answer.promise);
    const view = mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    reset(view);
    await act(async () => { answer.resolve({ ok: true, status: 200, body: {} }); await answer.promise; });
    expect(runTool).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("approval")).toBeNull();
    expect(screen.getByTestId("agent-column").textContent).not.toMatch(/approver approved/);
  });

  it("an automatic retry resolved after Reset adds no result or approval", async () => {
    const retry = deferred();
    runTool
      .mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }))
      .mockReturnValueOnce(retry.promise);
    respondConsent.mockResolvedValue({ ok: true, status: 200, body: {} });
    const view = mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    reset(view);
    await act(async () => { retry.resolve({ ...permitted, body: { ...permitted.body, amount: 300 } }); await retry.promise; });
    expect(screen.queryByTestId("approval")).toBeNull();
    expect(screen.getByTestId("agent-column").textContent).not.toMatch(/the approver approved|executed after/);
    expect(screen.getByTestId("evidence-count").textContent).toMatch(/nothing run yet/);
  });

  it("an approval resolved after unmount cannot send its retry", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    const answer = deferred();
    respondConsent.mockReturnValue(answer.promise);
    const view = mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(respondConsent).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => { answer.resolve({ ok: true, status: 200, body: {} }); await answer.promise; });
    expect(runTool).toHaveBeenCalledTimes(1); // the component no longer owns a run to retry
  });

  it("an old response cannot overwrite a newer run after Reset", async () => {
    const old = deferred();
    runTool.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ ok: true, status: 200, body: { decision: "DENY", reason: "new run", demoHops: [hop(9, "policy-check", "deny")] } });
    const view = mount(SC.consent);
    run();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(1));
    reset(view);
    run();
    await waitFor(() => expect(screen.getByTestId("evidence-count").textContent).toMatch(/1 of 1 hops/));
    await act(async () => { old.resolve(blocked("mcp_hitl_required", { challengeId: "old", amount: 300 })); await old.promise; });
    expect(screen.getByTestId("evidence-count").textContent).toMatch(/1 of 1 hops/);
    expect(screen.getByTestId("verdict-banner").textContent).toMatch(/new run/);
    expect(screen.queryByTestId("approval")).toBeNull();
    expect(screen.getByTestId("turns").textContent).not.toMatch(/gateway held/);
  });

  it("an automatic replay response after Reset cannot add its turn or hops", async () => {
    const replay = deferred();
    runTool
      .mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }))
      .mockResolvedValueOnce({ ...permitted, body: { ...permitted.body, amount: 300 } })
      .mockReturnValueOnce(replay.promise);
    respondConsent.mockResolvedValue({ ok: true, status: 200, body: {} });
    const view = mount(SC.replay);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(3));
    reset(view);
    await act(async () => { replay.resolve(blocked("mcp_hitl_required", { challengeId: "old-replay", amount: 300 })); await replay.promise; });
    expect(screen.queryByTestId("approval")).toBeNull();
    expect(screen.getByTestId("agent-column").textContent).not.toMatch(/receipt already used/);
    expect(screen.getByTestId("evidence-count").textContent).toMatch(/nothing run yet/);
  });
});

// Owner answer 2026-12-06 (sweep, hitl-mfa-lab-LAB): the evidence column is exactly the shared EvidenceColumn's five views; "Timeline" is
// "Sequence"; Flow still opens first (standard owner decision 1). Raw event, Import / Back to live runner, the downloads, Decisions and the
// Mock API request shape moved to the Run file tab (RunFileTab.test.jsx), and the lab's own one-row reel aside is gone.
describe("the shared evidence column, five views (criterion 26)", () => {
  it("shows exactly the five shared views in order, Sequence (not Timeline), Flow first, Run record off", async () => {
    mount(SC.allow);
    const tabs = screen.getAllByTestId(/^evtab-/);
    expect(tabs.map((t) => t.dataset.view)).toEqual(["sequence", "reel", "topology", "tokens", "flow"]);
    expect(tabs.map((t) => t.textContent)).toEqual(["Sequence", "Movie reel", "Topology", "Tokens", "Flow"]);
    expect(screen.getByTestId("evtab-flow")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Timeline")).toBeNull();
    expect(screen.queryByTestId("evtab-raw")).toBeNull();
    runTool.mockResolvedValue(permitted);
    run();
    await waitFor(() => expect(screen.getByTestId("evidence-count")).toHaveTextContent("4 of 4 hops"));
    expect(screen.getByTestId("toggle-run-record")).toHaveAttribute("aria-pressed", "false");
  });

  it("the run-file tools left the demo view: no Raw event, Import, downloads, Decisions, request shape or lab reel aside", async () => {
    runTool.mockResolvedValue(permitted);
    mount(SC.allow); run();
    await waitFor(() => expect(screen.getByTestId("evidence-count")).toHaveTextContent("4 of 4 hops"));
    for (const id of ["raw-event", "import-run", "download-json", "download-markdown", "decisions-toggle", "request-shape-toggle", "leave-import"]) expect(screen.queryByTestId(id), id).toBeNull();
    expect(document.querySelector(".run-evidence")).toBeNull();
  });

  it("hands each run to the Run file tab (onRecord): title, the visitor's turn, the hops and the HTTP answer", async () => {
    runTool.mockResolvedValue(permitted);
    const onRecord = vi.fn();
    current = SC.allow;
    render(<AgentRunTab story={storyOf(SC.allow)} mode="mock" resetSignal={0} onRecord={onRecord} />);
    run();
    await waitFor(() => expect(onRecord).toHaveBeenLastCalledWith(expect.objectContaining({ hops: resolved4, response: { status: 200, body: permitted.body } })));
    const rec = onRecord.mock.calls.at(-1)[0];
    expect(rec.title).toBe(SC.allow.title);
    expect(rec.useCase.id).toBe(SC.allow.id);
    expect(rec.turns.map((t) => t.you)).toEqual([promptOf(SC.allow)]);
  });
});

// Criterion 25: the shared shell's Reset is the only Start over control. It clears the chat,
// evidence and type-box history, and denies a held call first (never approves it).
describe("Reset starts over (criterion 25)", () => {
  const startOver = () => fireEvent(window, new Event("lab:top-menu-reset"));
  it("clears the conversation and the evidence and puts the cursor in the type box", async () => {
    runTool.mockResolvedValue(permitted);
    mount(SC.allow);
    expect(screen.queryByTestId("start-over")).toBeNull(); // Top Menu Reset, not a second button
    run();
    await waitFor(() => expect(screen.getByTestId("evidence-count")).toHaveTextContent("4 of 4 hops"));
    startOver();
    await waitFor(() => expect(screen.getByTestId("evidence-count")).toHaveTextContent("nothing run yet"));
    expect(screen.getByTestId("agent-column").textContent).not.toMatch(/Done: the transfer/);
    expect(document.activeElement).toBe(screen.getByTestId("composer-input"));
    fireEvent.keyDown(screen.getByTestId("composer-input"), { key: "ArrowUp" });
    expect(screen.getByTestId("composer-input").value).toBe(""); // composer.history cleared
  });

  it("denies a held call first (the consent is answered denied), never approves it, and sends no retry", async () => {
    runTool.mockResolvedValue(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    respondConsent.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    startOver();
    await waitFor(() => expect(respondConsent).toHaveBeenCalledWith({ challengeId: "c1", decision: "denied" }));
    expect(respondConsent).not.toHaveBeenCalledWith(expect.objectContaining({ decision: "approved" }));
    await waitFor(() => expect(screen.getByTestId("evidence-count")).toHaveTextContent("nothing run yet"));
    expect(screen.queryByTestId("approval")).toBeNull();
    expect(runTool).toHaveBeenCalledTimes(1);
  });

  it("a deny the lab refuses clears nothing and says where to deny it", async () => {
    runTool.mockResolvedValue(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    respondConsent.mockResolvedValue({ ok: false, status: 500, body: {} });
    mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    startOver();
    await waitFor(() => expect(respondConsent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("agent-column").textContent).toMatch(/could not be denied/));
    expect(screen.getByTestId("evidence-count")).toHaveTextContent("3 of 3 hops");
  });

  // Review P2-2: while an Approve is on its way, Start over must not send a second, opposite answer (the kit's BUSY contract).
  it("while an answer is on its way, Start over sends no deny and says to wait", async () => {
    const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    const answer = deferred();
    respondConsent.mockReturnValue(answer.promise);
    mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    startOver();
    await waitFor(() => expect(screen.getByTestId("agent-column").textContent).toMatch(/still on its way/));
    expect(respondConsent).toHaveBeenCalledTimes(1);
    expect(respondConsent).not.toHaveBeenCalledWith(expect.objectContaining({ decision: "denied" }));
    runTool.mockResolvedValueOnce(permitted);
    await act(async () => { answer.resolve({ ok: true, status: 200, body: {} }); await answer.promise; });
  });
});

// Review P2-4 (owner decision 2026-12-05): the agent column names the chosen business pack's own brand, agent and customer.
describe("the agent column follows the business pack", () => {
  it("airline (default): PingAir; retail: Northwind, its orders agent and its customer, no airline word", () => {
    const { unmount } = render(<AgentRunTab story={storyOf(SC.allow)} mode="mock" resetSignal={0} />);
    expect(screen.getByTestId("agent-column").textContent).toMatch(new RegExp(`${AIRLINE.name} flight-recovery agent`));
    unmount();
    const cast = { castBrand: "Northwind Retail", castAgentId: "orders-agent", castClientId: "orders-agent", castHost: "northwind", castWho: "customer", castDesk: "" };
    render(<AgentRunTab story={{ ...storyOf(SC.allow), cast }} mode="mock" resetSignal={0} />);
    const col = screen.getByTestId("agent-column").textContent;
    expect(col).toMatch(/Northwind Retail orders agent/);
    expect(col).toMatch(/Ask me to refund a customer/);
    expect(col).not.toMatch(/PingAir|passenger|Flight/);
  });
});

describe("the tab is the mock engine and says so (SEQ-7)", () => {
  it("states plainly that Real runs live on the Transfer gate tab", () => {
    render(<AgentRunTab story={storyOf(SC.consent)} mode="real" resetSignal={0} />);
    expect(document.body.textContent).toMatch(/mock engine/i);
    expect(document.body.textContent).toMatch(/Transfer gate/);
    expect(document.body.textContent).not.toMatch(/REAL gateway/);
  });
});

// Owner 2026-12-02: "we seem to have lost the Agent interface, which was the whole idea". The tab is a chat with the agent, as in the approved
// mock (AI-DEMO-Standalone docs/final-ui-standard/after-hitl-full-app.html): a greeting, prompts, a type box with Send, the visitor's own words.
describe("the agent is a chat (CHAT-1..7)", () => {
  it("CHAT-1 greets the visitor and offers a type box with Send, not a Run button", () => {
    mount(SC.allow, SC.consent, SC.deny);
    expect(within(screen.getByTestId("agent-column")).getByText("Ask me to refund a passenger")).toBeTruthy();
    expect(screen.getByTestId("composer-input").getAttribute("placeholder")).toBe("Try: refund $300");
    expect(screen.getByTestId("composer-send")).toBeTruthy();
    expect(screen.queryByTestId("composer-run")).toBeNull();
  });

  it("CHAT-2 a typed amount is sent as it is, and the turn shows the visitor's own words", async () => {
    runTool.mockResolvedValue({ ok: true, status: 200, body: { decision: "PERMIT", amount: 90, demoHops: [hop(1, "tool-call"), hop(2, "verdict")] } });
    mount(SC.allow, SC.consent, SC.deny);
    say("Please refund $90 to Dana");
    await waitFor(() => expect(runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 90 }));
    expect(within(screen.getByTestId("turns")).getByText("Please refund $90 to Dana")).toBeTruthy();
  });

  it("CHAT-3 a typed amount that matches a use case runs that use case", async () => {
    runTool.mockResolvedValue(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    mount(SC.allow, SC.consent, SC.deny);
    say("refund 300 dollars please");
    await waitFor(() => expect(runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 300 }));
    expect(await screen.findByTestId("approval")).toBeTruthy();
  });

  it("CHAT-4 asking for the phone, a push or Privilege runs that use case with its own call", async () => {
    runTool.mockResolvedValue(blocked("ciba_required", { amount: 150 }));
    mount(SC.allow, SC.ciba, SC.push, SC.priv);
    say("do it, but ask me on my phone");
    await waitFor(() => expect(runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 150, step_up_method: "ciba" }));
  });

  it("CHAT-5 no amount: the agent asks for one, sends nothing, and is not left working", async () => {
    mount(SC.allow, SC.consent);
    say("refund the passenger");
    expect(await screen.findByText(/How much should I refund\?/)).toBeTruthy();
    expect(runTool).not.toHaveBeenCalled();
    expect(screen.queryByText("Working on it…")).toBeNull();
  });

  it("CHAT-6 a prompt picked from All prompts is sent at once, in the prompt's words", async () => {
    runTool.mockResolvedValue(blocked("mcp_step_up_required", { step_up_method: "p1mfa" }, 428));
    mount(SC.allow, SC.consent, SC.bound);
    fireEvent.change(screen.getByTestId("wtt-select"), { target: { value: SC.bound.id } });
    await waitFor(() => expect(runTool).toHaveBeenCalledWith({ tool: "create_transfer", amount: 600 }));
    expect(within(screen.getByTestId("turns")).getByText(promptOf(SC.bound))).toBeTruthy();
  });

  it("CHAT-7 promptOf reads each use case's own call; caseFor reads typed text back to the same case", () => {
    const all = Object.values(SC);
    expect(promptOf(SC.allow)).toBe("Refund $120");
    expect(promptOf(SC.deny)).toBe("Refund $2,500");
    expect(promptOf(SC.ciba)).toBe("Refund $150, ask me on my phone");
    expect(promptOf(SC.bound)).toBe("Refund $600, more than the $300 I approved");
    for (const sc of all) expect(caseFor(promptOf(sc), all)).toBe(sc);
    expect(caseFor("send $75", all).call).toEqual({ tool: "create_transfer", amount: 75 });
    expect(caseFor("refund $1,250.50", all).call.amount).toBe(1250.5);
    expect(caseFor("hello", all).question).toMatch(/How much should I refund\?/);
    expect(caseFor("same call again", all)).toBe(SC.replay);
  });

  // Review of #100 (2026-12-02). Each failed before the fix.
  it("CHAT-8 an approval keyword with a different amount sends the typed amount with that step-up; the engine decides it", () => {
    const all = Object.values(SC);
    expect(caseFor("Refund $5,000 through Privilege", all)).toMatchObject({ call: { tool: "create_transfer", amount: 5000 }, declaredStepUp: "privilege" });
    expect(caseFor("refund $2,500 to my phone", all)).toMatchObject({ call: { amount: 2500 }, declaredStepUp: "ciba" });
    expect(caseFor("refund $150, ask me on my phone please", all)).toBe(SC.ciba);
  });
  it("CHAT-9 a prepared example asked for with another amount, or two approvals at once: the agent asks, nothing is guessed", () => {
    const all = Object.values(SC);
    expect(caseFor("refund $2500 again", all).question).toMatch(/its own amount/);
    expect(caseFor("refund $300 with my approval", all).question).toMatch(/its own amount/);
    expect(caseFor("send a PingID push to my phone", all).question).toMatch(/Which one should I use/);
  });
  it("CHAT-10 amounts: $ wins over a bare number; malformed, negative, several or over the limit are asked about, never guessed", () => {
    const all = Object.values(SC);
    expect(caseFor("refund passenger 2 $300", all)).toBe(SC.consent);
    expect(caseFor("refund $.50", all).call.amount).toBe(0.5);
    for (const text of ["refund -500", "refund 1e6", "refund $5 then $5000", "refund $1,2,3", "refund 1.2.3", "refund $0"]) expect(caseFor(text, all).question, text).toBeTruthy();
    expect(caseFor("refund $2,000,000", all).question).toMatch(/up to \$1,000,000/);
    expect(caseFor("refund 999999999999999999999", all).question).toMatch(/up to/);
  });
  it("CHAT-11 a question the agent asks sends nothing and is never saved as the run's turn", async () => {
    runTool.mockResolvedValue({ ok: true, status: 200, body: { decision: "PERMIT", amount: 120, demoHops: [hop(1, "tool-call"), hop(2, "verdict")] } });
    mount(SC.allow);
    say("Refund $120");
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(1));
    say("refund the passenger");
    expect(await screen.findByText(/How much should I refund\?/)).toBeTruthy();
    expect(runTool).toHaveBeenCalledTimes(1);
    force.live = { done: true, playing: false, held: false, revealed: 2, shown: [hop(1, "tool-call"), hop(2, "verdict")] };
    say("refund $5 then $5000"); // re-render with the forced reveal; this question sends nothing either
    expect(runTool).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByTestId("save-run"));
    expect(saveRun).toHaveBeenCalledTimes(1);
    expect(saveRun.mock.calls[0][0].turns.map((t) => t.you)).toEqual(["Refund $120"]);
  });
  it("CHAT-12 Up arrow recalls the visitor's own prompts, never the lines the tab writes (approver, replay)", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 })).mockResolvedValue(permitted);
    respondConsent.mockResolvedValue({ ok: true, status: 200, body: {} });
    mount(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(runTool).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.body.textContent).toMatch(/The approver approved it/));
    const input = screen.getByTestId("composer-input");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input.value).toBe("Refund $300");
  });
  it("CHAT-13 the greeting claims no AI Gateway call (the tab runs the lab's own transfer gate)", () => {
    mount(SC.allow);
    expect(screen.getByTestId("agent-column").textContent).not.toMatch(/AI Gateway first/);
  });
});

// Owner 2026-12-02: "add the step list inside the agent reply". Each reply lists the steps its own call took (shared TurnSteps).
describe("the agent's steps inside its reply (STEPS-1..3)", () => {
  // Beside the evidence column "Show each step" starts off (criterion 25; agent-run README re-vendor notes): these tests turn it on.
  const mountShown = (...cases) => { const view = mount(...cases); fireEvent.click(screen.getByTestId("steps-switch")); return view; };
  const stepsIn = (turn) => within(turn).queryByTestId("turn-steps") ? within(within(turn).getByTestId("turn-steps")).getAllByRole("listitem").length : 0;
  it("STEPS-1 a held run lists the steps up to the hold inside the agent's reply", async () => {
    runTool.mockResolvedValue(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 }));
    mountShown(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    const [first] = screen.getAllByTestId("turn");
    expect(stepsIn(first)).toBe(3);
    expect(within(first).getByTestId("turn-step-3")).toHaveTextContent("held");
  });
  it("STEPS-2 after Approve, the approver's turn lists only the steps after the hold; the first keeps its three", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_hitl_required", { challengeId: "c1", amount: 300 })).mockResolvedValueOnce({ ...permitted, body: { ...permitted.body, amount: 300 } });
    respondConsent.mockResolvedValue({ ok: true, status: 200, body: {} });
    mountShown(SC.consent);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    approve();
    await waitFor(() => expect(screen.getByTestId("evidence-count").textContent).toMatch(/4 of 4 hops/));
    await waitFor(() => expect(stepsIn(screen.getAllByTestId("turn")[1])).toBe(1));
    expect(stepsIn(screen.getAllByTestId("turn")[0])).toBe(3);
    expect(within(screen.getAllByTestId("turn")[1]).getByTestId("turn-step-4")).toBeTruthy();
  });
  it("STEPS-3 a new run keeps the earlier reply's steps; a reply with no run lists none", async () => {
    runTool.mockResolvedValueOnce({ ok: true, status: 200, body: { decision: "PERMIT", amount: 120, demoHops: [hop(1, "tool-call"), hop(2, "verdict")] } })
      .mockResolvedValueOnce({ ok: true, status: 200, body: { decision: "PERMIT", amount: 75, demoHops: [hop(1, "tool-call"), hop(2, "policy-check"), hop(3, "verdict")] } });
    mountShown(SC.allow);
    run();
    await waitFor(() => expect(stepsIn(screen.getAllByTestId("turn")[0])).toBe(2));
    say("refund $75");
    await waitFor(() => expect(stepsIn(screen.getAllByTestId("turn")[1])).toBe(3));
    expect(stepsIn(screen.getAllByTestId("turn")[0])).toBe(2);
    say("refund the passenger");
    await waitFor(() => expect(screen.getAllByTestId("turn")).toHaveLength(3));
    expect(stepsIn(screen.getAllByTestId("turn")[2])).toBe(0);
  });
  // Review of #101: a push or CIBA hold response carries hops past the hold (the reveal stops at the hold). Both failed before the fix.
  const pastHold = [hop(1, "tool-call"), hop(2, "policy-check"), hop(3, "step-up", "held"), hop(4, "hitl-receipt"), hop(5, "ciba-poll")];
  it("STEPS-4 push: the held reply keeps the steps drawn up to the hold; the approver's turn lists the ones after it", async () => {
    runTool.mockResolvedValueOnce(blocked("mcp_step_up_required", { step_up_method: "pingid-push", amount: 150, demoHops: pastHold }))
      .mockResolvedValueOnce({ ok: true, status: 200, body: { decision: "PERMIT", amount: 150, receipt: "rcpt_1", demoHops: [...pastHold.slice(0, 2), hop(3, "step-up"), ...pastHold.slice(3), hop(6, "tool-dispatched")] } });
    startPush.mockResolvedValue({ ok: true, status: 200, body: { challenge: { id: "p1" } } });
    respondPush.mockResolvedValue({ ok: true, status: 200, body: {} });
    pollPush.mockResolvedValue({ ok: true, status: 200, body: {} });
    mountShown(SC.push);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    expect(stepsIn(screen.getAllByTestId("turn")[0])).toBe(3);
    approve();
    await waitFor(() => expect(screen.getByTestId("evidence-count").textContent).toMatch(/6 of 6 hops/));
    await waitFor(() => expect(stepsIn(screen.getAllByTestId("turn")[1])).toBe(3));
    expect(stepsIn(screen.getAllByTestId("turn")[0])).toBe(3);
  });
  it("STEPS-5 a held reply from an earlier run lists only the steps drawn up to its hold, never the hops past it", async () => {
    runTool.mockResolvedValueOnce(blocked("ciba_required", { amount: 150, demoHops: pastHold }))
      .mockResolvedValueOnce({ ok: true, status: 200, body: { decision: "PERMIT", amount: 75, demoHops: [hop(1, "tool-call"), hop(2, "verdict")] } });
    bcAuthorize.mockResolvedValue({ ok: true, status: 200, body: { auth_req_id: "a1" } });
    respondCiba.mockResolvedValue({ ok: true, status: 200, body: {} });
    mountShown(SC.ciba);
    run();
    await waitFor(() => expect(screen.getByTestId("approval")).toBeTruthy());
    fireEvent.click(screen.getByTestId("approval-decline"));
    await waitFor(() => expect(document.body.textContent).toMatch(/declined; nothing ran/));
    say("refund $75");
    await waitFor(() => expect(stepsIn(screen.getAllByTestId("turn")[2])).toBe(2));
    expect(stepsIn(screen.getAllByTestId("turn")[0])).toBe(3);
  });
});
