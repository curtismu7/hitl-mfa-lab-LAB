// Site content only. Every customer action sends an existing Agent prompt verbatim; the shared kit hides anything else.
export const SITE = {
  hero: { title: "PingAir flight recovery", blurb: "Ask the flight-recovery agent to refund a passenger. Its authorization and human-approval steps stay visible." },
  story: { header: "HITL MFA: an agent's refund, approved by a person", lead: "Ask for a refund, answer a simulated human-approval hold, and inspect the same run's evidence." },
  section: "What would you like to do?",
  assistant: "PingAir flight recovery",
  nav: [
    { label: "Refund a passenger", prompt: "Refund $120" },
    { label: "Ask for approval", prompt: "Refund $300" },
  ],
  cards: [
    { id: "allow", title: "Low-value refund", sub: "Below the consent band", price: "$120", cta: "Ask for $120", prompt: "Refund $120" },
    { id: "consent", title: "Passenger refund", sub: "Human consent required", price: "$300", cta: "Ask for $300", prompt: "Refund $300" },
    { id: "mfa", title: "Larger refund", sub: "Device MFA required", price: "$600", cta: "Ask for $600", prompt: "Refund $600" },
  ],
  trips: { title: "A real hold, in Real mode", blurb: "The AI Gateway can hold the call for the owner to approve in Privilege with PingID.", cta: "Try the Privilege approval", prompt: "Refund $150 through the Privilege approval" },
  fine: "The Mock policy and human answers are simulated. In Real mode the agent calls the owner-run AI Gateway; approvals are never approved locally by this site.",
};
