import { useCallback, useEffect, useState } from "react";
import { cookieLabMismatch, fixCookie } from "./labCookie";
import PolicyGate from "./components/PolicyGate";
import DiagramTab from "./components/DiagramTab";
import TalkTrackDialog from "./talk-track/TalkTrackDialog.jsx";
import AgentRunTab from "./AgentRunTab";
import RunFileTab from "./RunFileTab.jsx";
import HelpDialog from "./help-dialog/HelpDialog";
import { HELP_SECTIONS } from "./helpContent";
import ShellBar from "./top-menu/ShellBar.jsx";
import { applyFontSize } from "./top-menu/TopMenu";
import { readShellPrefs, saveShellPref } from "./shellPrefs";
import ReturnLink from "./return-link/ReturnLink.jsx";
import ModeModal from "./mode-modal/ModeModal.jsx";
import { readView } from "./story/StoryToggle.jsx";
import { readReturnContext, returnLinkFor } from "./return-link/returnTargets.js";
import { scenarioFor, verticalFor } from "./handoffMap";
import { getJson, resetWorkspace, setMode } from "./api";

export const STORY_PREFIX = "/hitl-mfa-lab/";

// Criterion 28 (top menu standard Q4): the Talk track is the bar's toggle and the shared dialog, not a tab. Run file holds the run-file tools
// the evidence column no longer carries (owner answer 2026-12-06).
export const TABS = [
  { id: "agent", label: "Agent run" },
  { id: "gate", label: "Transfer gate" },
  { id: "diagram", label: "Diagram" },
  { id: "runfile", label: "Run file" },
];
// The Business choice in the View menu: words, not ids (top menu standard T9). The ids stay what the server knows.
const BUSINESS_LABELS = { airlines: "Airline", retail: "Retail", health: "Health", finance: "Bank" };
// The mode modal (shared mode-modal) says MOCK or REAL. Until /api/info answers (or if it fails) it shows nothing (mode null), so there is no "unknown" line.
const TAIL = "Nothing here calls a real gateway, identity provider or tenant.";
// Local Mock only: the MFA step-up asks real PingID for its code whenever a PingOne worker is set in the lab's .env (PolicyGate checks /api/mfa/real-otp/status in any mode).
const TAIL_LOCAL = "Nothing here calls a real gateway, identity provider or tenant, except the MFA step-up when a PingOne worker is set in this lab's .env.";
const REAL_HINT = "Real is owner-run: it needs HMLAB_REAL_URL, HMLAB_REAL_AGENT_KEY and HMLAB_REAL_TOOL in this lab's .env. In Real mode every scenario calls your real gateway with its own amount; the human beats stay simulated.";
const MOCK_PARTS = "a mock transfer gate, mock MFA step-up, a mock CIBA out-of-band approval and a mock AI Gateway hold confirmed by a mock PingID";
export const LINE_LOCAL = `SIMULATED: ${MOCK_PARTS}. ${TAIL_LOCAL}`;
const LINE_HOSTED = `HOSTED SIMULATION: ${MOCK_PARTS}. ${TAIL}`;
const LINE_REAL = "Every scenario is real in Real mode: each one sends a real tools/call with its own amount to the AI Gateway configured in this lab's .env, and the gateway's own policy decides. The approval is yours, confirmed with a real PingID push. The human beats the lab shows besides the call (the OTP screen, the mock phone, the consent and CIBA panels) stay simulated, and the MFA step-up is real only when the PingOne worker is configured.";

const hashParts = () => {
  const h = window.location.hash.replace("#", "");
  const m = /^scenario-([a-z0-9-]{1,40})$/.exec(h);
  if (m) return { tab: "gate", scenario: m[1] };
  return { tab: TABS.some((t) => t.id === h) ? h : "agent", scenario: null, talk: h === "talk" }; // an old #talk link opens the Talk track dialog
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
  const [storyView, setStoryView] = useState(() => readView(STORY_PREFIX));
  const storyOn = storyView === "story";
  const [talkOpen, setTalkOpen] = useState(() => hashParts().talk);
  const [lastRun, setLastRun] = useState(null); // the newest Agent run, for the Run file tab
  const [shellPrefs, setShellPrefs] = useState(readShellPrefs);
  const { theme, fontSize } = shellPrefs;
  const [resetSignal, setResetSignal] = useState(0);
  const [resetMsg, setResetMsg] = useState("");
  const [agentView, setAgentView] = useState("console");
  const [consoleDestinations, setConsoleDestinations] = useState(null);
  const publishAgentView = useCallback((view, extra, demoStory) => { setAgentView(view); setConsoleDestinations({ ...(extra || {}), demoStory }); if (demoStory) setStoryView(demoStory.value); }, []);

  useEffect(() => { getJson("/api/info").then(setInfo, () => setInfo(null)); }, []);
  // The proxy cookie was pointing at another lab: fixed above, reload once so every request carries it.
  useEffect(() => { if (cookieFixed) window.location.reload(); }, [cookieFixed]);
  useEffect(() => { getJson("/api/shelf").then(setShelf, () => setShelf(null)); }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; saveShellPref("theme", theme); }, [theme]);
  useEffect(() => { applyFontSize(fontSize); saveShellPref("fontSize", fontSize); }, [fontSize]);
  useEffect(() => { getJson(`/api/scenarios?vertical=${encodeURIComponent(vertical)}`).then((j) => { setStory(j); setError(null); }, (e) => setError(e.message)); }, [vertical]);
  useEffect(() => {
    const on = () => { const p = hashParts(); setTab(p.tab); setRequested(p.scenario); if (p.talk) setTalkOpen(true); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const closeSheet = useCallback(() => {
    document.querySelector('[data-testid="menu-button"][aria-expanded="true"]')?.click();
  }, []);
  const select = (id) => { setTab(id); /* the shared sheet closes itself when a nav item is chosen */ setRequested(null); try { window.history.replaceState(null, "", `#${id}`); } catch { /* ignore */ } };
  useEffect(() => {
    const on = (event) => { if (event.detail?.on) closeSheet(); };
    window.addEventListener("story:view", on);
    return () => window.removeEventListener("story:view", on);
  }, [closeSheet]);
  // The canonical hook announces the choice; the shell only listens, so the agent can unfold.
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
    setLastRun(null);
    setResetMsg(ok ? "Reset: your workspace's bands, receipts and runs are back to defaults." : "Reset failed on the server; the view was reset.");
    try { window.dispatchEvent(new Event("hmlab:reset")); } catch { /* no window */ }
  }, []);

  // The kit publishes its canonical control. App forwards that exact handler: there is no
  // second Story script, host or overlay, and Story navigation stays inside Agent run.
  const storyControl = consoleDestinations?.demoStory;
  useEffect(() => { if (presenter && storyOn) storyControl?.onChange("demo"); }, [presenter, storyOn, storyControl]);

  const switchMode = useCallback(async (next) => {
    if (!info || next === info.mode) return;
    const res = await setMode(next).catch(() => ({ ok: false }));
    if (res.ok) { window.location.reload(); }
    else setResetMsg(res.body?.detail || "Could not switch mode.");
  }, [info]);

  const hosted = story ? !!story.hosted : !!info?.hosted;
  const modeLines = { mock: hosted ? LINE_HOSTED : LINE_LOCAL, real: LINE_REAL };
  const back = returnLinkFor("hitl-mfa-lab");
  const verticals = story ? story.verticals : ["airlines"];
  const talk = story ? [...story.talkTrack, ...story.scenarios.map((sc) => ({ id: `scenario-${sc.id}`, title: sc.title, say: sc.lesson }))] : [];
  return (
    <div className={`app${presenter ? " app--presenter" : ""}`}>
      <ShellBar
        brand={agentView === "console" && tab === "agent" ? { mark: "HITL", name: "HITL MFA Lab", href: "#agent", logo: { src: "./branding/ping-identity.svg", alt: "Ping Identity", width: 138, height: 24 } } : { mark: "HITL", name: "HITL MFA Lab", href: "#agent" }}
        nav={{ items: TABS, current: tab, onSelect: select }}
        mode={{ value: info?.mode === "real" ? "real" : "mock", onChange: switchMode, realAvailable: info?.realAvailable ?? null, realHint: REAL_HINT }}
        demoStory={tab === "agent" ? storyControl : undefined}
        present={{ active: presenter, onToggle: () => setPresenter((v) => !v) }}
        talkTrack={{ active: talkOpen, onToggle: () => setTalkOpen((v) => !v) }}
        onReset={reset}
        help={{ onClick: () => setHelpOpen(true), title: "What this lab is, and what is simulated" }}
        version={info?.version || null}
        theme={{ value: theme, onChange: (value) => setShellPrefs((old) => ({ ...old, theme: value })) }}
        fontSize={{ value: fontSize, onChange: (value) => setShellPrefs((old) => ({ ...old, fontSize: value })) }}
        vertical={{ value: vertical, onChange: setVertical, options: verticals.map((v) => ({ id: v, label: BUSINESS_LABELS[v] || v })) }}
        returnTo={back ? { href: back.href, label: back.label } : undefined}
        shelfUrl={shelf?.shelfUrl || null}
        extra={tab === "agent" && consoleDestinations ? consoleDestinations : null}
      />
      {/* Keep the one mounted page wrapper: the canonical Console owns its h1/main. */}
      <main className="page" role={agentView === "console" && tab === "agent" ? "presentation" : undefined}>
        <ReturnLink app="hitl-mfa-lab" />
        {!(agentView === "console" && tab === "agent") && <h1 className="sr-only">{agentView === "details" && tab === "agent" ? "Agent + Evidence" : "HITL MFA Lab"}</h1>}
        {error && <p className="app-error" role="alert">Could not load the lab ({error}). Is the server running?</p>}
        <p className="sr-only" role="status" aria-live="polite">{resetMsg}</p>
        {!presenter && story && tab !== "agent" && <div className="page-head"><p className="intro">{story.intro}</p></div>}
        <div id={`panel-${tab}`}>
          {error ? null : !story || info === undefined ? <p className="muted">Loading...</p> : (
            <>
              {presenter && tab !== "agent" && (
                <aside className="presenter-say" data-testid="presenter-say" aria-label="Talk track">
                  {story.talkTrack.filter((t) => (tab === "gate" ? ["say-first", "bands", "precedence", "ciba", "receipts", "pingid", "unverified"] : ["say-first"]).includes(t.id)).map((t) => <p key={t.id}><strong>{t.title}.</strong> {t.say}</p>)}
                </aside>
              )}
              {/* Kept mounted on every tab: going to Run file and back keeps the conversation, the evidence and a held approval. */}
              <div hidden={tab !== "agent"}><AgentRunTab story={story} mode={info?.mode === "real" ? "real" : "mock"} resetSignal={resetSignal} onViewChange={publishAgentView} onRecord={setLastRun} modeKnown={Boolean(info && (info.mode === "mock" || info.mode === "real"))} active={tab === "agent"} /></div>
              {tab === "gate" && <PolicyGate key={vertical} vertical={vertical} mode={info?.mode === "real" ? "real" : "mock"} story={story} resetSignal={resetSignal} requestedId={requested} onSelect={pickScenario} />}
              {tab === "diagram" && <DiagramTab vertical={vertical} resetSignal={resetSignal} />}
              {tab === "runfile" && <RunFileTab record={lastRun} onLeave={() => select("agent")} />}
            </>
          )}
        </div>
      </main>
      <TalkTrackDialog isOpen={talkOpen} onClose={() => setTalkOpen(false)} talk={talk} storageKey="hmlab-talk-track" />
      <ModeModal mode={info ? (info.mode === "real" ? "real" : "mock") : null} lines={modeLines} suppress={storyOn} storageKey="hmlab-mode" />
      <HelpDialog isOpen={helpOpen} onClose={() => setHelpOpen(false)} sections={HELP_SECTIONS} docsUrl="https://github.com/curtismu7/hitl-mfa-lab-LAB#readme" />
    </div>
  );
}
