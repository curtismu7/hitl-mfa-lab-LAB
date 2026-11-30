import { useEffect, useState } from "react";

/** Seconds left until `deadline` (epoch ms), ticking once a second. It recomputes from the clock on every tick, so a throttled background tab
 * does not drift. No deadline gives { seconds: null }. */
export function useCountdown(deadline) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline == null) return undefined;
    setNow(Date.now());
    const t = setInterval(() => { setNow(Date.now()); if (Date.now() >= deadline) clearInterval(t); }, 1000);
    return () => clearInterval(t);
  }, [deadline]);
  if (deadline == null) return { seconds: null, text: "", done: false };
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return { seconds, text: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`, done: seconds === 0 };
}
