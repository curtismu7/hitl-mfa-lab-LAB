import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
const src = `${process.cwd()}/src/`;
const text = (file) => readFileSync(`${src}${file.replace(/^\.\//, "")}`, "utf8");

describe("Details-only preparation boundary", () => {
  it("removes the consumer entry point and consumer-only files without touching the shared Details page", () => {
    expect(text("./App.jsx")).not.toMatch(/ConsumerViews|ConsumerStarter|SiteHome|site\.js/);
    expect(existsSync(`${src}site.js`)).toBe(false); // canonical Story reads its established captions, not a consumer content object
    const kit = readdirSync(`${src}agent-run`);
    for (const file of ["ConsumerViews.jsx", "ConsumerStarter.jsx", "SiteHome.jsx", "ViewSwitch.jsx", "consumer.css", "consumerView.js", "chatResume.js", "useChatResume.js", "useStartView.js"]) expect(kit).not.toContain(file);
    expect(text("./AgentRunTab.jsx")).toContain("<AgentRunLayout");
    expect(text("./AgentRunTab.jsx")).toContain("<EvidenceColumn");
  });

  it("keeps reload protection and both run-mode branches lab-owned", () => {
    expect(existsSync(`${src}chatResume.js`)).toBe(true);
    expect(existsSync(`${src}useChatResume.js`)).toBe(true);
    expect(text("./AgentRunTab.jsx")).toContain("mode === \"real\"");
    expect(text("./AgentRunTab.jsx")).toContain("callRealPrivilege");
    expect(text("../../server/src/realAgentRun.js")).toContain("buildRealResponse");
  });
});
