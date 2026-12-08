// Run file tab (owner answer 2026-12-06, sweep): what the old lab-owned evidence wrapper did beside the five shared views moved here, whole:
// the Raw event view (each step's JSON), Import run as a read-only replay with "Back to live runner" (512 KB cap, notice), the JSON and
// Markdown downloads, Decisions and the Mock API request shape. These tests are the ones that covered RunEvidence.jsx, moved with it.
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import RunFileTab from "./RunFileTab.jsx";

const hop = (n, kind, verdict = "ok") => ({ n, kind, from: "agent", to: "authorize", label: `hop ${n}`, title: kind, narrative: `hop ${n}`, fact: "f", verdict, mock: true, request: { text: "r" }, response: { text: "s" }, spec: { refs: [] } });
const hops4 = [hop(1, "tool-call"), hop(2, "policy-check"), hop(3, "tool-held"), hop(4, "tool-dispatched")];
const useCase = { id: "permit-low-value", title: "ALLOW: $120 refund", call: { tool: "create_transfer", amount: 120 }, declaredStepUp: null };
const body = { decision: "PERMIT", amount: 120, demoHops: hops4 };
const record = { title: useCase.title, useCase, turns: [{ id: 1, you: "Refund $120", mine: true }], hops: hops4, response: { status: 200, body } };

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const readBlob = (blob) => (blob.text ? blob.text() : new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsText(blob); }));
const stubDownloads = () => {
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:local-run") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
};

describe("Run file tab", () => {
  it("before any run: says so, downloads are unavailable, Import is offered", () => {
    render(<RunFileTab record={null} onLeave={() => {}} />);
    expect(screen.getByTestId("run-file-source")).toHaveTextContent(/No run yet/);
    expect(screen.getByTestId("download-json")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("download-markdown")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("import-run")).toBeTruthy();
    expect(screen.queryByTestId("leave-import")).toBeNull();
  });

  it("Raw event lists the last run's steps and shows the chosen step's JSON", () => {
    render(<RunFileTab record={record} onLeave={() => {}} />);
    expect(screen.getByTestId("run-file-source")).toHaveTextContent("ALLOW: $120 refund");
    expect(screen.getByTestId("raw-event")).toHaveTextContent("tool-call");
    fireEvent.click(screen.getByTestId("raw-event-step-1"));
    fireEvent.click(screen.getByTestId("raw-selected-json-raw"));
    expect(screen.getByTestId("raw-selected-json")).toHaveTextContent('"kind": "tool-call"');
  });

  it("Decisions is optional and derives its rows from actual hops", () => {
    render(<RunFileTab record={record} onLeave={() => {}} />);
    expect(screen.queryByTestId("run-decisions")).toBeNull();
    fireEvent.click(screen.getByTestId("decisions-toggle"));
    expect(screen.getByTestId("run-decisions")).toHaveTextContent("tool-dispatched");
    expect(screen.getByTestId("run-decisions")).toHaveTextContent("Recorded mock hop");
  });

  it("labels a live Real run and its recorded hops as Real evidence", () => {
    const real = { ...record, source: "real", hops: hops4.map((h) => ({ ...h, mock: false })), response: { status: 403, body: { real: true, decision: "REFUSED" } } };
    render(<RunFileTab record={real} onLeave={() => {}} />);
    expect(screen.getByTestId("run-file-source")).toHaveTextContent("REAL gateway");
    expect(screen.getByTestId("run-file-source")).not.toHaveTextContent("MOCK engine");
    fireEvent.click(screen.getByTestId("decisions-toggle"));
    expect(screen.getByTestId("run-decisions")).toHaveTextContent("Recorded real hop");
    expect(screen.getByTestId("run-decisions")).not.toHaveTextContent("recorded mock hop");
  });

  it("retains imported Real provenance in its download", async () => {
    stubDownloads();
    render(<RunFileTab record={record} onLeave={() => {}} />);
    const text = JSON.stringify({ format: "agent-run/1", source: "real", title: "Real refusal", turns: [], hops: hops4, response: { status: 403, body: { real: true, decision: "UNKNOWN" } } });
    fireEvent.change(screen.getByTestId("import-run"), { target: { files: [new File([text], "real.json")] } });
    expect(await screen.findByTestId("import-notice")).toHaveTextContent("read-only");
    fireEvent.click(screen.getByTestId("download-markdown"));
    expect(await readBlob(URL.createObjectURL.mock.calls[0][0])).toContain("Real AI Gateway");
  });

  it("imports an actual Real HTTP 502 UNKNOWN without relabelling it ERROR", async () => {
    render(<RunFileTab record={record} onLeave={() => {}} />);
    const text = JSON.stringify({ format: "agent-run/1", source: "real", title: "Real unknown", turns: [], hops: hops4, response: { status: 502, body: { real: true, decision: "UNKNOWN", error: "upstream_unreachable", reason: "upstream_unreachable" } } });
    fireEvent.change(screen.getByTestId("import-run"), { target: { files: [new File([text], "real-unknown.json")] } });
    expect(await screen.findByTestId("import-notice")).toHaveTextContent("read-only");
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("UNKNOWN");
    expect(screen.getByTestId("verdict-banner")).not.toHaveTextContent("ERROR");
  });

  it("the Mock API request shape is documentation only: example, no executable action, unknown operation sends nothing", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => { throw new Error("no network"); });
    render(<RunFileTab record={record} onLeave={() => {}} />);
    fireEvent.click(screen.getByTestId("request-shape-toggle"));
    fireEvent.click(screen.getByTestId("request-shape-json-raw"));
    expect(screen.getByTestId("request-shape-json")).toHaveTextContent('"/api/transfer"');
    expect(screen.getByTestId("request-shape-json")).toHaveTextContent('"amount": 120');
    expect(screen.getByTestId("request-shape")).toHaveTextContent("example only; it sends nothing");
    expect(screen.getByTestId("operation-select")).toHaveValue("transfer");
    fireEvent.change(screen.getByTestId("operation-select"), { target: { value: "unknown" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Unknown operation; no request was sent");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("downloads JSON and Markdown; imports them as a read-only replay; Back to live runner leaves the import", async () => {
    stubDownloads();
    const onLeave = vi.fn();
    render(<RunFileTab record={record} onLeave={onLeave} />);
    fireEvent.click(screen.getByTestId("download-json"));
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("download-markdown"));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    const text = await readBlob(URL.createObjectURL.mock.calls[0][0]);
    expect(JSON.parse(text).response).toEqual({ status: 200, body });
    expect(await readBlob(URL.createObjectURL.mock.calls[1][0])).toMatch(/^# ALLOW: \$120 refund/);
    const file = new File([text], "evidence.json", { type: "application/json" });
    fireEvent.change(screen.getByTestId("import-run"), { target: { files: [file] } });
    expect(await screen.findByTestId("import-notice")).toHaveTextContent("read-only");
    expect(screen.getByTestId("run-file-source")).toHaveTextContent("Imported");
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(screen.getByTestId("import-notice")).toHaveTextContent("read-only"); // effects must not erase the successful import notice
    expect(screen.getByTestId("verdict-banner")).toHaveTextContent("ALLOWED"); // the rich export carries the actual HTTP answer
    expect(screen.getAllByTestId(/^evtab-/).map((t) => t.dataset.view)).toEqual(["sequence", "reel", "topology", "tokens", "flow"]);
    expect(screen.getByTestId("evtab-sequence")).toHaveAttribute("aria-pressed", "true");
    const canonical = new File([JSON.stringify({ format: "agent-run/1", turns: [], hops: hops4 })], "canonical.json");
    fireEvent.change(screen.getByTestId("import-run"), { target: { files: [canonical] } });
    await waitFor(() => expect(screen.queryByTestId("verdict-banner")).toBeNull()); // no HTTP answer: no verdict is invented
    fireEvent.click(screen.getByTestId("leave-import"));
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("leave-import")).toBeNull();
    expect(screen.queryByTestId("import-notice")).toBeNull();
    expect(screen.getByTestId("run-file-source")).toHaveTextContent("ALLOW: $120 refund");
  });

  it("a bad import leaves the shown run untouched and says how to recover", async () => {
    render(<RunFileTab record={record} onLeave={() => {}} />);
    fireEvent.change(screen.getByTestId("import-run"), { target: { files: [new File(["{}"], "bad.json")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a run exported by this lab");
    expect(screen.getByTestId("import-notice")).toHaveTextContent("The current run is unchanged");
    expect(screen.getByTestId("run-file-source")).toHaveTextContent("ALLOW: $120 refund");
  });

  it("refuses a file over 512 KB without reading it", async () => {
    render(<RunFileTab record={null} onLeave={() => {}} />);
    const big = new File(["x"], "big.json");
    Object.defineProperty(big, "size", { value: 512 * 1024 + 1 });
    fireEvent.change(screen.getByTestId("import-run"), { target: { files: [big] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("smaller than 512 KB");
    expect(screen.queryByTestId("leave-import")).toBeNull();
  });
});
