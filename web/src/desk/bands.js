// Pure helpers for the approval desk: the lab's three policy edges (GET /api/policy: confirmUsd, mfaUsd, denyCeilingUsd) become four bands,
// and a slider position maps onto them piecewise so every band gets a quarter of the bar whatever its dollar width.
export const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");

export function bandsFrom(p) {
  const { confirmUsd: c, mfaUsd: m, denyCeilingUsd: d } = p;
  const top = Math.round(d * 1.5);
  return [
    { id: "permit", label: "Permit", lo: 0, hi: c, short: `< ${fmt(c)}`, note: "The agent goes ahead on its own. No human is asked." },
    { id: "consent", label: "Consent", lo: c, hi: m, short: `${fmt(c)} – ${fmt(m - 1)}`, note: "One person approves this one payment." },
    { id: "mfa", label: "Device MFA", lo: m, hi: d, short: `${fmt(m)} – ${fmt(d - 1)}`, note: "The approver also proves it is them, on their own device." },
    { id: "deny", label: "Deny", lo: d, hi: top, short: `${fmt(d)} +`, note: "Nobody can approve this. The call is refused." },
  ];
}

export const bandOf = (bands, amount) => bands.find((b) => amount >= b.lo && amount < b.hi) || bands[bands.length - 1];

export const SLIDER_MAX = 1000;
const SEG = SLIDER_MAX / 4;

export function amountAt(bands, pos) {
  const i = Math.min(3, Math.floor(pos / SEG));
  const b = bands[i];
  return Math.round(b.lo + ((b.hi - b.lo) * (pos - i * SEG)) / SEG);
}

export function positionOf(bands, amount) {
  const b = bandOf(bands, amount);
  return Math.round(bands.indexOf(b) * SEG + (SEG * (amount - b.lo)) / (b.hi - b.lo));
}

// Four example payments, one per band, rounded to $5 so they read as real invoices.
export function presetsFor(bands) {
  const r5 = (n) => Math.max(5, Math.round(n / 5) * 5);
  const mid = (b) => r5((b.lo + b.hi) / 2);
  return [
    { amount: mid(bands[0]), what: "Office supplies" },
    { amount: mid(bands[1]), what: "Vendor invoice" },
    { amount: mid(bands[2]), what: "Payroll correction" },
    { amount: r5(bands[3].lo * 1.25), what: "Wire transfer" },
  ];
}
