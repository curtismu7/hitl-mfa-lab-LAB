// App-owned display choices for the controlled, vendored TopMenu. Invalid values
// and blocked storage are a session-only choice, never a reason to lose the page.
export const SHELL_PREF_KEYS = Object.freeze({ theme: "hmlab.theme", fontSize: "hmlab.fontSize" });
const THEMES = new Set(["auto", "light", "dark"]);
const SIZES = new Set(["S", "M", "L"]);

export function readShellPrefs(store) {
  let values;
  try { values = store ?? window.localStorage; } catch { return { theme: "auto", fontSize: "M" }; }
  try {
    const theme = values.getItem(SHELL_PREF_KEYS.theme);
    const fontSize = values.getItem(SHELL_PREF_KEYS.fontSize);
    return { theme: THEMES.has(theme) ? theme : "auto", fontSize: SIZES.has(fontSize) ? fontSize : "M" };
  } catch { return { theme: "auto", fontSize: "M" }; }
}

export function saveShellPref(name, value) {
  if (!Object.hasOwn(SHELL_PREF_KEYS, name)) return;
  try { window.localStorage.setItem(SHELL_PREF_KEYS[name], value); } catch { /* the choice lasts for this session */ }
}
