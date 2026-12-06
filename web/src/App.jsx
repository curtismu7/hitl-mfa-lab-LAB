import { useCallback, useEffect, useState, lazy, Suspense } from "react";
import { cookieLabMismatch, fixCookie } from "./labCookie";
import PolicyGate from "./components/PolicyGate";
import DiagramTab from "./components/DiagramTab";
import TalkTrack from "./components/TalkTrack";
import AgentRunTab from "./AgentRunTab";
import HelpDialog from "./help-dialog/HelpDialog";
import { HELP_SECTIONS } from "./helpContent";
import "./components/VerifyMark.css";
import VerifyMark from "./components/VerifyMark.jsx";
import TopMenu, { applyFontSize } from "./top-menu/TopMenu";
import { readShellPrefs, saveShellPref } from "./shellPrefs";
import ReturnLink from "./return-link/ReturnLink.jsx";
import ModeModal from "./mode-modal/ModeModal.jsx";
import StoryToggle, { readView, storyKey } from "./story/StoryToggle.jsx";
import { StoryBoundary } from "./StoryBoundary.jsx";
import { readReturnContext } from "./return-link/returnTargets.js";
import { scenarioFor, verticalFor } from "./handoffMap";
import { getJson, resetWorkspace, setMode } from "./api";

// Story mode is loaded only when the viewer switches it on, so the page in Demo mode does not pay for it.
const StoryRoot = lazy(() => import("./StoryRoot.jsx"));
export const STORY_PREFIX = "hmlab";

export const TABS = [
  { id: "agent", label: "Agent run" },
  { id: "gate", label: "Transfer gate" },
  { id: "diagram", label: "Diagram" },
  { id: "talk", label: "Talk track" },
];
// The mode modal (shared mode-modal) says MOCK or REAL. Until /api/info answers (or if it fails) it shows nothing (mode null), so there is no "unknown" line.
const TAIL = "Nothing here calls a real gateway, identity provider or tenant.";
// Local Mock only: the MFA step-up asks real PingID for its code whenever a PingOne worker is set in the lab's .env (PolicyGate checks /api/mfa/real-otp/status in any mode).
const TAIL_LOCAL = "Nothing here calls a real gateway, identity provider or tenant, except the MFA step-up when a PingOne worker is set in this lab's .env.";
const REAL_HINT = "Real is owner-run: it needs HMLAB_REAL_URL, HMLAB_REAL_AGENT_KEY and HMLAB_REAL_TOOL in this lab's .env. In Real mode every scenario calls your real gateway with its own amount; the human beats stay simulated.";
const MOCK_PARTS = "a mock transfer gate, mock MFA step-up, a mock CIBA out-of-band approval and a mock AI Gateway hold confirmed by a mock PingID";
const WORKSPACES = Object.freeze({
  airlines: "AirGuard Operations - Flight Irregularity Operations",
  retail: "AirGuard Airline · flight-recovery refunds",
  health: "AirGuard Clinics · flight-recovery refunds",
  finance: "AirGuard TravelPay · flight-recovery refunds",
});
export const LINE_LOCAL = `SIMULATED: ${MOCK_PARTS}. ${TAIL_LOCAL}`;
const LINE_HOSTED = `HOSTED SIMULATION: ${MOCK_PARTS}. ${TAIL}`;
const LINE_REAL = "Every scenario is real in Real mode: each one sends a real tools/call with its own amount to the AI Gateway configured in this lab's .env, and the gateway's own policy decides. The approval is yours, confirmed with a real PingID push. The human beats the lab shows besides the call (the OTP screen, the mock phone, the consent and CIBA panels) stay simulated, and the MFA step-up is real only when the PingOne worker is configured.";

const hashParts = () => {
  const h = window.location.hash.replace("#", "");
  const m = /^scenario-([a-z0-9-]{1,40})$/.exec(h);
  if (m) return { tab: "gate", scenario: m[1] };
  return { tab: TABS.some((t) => t.id === h) ? h : "agent", scenario: null };
};

export default function App() {
  // Opened from Customer Agent LAB: preselect the matching scenario and vertical (handoffMap.js), once, on load.
  const [handoff] = useState(() => readReturnContext(window.location.search));
  const [cookieFixed, setCookieFixed] = useState(() => { const m = cookieLabMismatch(); if (m) fixCookie(); return Boolean(m); });
  const [vertical, setVertical] = useState(() => verticalFor(handoff) || "airlines");
  const [story, setStory] = useState(null);
  const [shelf, setShelf] = useState(null);
  const [info, setInfo] = useState(undefined); // undefined = loading, null = failed
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(hashParts().tab);
  const [requested, setRequested] = useState(() => hashParts().scenario || scenarioFor(handoff));
  const [presenter, setPresenter] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [storyOn, setStoryOn] = useState(() => readView(STORY_PREFIX) === "story");
  const [shellPrefs, setShellPrefs] = useState(readShellPrefs);
  const { theme, fontSize } = shellPrefs;
  const [toggleKey, setToggleKey] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);
  const [resetMsg, setResetMsg] = useState("");

  useEffect(() => { getJson("/api/info").then(setInfo, () => setInfo(null)); }, []);
  // The proxy cookie was pointing at another lab: fixed above, reload once so every request carries it.
  useEffect(() => { if (cookieFixed) window.location.reload(); }, [cookieFixed]);
  useEffect(() => { getJson("/api/shelf").then(setShelf, () => setShelf(null)); }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; saveShellPref("theme", theme); }, [theme]);
  useEffect(() => { applyFontSize(fontSize); saveShellPref("fontSize", fontSize); }, [fontSize]);
  useEffect(() => { getJson(`/api/scenarios?vertical=${encodeURIComponent(vertical)}`).then((j) => { setStory(j); setError(null); }, (e) => setError(e.message)); }, [vertical]);
  useEffect(() => {
    const on = () => { const p = hashParts(); setTab(p.tab); setRequested(p.scenario); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const closeSheet = useCallback(() => {
    document.querySelector('[data-testid="menu-button"][aria-expanded="true"]')?.click();
  }, []);
  const select = (id) => { closeSheet(); setTab(id); setRequested(null); try { window.history.replaceState(null, "", `#${id}`); } catch { /* ignore */ } };
  useEffect(() => {
    const on = (event) => { if (event.detail?.on) closeSheet(); setStoryOn(!!event.detail?.on); };
    window.addEventListener("story:view", on);
    return () => window.removeEventListener("story:view", on);
  }, [closeSheet]);
  const pickScenario = (sid) => { try { window.history.replaceState(null, "", `#scenario-${sid}`); } catch { /* ignore */ } };

  useEffect(() => {
    const on = (e) => {
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === "p" || e.key === "P") setPresenter((v) => !v);
      else if (e.key === "Escape") setPresenter(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const reset = useCallback(async () => {
    const ok = await resetWorkspace().catch(() => false);
    setResetSignal((n) => n + 1);
    setResetMsg(ok ? "Reset: your workspace's bands, receipts and runs are back to defaults." : "Reset failed on the server; the view was reset.");
    try { window.dispatchEvent(new Event("hmlab:reset")); } catch { /* no window */ }
  }, []);

  // Exit in the Story bar: back to Demo, remembered, and ?story=1 dropped from the address so a reload stays in Demo.
  const leaveStory = useCallback(() => {
    try { localStorage.setItem(storyKey(STORY_PREFIX), "demo"); } catch { /* storage blocked */ }
    try { const u = new URL(window.location.href); if (u.searchParams.has("story")) { u.searchParams.delete("story"); window.history.replaceState(null, "", u); } } catch { /* no address to tidy */ }
    setStoryOn(false);
    setToggleKey((k) => k + 1);
  }, []);

  const switchMode = useCallback(async (next) => {
    if (!info || next === info.mode) return;
    const res = await setMode(next).catch(() => ({ ok: false }));
    if (res.ok) { window.location.reload(); }
    else setResetMsg(res.body?.detail || "Could not switch mode.");
  }, [info]);

  const hosted = story ? !!story.hosted : !!info?.hosted;
  const modeLines = { mock: hosted ? LINE_HOSTED : LINE_LOCAL, real: LINE_REAL };
  return (
    <div className={`app${presenter ? " app--presenter" : ""}`}>
      <header className="shell-bar">
        <span className="shell-brand">
          <span className="shell-logo brand-mark" aria-hidden="true">HITL</span>
          <span className="shell-brand__text">
            <h1 className="shell-brand__name">HITL MFA Lab</h1>
            <span className="shell-brand__tag" title={WORKSPACES[vertical]}>{WORKSPACES[vertical]}</span>
          </span>
          {info?.mode === "real"
            ? <span className="mode-chip" data-mode="real" data-testid="mode-badge">Real</span>
            : <span className="mode-chip" data-mode="mock" data-testid="mode-badge">Mock</span>}
        </span>
        <TopMenu
          mode={{ value: info?.mode === "real" ? "real" : "mock", onChange: switchMode, realAvailable: info?.realAvailable ?? null, realHint: REAL_HINT }}
          theme={{ value: theme, onChange: (value) => setShellPrefs((old) => ({ ...old, theme: value })) }}
          fontSize={{ value: fontSize, onChange: (value) => setShellPrefs((old) => ({ ...old, fontSize: value })) }}
          present={{ active: presenter, onToggle: () => setPresenter((v) => !v) }}
          talkTrack={{ active: tab === "talk", onToggle: () => select("talk") }}
          help={{ onClick: () => setHelpOpen(true), title: "What this lab is, and what is simulated" }}
          version={info?.version || null}
          shelfUrl={shelf?.shelfUrl || null}
          onReset={reset}
        >
          <nav className="shell-nav shell-bar__nav" aria-label="Lab sections">
            <span className="shell-nav__list">
              {TABS.map((t) => (
                <a key={t.id} href={`#${t.id}`} aria-current={tab === t.id ? "page" : undefined}
                  onClick={(e) => { e.preventDefault(); select(t.id); }}>{t.label}</a>
              ))}
            </span>
            <StoryToggle key={toggleKey} prefix={STORY_PREFIX} />
            <label className="shell-business top-menu__ctl">Business pack
              <select aria-label="Business" data-testid="vertical-select" value={vertical} onChange={(e) => setVertical(e.target.value)}>
                {(story ? story.verticals : ["airlines"]).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <span className="shell-sheet-mode">
              <span className="section-label" id="sheet-mode-label">Mode</span>
              <span className="seg" role="group" aria-labelledby="sheet-mode-label">
                <button type="button" aria-pressed={info?.mode !== "real"} data-testid="sheet-mode-mock" onClick={() => switchMode("mock")}>Mock</button>
                <button type="button" aria-pressed={info?.mode === "real"} aria-disabled={info?.realAvailable === false} data-testid="sheet-mode-real" title={info?.realAvailable === false ? REAL_HINT : undefined} onClick={() => { if (info?.realAvailable !== false) switchMode("real"); }}>Real{info?.realAvailable === false ? <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" width="1.25em" height="1.25em"><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2" /></svg> : null}</button>
              </span>
            </span>
            <ReturnLink app="hitl-mfa-lab" variant="header" className="shell-return" />
            <VerifyMark id="hitl-mfa-lab" className="shell-verify" />
          </nav>
        </TopMenu>
      </header>
      <main className="page">
        <ReturnLink app="hitl-mfa-lab" />
        {error && <p className="app-error" role="alert">Could not load the lab ({error}). Is the server running?</p>}
        <p className="sr-only" role="status" aria-live="polite">{resetMsg}</p>
        {!presenter && story && <div className="page-head"><p className="intro">{story.intro}</p></div>}
        <div id={`panel-${tab}`}>
          {error ? null : !story || info === undefined ? <p className="muted">Loading...</p> : (
            <>
              {presenter && tab !== "talk" && (
                <aside className="presenter-say" data-testid="presenter-say" aria-label="Talk track">
                  {story.talkTrack.filter((t) => (tab === "gate" || tab === "agent" ? ["say-first", "bands", "precedence", "ciba", "receipts", "pingid", "unverified"] : ["say-first"]).includes(t.id)).map((t) => <p key={t.id}><strong>{t.title}.</strong> {t.say}</p>)}
                </aside>
              )}
              {tab === "agent" && <AgentRunTab story={story} mode={info?.mode === "real" ? "real" : "mock"} resetSignal={resetSignal} />}
              {tab === "gate" && <PolicyGate key={vertical} vertical={vertical} mode={info?.mode === "real" ? "real" : "mock"} story={story} resetSignal={resetSignal} requestedId={requested} onSelect={pickScenario} />}
              {tab === "diagram" && <DiagramTab vertical={vertical} resetSignal={resetSignal} />}
              {tab === "talk" && <TalkTrack talk={story.talkTrack} scenarios={story.scenarios} />}
            </>
          )}
        </div>
      </main>
      <ModeModal mode={info ? (info.mode === "real" ? "real" : "mock") : null} lines={modeLines} suppress={storyOn} storageKey="hmlab-mode" />
      <HelpDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} sections={HELP_SECTIONS} docsUrl="https://github.com/curtismu7/hitl-mfa-lab-LAB#readme" />
      {storyOn && !presenter ? (
        <StoryBoundary onExit={leaveStory}>
          <Suspense fallback={null}>
            <StoryRoot mode={info?.mode === "real" ? "real" : "mock"} onExit={leaveStory} prefix={STORY_PREFIX} />
          </Suspense>
        </StoryBoundary>
      ) : null}
    </div>
  );
}
