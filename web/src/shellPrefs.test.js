import { describe, expect, it } from "vitest";
import { readShellPrefs } from "./shellPrefs";

function storage(values = {}) {
  return { getItem: (key) => values[key] ?? null };
}

describe("shell display preferences", () => {
  it("defaults to system theme and medium text", () => {
    expect(readShellPrefs(storage())).toEqual({ theme: "auto", fontSize: "M" });
  });

  it("restores only supported theme and text-size values", () => {
    expect(readShellPrefs(storage({ "hmlab.theme": "dark", "hmlab.fontSize": "L" }))).toEqual({ theme: "dark", fontSize: "L" });
    expect(readShellPrefs(storage({ "hmlab.theme": "sepia", "hmlab.fontSize": "giant" }))).toEqual({ theme: "auto", fontSize: "M" });
  });

  it("keeps safe defaults when storage is blocked", () => {
    expect(readShellPrefs({ getItem() { throw new Error("storage blocked"); } })).toEqual({ theme: "auto", fontSize: "M" });
  });
});
