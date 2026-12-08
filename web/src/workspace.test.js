import { afterEach, describe, expect, it, vi } from "vitest";
import { workspaceFetch } from "./workspace.js";
import { createHost } from "./storyWiring.js";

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

  it("a rejected write and its run-end event settle the canonical Story host instead of waiting past the run", async () => {
    const host = createHost({ settleMs: 0 });
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    const { events, close } = record();
    const recorded = host.waitForRun(host.mark(), 100);
    await expect(workspaceFetch("/api/transfer", { method: "POST", body: "{}" })).rejects.toThrow("offline");
    await expect(recorded).resolves.toMatchObject({ ok: false });
    expect(events).toEqual(["start", false]);
    close();
    host.dispose();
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
