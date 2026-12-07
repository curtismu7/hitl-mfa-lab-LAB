import { afterEach, describe, expect, it, vi } from "vitest";
import { workspaceFetch } from "./workspace.js";
import { createAutoHost } from "./story/autoHost.js";

afterEach(() => { vi.unstubAllGlobals(); });

describe("workspaceFetch announces the run at invocation, not fulfillment", () => {
  const record = () => {
    const events = [];
    const onStart = () => events.push("start");
    const onEnd = (event) => events.push(event.detail?.ok);
    window.addEventListener("hmlab:run-start", onStart);
    window.addEventListener("hmlab:run-end", onEnd);
    return { events, close: () => {
      window.removeEventListener("hmlab:run-start", onStart);
      window.removeEventListener("hmlab:run-end", onEnd);
    } };
  };

  it("a rejected write and its run-end event settle the shared auto Story host instead of waiting past the run", async () => {
    let busy = false;
    const made = createAutoHost({ site: { story: { header: "test" } }, prompts: [], api: () => ({ view: "site", busy, held: false, mode: "mock" }) });
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    const { events, close } = record();
    busy = true; made.update(); // workspaceFetch announces hmlab:run-start at invocation
    const recorded = made.host.waitForRun(made.host.mark(), 100);
    const failed = workspaceFetch("/api/transfer", { method: "POST", body: "{}" }).catch(() => {
      busy = false; made.update(); // the lab applies its failed run state, just as AgentRunTab does
    });
    await failed;
    await expect(recorded).resolves.toEqual({ ok: true });
    expect(events).toEqual(["start", false]);
    close();
  });

  it("an expected HTTP 403 hold is a completed successful request", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response('{"error":"pending_approval"}', { status: 403 }))));
    const { events, close } = record();
    const response = await workspaceFetch("/api/transfer", { method: "POST", body: "{}" });
    expect(response.status).toBe(403);
    await vi.waitFor(() => expect(events).toEqual(["start", true]));
    close();
  });
});
