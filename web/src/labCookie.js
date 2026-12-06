// Lab-cookie guard: the shared lab-proxy routes by a `lab=<name>` cookie on the ONE domain. Two
// labs open in the same browser overwrite each other's cookie — a lab's own page then sends its
// /api writes to whichever lab the cookie names, and every human beat 404s mysteriously (seen live:
// hitl-mfa's MFA calls landed on workload-identity). This guard notices a mismatched cookie on load
// and fixes it before anything runs: the lab's own id comes from the page path (/<lab-id>/), and a
// Set-Cookie in JS can't be trusted for HttpOnly — but the proxy's cookie is plain JS-visible, so
// document.cookie fixes it and reloads once. If the cookie is already right, nothing happens.
// 404-on-write can also mean the proxy itself is down; that surfaces as the lab's own "could not
// reach the lab server" message instead.
const LAB_ID = "hitl-mfa-lab";

export function cookieLabMismatch(pathname = window.location.pathname) {
  const m = new RegExp(`^/(${LAB_ID})(/|$)`).exec(pathname);
  if (!m) return null; // not opened through the proxy path: nothing to guard
  const match = /(?:^|;\s*)lab=([a-z0-9-]*)/.exec(document.cookie);
  const cookieLab = match ? match[1] : "";
  return cookieLab === LAB_ID || cookieLab === "" ? null : cookieLab; // "" (cleared by the shelf) is fine: the entry Set-Cookie fixes it
}

export function fixCookie() {
  document.cookie = `lab=${LAB_ID}; Path=/; SameSite=Lax`;
}
