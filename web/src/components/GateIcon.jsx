// The few state icons the Transfer gate draws, as inline SVG on a 24px grid (no sprite, no dependency): stroke 1.75, round caps, currentColor.
const PATHS = {
  ok: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></>,
  deny: <><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" /></>,
  wait: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  empty: <><rect x="4" y="5" width="16" height="14" rx="2" strokeDasharray="3 3" /><path d="M9 12h6" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  key: <><circle cx="8" cy="12" r="3.5" /><path d="M11.5 12H20M17 12v3" /></>,
};

export default function GateIcon({ name, className = "ic" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name] || PATHS.info}
    </svg>
  );
}
