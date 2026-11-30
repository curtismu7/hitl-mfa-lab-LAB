// Where the approval dock sits. Wider than 900px it is a 26rem column at the right edge, below the shell bar, and the page reserves that
// column (gate-ui.css, .gate-flow[data-docked]): the flow stays visible beside it. At 900px and below gate-ui.css turns it into a bottom sheet of at
// most 62dvh and pads the page, so these numbers only matter for the wide layout. The pinned FloatingDialog is used as it is: only its props.
export const DOCK_W = 416; // 26rem
export const DOCK_WIDE = 901;
const PHONE_W = 340;
const PHONE_H = 660;

/** The top of the dock: just under the shell bar (8px from the top if the bar has scrolled away). */
export function dockTop() {
  if (typeof document === "undefined") return 8;
  const bar = document.querySelector(".shell-bar");
  return Math.max(8, Math.round(bar ? bar.getBoundingClientRect().bottom : 0) + 8);
}

/** Props for a dock's FloatingDialog. */
export function dockProps() {
  return { className: "gate-dock", placement: "right", defaultWidth: DOCK_W, defaultY: dockTop() };
}

/** Where a phone opens when it belongs to a dock: to the left of the dock on a wide page, so it covers neither the dock nor the flow's picks.
 * Narrower than the wide layout it is left to the kit (a bottom sheet at 600px and below). */
export function phoneSpot() {
  if (typeof window === "undefined" || window.innerWidth < DOCK_WIDE) return {};
  return {
    defaultX: Math.max(8, window.innerWidth - DOCK_W - 8 - PHONE_W - 12),
    defaultY: Math.max(8, Math.min(dockTop(), window.innerHeight - PHONE_H - 8)),
  };
}
