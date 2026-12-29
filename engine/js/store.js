// Immutable pub/sub store & RTDB slash-path patcher (Zero-Spoiler v2)
const listeners = new Set();

const state = {
  config: null,
  publicState: null,
  storyFeed: {},
  spotlight: null,
  telegraph: null,
  recentRolls: {},
  myRolls: {},
  seat: null, // pc_id or "party"
  enrolled: false,
  demoMode: false,
  conn: "connecting",
  errorMsg: "",
  mobileTab: "story", // story | sheet | campus
  railTab: "me", // desktop side rail: me | partner | campus
  railOpen: localStorage.getItem("dmc_rail_open") !== "false",
  voiceEnginePref: localStorage.getItem("dmc_voice_engine") === "local" ? "local" : "auto",
  voiceFilter: localStorage.getItem("dmc_voice_filter") !== "false",
  diceInputMode: localStorage.getItem("dmc_dice_mode") === "manual" ? "manual" : "digital",
  polarity: localStorage.getItem("dmc_polarity") || "auto",
  skinOverride: null,
  toast: "",
};

let toastTimer = null;

export function getState() { return state; }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function patch(partial, silent = false) {
  Object.assign(state, partial);
  if (!silent) for (const fn of listeners) fn(state);
}

export function showToast(msg, ms = 2400) {
  if (toastTimer) clearTimeout(toastTimer);
  patch({ toast: msg });
  toastTimer = setTimeout(() => patch({ toast: "" }), ms);
}

export function setDiceInputMode(mode) {
  const m = mode === "manual" ? "manual" : "digital";
  localStorage.setItem("dmc_dice_mode", m);
  patch({ diceInputMode: m });
}

export function setPolarity(pol) {
  const p = ["auto", "dark", "light"].includes(pol) ? pol : "auto";
  localStorage.setItem("dmc_polarity", p);
  patch({ polarity: p });
}

export function toggleRail() {
  const next = !state.railOpen;
  localStorage.setItem("dmc_rail_open", String(next));
  patch({ railOpen: next });
}

export function setVoiceEnginePref(pref) {
  const next = pref === "local" ? "local" : "auto";
  localStorage.setItem("dmc_voice_engine", next);
  patch({ voiceEnginePref: next });
}

export function setVoiceFilter(enabled) {
  const next = Boolean(enabled);
  localStorage.setItem("dmc_voice_filter", String(next));
  patch({ voiceFilter: next });
}

export function getSkin() {
  const base = state.publicState?.campaign?.skin || {};
  const id = state.skinOverride || base.id || state.config?.skinFallback || "neutral";
  return { ...base, id, show_harm: state.skinOverride === "cozy_sol" ? false : (base.show_harm !== false) };
}

export function isSplitScene() {
  const pcs = Object.values(state.publicState?.pcs || {});
  const locs = new Set(pcs.map((p) => p?.location).filter(Boolean));
  return locs.size > 1 || state.spotlight?.mode === "split";
}

export function isOnCamera(pcId) {
  if (!isSplitScene()) return true;
  const active = state.spotlight?.active_pc_ids;
  if (!Array.isArray(active) || active.length === 0) return true;
  return active.includes(pcId);
}

export function trackStatusKey(val, maxVal) {
  const v = Number(val) || 0, m = Math.max(1, Number(maxVal) || 4);
  return v >= m ? "max" : v === m - 1 ? "warn" : "clear";
}

export function applyRtdbPatch(rootObj, relPath, val) {
  const clean = String(relPath || "/").replace(/^\/+|\/+$/g, "");
  if (!clean) return val === null ? {} : structuredClone(val);
  const parts = clean.split("/");
  const out = structuredClone(rootObj && typeof rootObj === "object" ? rootObj : {});
  let cur = out;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
    cur = cur[k];
  }
  const leaf = parts[parts.length - 1];
  if (val === null) delete cur[leaf];
  else cur[leaf] = structuredClone(val);
  return out;
}
