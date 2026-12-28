// Offline multi-tab demo transport: BroadcastChannel + _ts-bumped localStorage
import { getState, patch } from "./store.js";

export function createOfflineTransport(cfg) {
  const chName = `dm_corp:${cfg.roomSlug || "demo"}`;
  const lsKey = `dmc_demo_${cfg.roomSlug || "demo"}`;
  const ch = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(chName) : null;

  function loadShared() {
    try { return JSON.parse(localStorage.getItem(lsKey) || "null"); } catch { return null; }
  }

  function broadcast(snapshot) {
    const stamped = { ...snapshot, _ts: Date.now() };
    localStorage.setItem(lsKey, JSON.stringify(stamped));
    ch?.postMessage(stamped);
    applySnapshot(stamped);
  }

  function applySnapshot(snap) {
    if (!snap) return;
    patch({
      publicState: snap.publicState || getState().publicState,
      spotlight: snap.spotlight !== undefined ? snap.spotlight : getState().spotlight,
      telegraph: snap.telegraph !== undefined ? snap.telegraph : getState().telegraph,
      recentRolls: snap.recentRolls || getState().recentRolls,
      conn: "demo",
      demoMode: true,
    });
  }

  function onMsg(ev) { applySnapshot(ev.data); }
  function onStorage(ev) {
    if (ev.key === lsKey && ev.newValue) {
      try { applySnapshot(JSON.parse(ev.newValue)); } catch { /* ignore */ }
    }
  }

  async function start() {
    const resp = await fetch(cfg.stateUrl || "./state/public_state.json");
    const baseState = await resp.json();
    const shared = loadShared();
    if (shared?.publicState) {
      applySnapshot(shared);
    } else {
      patch({
        publicState: baseState,
        spotlight: { mode: "unified", lane: "chill", scene_label: baseState.campaign?.party_location || "", active_pc_ids: Object.keys(baseState.pcs || {}) },
        telegraph: null,
        recentRolls: {},
        conn: "demo",
        demoMode: true,
      });
    }
    ch?.addEventListener("message", onMsg);
    window.addEventListener("storage", onStorage);
  }

  function stop() {
    ch?.removeEventListener("message", onMsg);
    ch?.close();
    window.removeEventListener("storage", onStorage);
  }

  async function writeRoll(pcId, rollObj) {
    const st = getState();
    const nextRolls = { ...(st.recentRolls || {}), [rollObj.roll_id]: { ...rollObj, actor: pcId, tx_rev: st.publicState?.meta?.rev || 1 } };
    broadcast({ publicState: st.publicState, spotlight: st.spotlight, telegraph: rollObj.telegraph_id ? null : st.telegraph, recentRolls: nextRolls });
    return rollObj;
  }

  async function writeTelegraphReply(pcId, telegraphId, decision) {
    const st = getState();
    broadcast({ publicState: st.publicState, spotlight: st.spotlight, telegraph: null, recentRolls: st.recentRolls });
    return { pcId, telegraphId, decision };
  }

  function setDemoState(next) {
    const st = getState();
    broadcast({
      publicState: next.publicState !== undefined ? next.publicState : st.publicState,
      spotlight: next.spotlight !== undefined ? next.spotlight : st.spotlight,
      telegraph: next.telegraph !== undefined ? next.telegraph : st.telegraph,
      recentRolls: next.recentRolls !== undefined ? next.recentRolls : st.recentRolls,
    });
  }

  return { start, stop, writeRoll, writeTelegraphReply, setDemoState };
}
