// The visitor wording and Story outcome tag for one scenario, shared verbatim by the browser and /api/story.
// This is data mapping only: the actual Mock run, never the tag, decides the generated verdict.
const usd = (n) => `$${Number(n).toLocaleString("en-US")}`;

export function storyPromptOf(sc) {
  const c = sc?.call || {};
  const a = usd(c.amount);
  if (c.reuseReceiptFor) return `Refund ${a}, more than the ${usd(c.reuseReceiptFor)} I approved`;
  if (c.replay) return `Refund ${a}, then send the same call again`;
  if (sc.declaredStepUp === "ciba") return `Refund ${a}, ask me on my phone`;
  if (sc.declaredStepUp === "pingid-push") return `Refund ${a}, send me a PingID push`;
  if (sc.declaredStepUp === "privilege") return `Refund ${a} through the Privilege approval`;
  if (sc.declaredStepUp === "p1mfa") return `Refund ${a} with PingOne MFA`;
  return `Refund ${a}`;
}

export const storyOutcomeOf = (sc) => sc.outcome || (sc.expected === "PERMIT" ? "allowed" : sc.expected === "DENY" ? "refused" : "held");
