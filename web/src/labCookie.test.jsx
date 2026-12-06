// The lab-cookie guard (web/src/labCookie.js): the shared lab-proxy routes one domain by a
// `lab=<name>` cookie; two labs open in one browser overwrite it, and the lab's own writes then
// 404 on another lab. The guard detects the mismatch from the page path and fixes it.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { cookieLabMismatch, fixCookie } from "./labCookie";

const setPath = (p) => { try { window.history.replaceState(null, "", p); } catch { /* jsdom */ } };
const setCookie = (v) => { document.cookie = `lab=${v}; Path=/`; };

describe("cookieLabMismatch", () => {
  beforeEach(() => { setPath("/hitl-mfa-lab/"); document.cookie = "lab=hitl-mfa-lab; Path=/"; });

  it("no mismatch when the cookie names this lab", () => {
    expect(cookieLabMismatch()).toBeNull();
  });

  it("no mismatch when the cookie is empty (the shelf clears it; the entry Set-Cookie fixes it)", () => {
    setCookie("");
    expect(cookieLabMismatch()).toBeNull();
  });

  it("mismatch names the other lab the cookie points at", () => {
    setCookie("workload-identity-lab");
    expect(cookieLabMismatch()).toBe("workload-identity-lab");
  });

  it("no guard off the proxy path (the lab served on its own port has no cookie to mismatch)", () => {
    setPath("/");
    setCookie("workload-identity-lab");
    expect(cookieLabMismatch()).toBeNull();
  });

  it("fixCookie writes this lab's id back", () => {
    setCookie("workload-identity-lab");
    fixCookie();
    expect(document.cookie).toContain("lab=hitl-mfa-lab");
  });
});
