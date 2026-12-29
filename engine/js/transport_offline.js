// Offline multi-tab demo transport: BroadcastChannel + _ts-bumped localStorage (with demo story_feed)
import { getState, patch } from "./store.js";

const DEMO_SEED = {
  m_demo_1: {
    id: "m_demo_1", kind: "narration", author_id: "dm", author_name: "DM",
    scene_label: "Day 7 Tuesday Morning · Affinity Theory Classroom",
    text: "Morning sunlight cuts across chalk dust and empty desks. At the front podium, **Professor Aldric Thane** taps a rolled blueprint twice against the slate—then sets it flat and waits for all five of you to catch your breath.\n\n*\"Slow down,\"* he says calmly, adjusting his glasses. *\"Tell me what you actually think you're walking into before I even pretend to sign off on anything.\"*\n\nWhat do you do?",
    tag: "rp", status: "live", created_at: 1798500000000,
  },
};

export function createOfflineTransport(cfg) {
  const chName = `dm_corp:${cfg.roomSlug || "demo"}`;
  const lsKey = `dmc_demo_${cfg.roomSlug || "demo"}`;
  const ch = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(chName) : null;

  const loadShared = () => { try { return JSON.parse(localStorage.getItem(lsKey) || "null"); } catch { return null; } };
  const applySnap = (snap) => {
    if (!snap) return;
    patch({
      publicState: snap.publicState || getState().publicState,
      storyFeed: snap.storyFeed || getState().storyFeed,
      spotlight: snap.spotlight !== undefined ? snap.spotlight : getState().spotlight,
      telegraph: snap.telegraph !== undefined ? snap.telegraph : getState().telegraph,
      recentRolls: snap.recentRolls || getState().recentRolls,
      conn: "demo", demoMode: true,
    });
  };
  const broadcast = (snap) => {
    const stamped = { ...snap, _ts: Date.now() };
    localStorage.setItem(lsKey, JSON.stringify(stamped));
    ch?.postMessage(stamped);
    applySnap(stamped);
  };
  const onMsg = (ev) => applySnap(ev.data);
  const onStorage = (ev) => { if (ev.key === lsKey && ev.newValue) { try { applySnap(JSON.parse(ev.newValue)); } catch { /* ignore */ } } };

  async function start() {
    const baseState = await (await fetch(cfg.stateUrl || "./state/public_state.json")).json();
    const shared = loadShared();
    if (shared?.publicState) applySnap(shared);
    else patch({
      publicState: baseState, storyFeed: DEMO_SEED,
      spotlight: { mode: "unified", lane: "chill", scene_label: baseState.campaign?.party_location || "", active_pc_ids: Object.keys(baseState.pcs || {}) },
      telegraph: null, recentRolls: {}, conn: "demo", demoMode: true,
    });
    ch?.addEventListener("message", onMsg);
    window.addEventListener("storage", onStorage);
  }
  function stop() { ch?.removeEventListener("message", onMsg); ch?.close(); window.removeEventListener("storage", onStorage); }

  async function writeStoryMessage(seatId, msgObj) {
    const st = getState();
    const id = msgObj.id || `m_${Date.now()}_${Math.floor(Math.random() * 9000 + 1000)}`;
    const entry = { ...msgObj, id, author_id: seatId, status: "live", created_at: Date.now() };
    broadcast({ publicState: st.publicState, storyFeed: { ...(st.storyFeed || {}), [id]: entry }, spotlight: st.spotlight, telegraph: st.telegraph, recentRolls: st.recentRolls });
    return entry;
  }

  async function writeRoll(pcId, rollObj) {
    const st = getState();
    const nextRolls = { ...(st.recentRolls || {}), [rollObj.roll_id]: { ...rollObj, actor: pcId, tx_rev: st.publicState?.meta?.rev || 1 } };
    const pcName = st.publicState?.pcs?.[pcId]?.name?.split(" ")[0] || pcId;
    const rid = `mr_${rollObj.roll_id}`;
    const feedEntry = {
      id: rid, kind: "roll", author_id: pcId, author_name: pcName, status: "live", tag: "rp",
      text: rollObj.label || `${rollObj.stat} Check`, created_at: Date.now(),
      roll: { dice: rollObj.dice, total: rollObj.total, outcome: rollObj.outcome, source: rollObj.source, label: rollObj.label || "" },
    };
    broadcast({
      publicState: st.publicState, storyFeed: { ...(st.storyFeed || {}), [rid]: feedEntry },
      spotlight: st.spotlight, telegraph: rollObj.telegraph_id ? null : st.telegraph, recentRolls: nextRolls,
    });
    return rollObj;
  }

  async function writeTelegraphReply(pcId, telegraphId, decision) {
    const st = getState();
    broadcast({ publicState: st.publicState, storyFeed: st.storyFeed, spotlight: st.spotlight, telegraph: null, recentRolls: st.recentRolls });
    return { pcId, telegraphId, decision };
  }

  function setDemoState(next) {
    const st = getState();
    broadcast({
      publicState: next.publicState !== undefined ? next.publicState : st.publicState,
      storyFeed: next.storyFeed !== undefined ? next.storyFeed : st.storyFeed,
      spotlight: next.spotlight !== undefined ? next.spotlight : st.spotlight,
      telegraph: next.telegraph !== undefined ? next.telegraph : st.telegraph,
      recentRolls: next.recentRolls !== undefined ? next.recentRolls : st.recentRolls,
    });
  }

  return { start, stop, writeRoll, writeStoryMessage, writeTelegraphReply, setDemoState };
}
