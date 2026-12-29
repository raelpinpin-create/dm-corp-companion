import { ensureAnonAuth } from "./auth_rest.js";
import { applyRtdbPatch, getState, patch } from "./store.js";

export function createRtdbStreamTransport(cfg, authRef) {
  let closed = false, lastEventAt = Date.now(), roomData = {}, watchdog = null, streams = [];
  const base = `${cfg.databaseURL.replace(/\/$/, "")}/dm_corp/${encodeURIComponent(cfg.roomSlug)}`;
  const nodes = ["public_state", "story_feed", "spotlight", "telegraph", "recent_rolls"];

  const sync = (next) => {
    roomData = next && typeof next === "object" ? next : {};
    patch({
      publicState: roomData.public_state || getState().publicState,
      storyFeed: roomData.story_feed || {},
      spotlight: roomData.spotlight || null,
      telegraph: roomData.telegraph || null,
      recentRolls: roomData.recent_rolls || {},
      myRolls: roomData.players?.[getState().seat]?.rolls || {},
      conn: "live", errorMsg: "",
    });
  };

  const handle = (ev, raw, prefix = "") => {
    lastEventAt = Date.now();
    if (ev === "keep-alive") return;
    if (ev === "auth_revoked") return reconnect(true);
    if (ev === "cancel") { patch({ conn: "error", errorMsg: "Access revoked — re-enter table word." }); return stop(); }
    let p; try { p = JSON.parse(raw); } catch { return; }
    const fp = p.path === "/" ? prefix : (prefix ? `${prefix}${p.path}` : p.path);
    if (ev === "put") sync(applyRtdbPatch(roomData, fp, p.data));
    else if (ev === "patch" && p.data && typeof p.data === "object") {
      let next = roomData;
      const bp = String(fp || "").replace(/^\/+|\/+$/g, "");
      for (const [k, v] of Object.entries(p.data)) next = applyRtdbPatch(next, bp ? `${bp}/${k}` : k, v);
      sync(next);
    }
  };

  const fallbackES = (node, prefix) => {
    if (closed || typeof EventSource === "undefined") return;
    const src = new EventSource(`${base}/${node}.json?auth=${encodeURIComponent(authRef.current.idToken)}`);
    ["put", "patch"].forEach((t) => src.addEventListener(t, (e) => handle(t, e.data, prefix)));
    src.addEventListener("auth_revoked", () => { src.close(); reconnect(true); });
    src.addEventListener("cancel", () => { src.close(); handle("cancel", "{}"); });
    streams.push({ abort: () => src.close() });
  };

  const openStream = async (node, prefix) => {
    const ctrl = new AbortController(); streams.push(ctrl);
    try {
      const r = await fetch(`${base}/${node}.json?auth=${encodeURIComponent(authRef.current.idToken)}`, { headers: { Accept: "text/event-stream" }, signal: ctrl.signal });
      if (r.status === 401) return reconnect(true);
      if (!r.ok || !r.body) return fallbackES(node, prefix);
      const rd = r.body.getReader(), dec = new TextDecoder();
      let buf = "", ev = "message", data = [];
      while (!closed && !ctrl.signal.aborted) {
        const { value, done } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1);
          if (!line) { if (data.length) handle(ev, data.join("\n"), prefix); ev = "message"; data = []; }
          else if (line.startsWith("event:")) ev = line.slice(6).trim();
          else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
        }
      }
    } catch { if (!closed && !ctrl.signal.aborted) fallbackES(node, prefix); }
  };

  const startStreams = async () => {
    streams.forEach((c) => c.abort()); streams = [];
    const q = `?auth=${encodeURIComponent(authRef.current.idToken)}`;
    const init = {};
    for (const n of nodes) {
      const r = await fetch(`${base}/${n}.json${q}`);
      if (r.status === 401 || r.status === 403) throw new Error(`HTTP ${r.status}`);
      init[n] = (await r.json()) || (n === "story_feed" || n === "recent_rolls" ? {} : null);
    }
    const seat = getState().seat;
    if (seat && seat !== "party") {
      const rr = await fetch(`${base}/players/${encodeURIComponent(seat)}/rolls.json${q}`);
      if (rr.ok) init.players = { [seat]: { rolls: (await rr.json()) || {} } };
    }
    sync(init);
    nodes.forEach((n) => openStream(n, n));
    if (seat && seat !== "party") openStream(`players/${encodeURIComponent(seat)}/rolls`, `players/${seat}/rolls`);
  };

  const reconnect = async (force = false) => {
    if (closed) return;
    try { authRef.current = await ensureAnonAuth(cfg, force); await startStreams(); }
    catch (e) { patch({ conn: "error", errorMsg: e.message || "Offline" }); }
  };
  const onVis = () => { if (document.visibilityState === "visible" && !closed && Date.now() - lastEventAt > 30000) reconnect(false); };
  const start = async () => {
    closed = false; document.addEventListener("visibilitychange", onVis); window.addEventListener("online", onVis);
    await startStreams();
    watchdog = setInterval(() => { if (!closed && document.visibilityState === "visible" && Date.now() - lastEventAt > 90000) reconnect(false); }, 30000);
  };
  const stop = () => {
    closed = true; clearInterval(watchdog);
    document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", onVis);
    streams.forEach((c) => c.abort()); streams = [];
  };

  const writeStoryMessage = async (seatId, msgObj) => {
    const auth = await ensureAnonAuth(cfg, false); authRef.current = auth;
    const id = msgObj.id || `m_${Date.now()}_${Math.floor(Math.random() * 9000 + 1000)}`;
    const payload = { ...msgObj, id, author_id: seatId, uid: auth.uid, status: "live", created_at: Date.now() };
    const r = await fetch(`${base}/story_feed/${encodeURIComponent(id)}.json?auth=${encodeURIComponent(auth.idToken)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    if (!r.ok) throw new Error(`Send failed (${r.status})`);
    return payload;
  };

  const writeRoll = async (pcId, rollObj) => {
    const auth = await ensureAnonAuth(cfg, false); authRef.current = auth;
    const payload = { ...rollObj, uid: auth.uid };
    const url = `${base}/players/${encodeURIComponent(pcId)}/rolls/${encodeURIComponent(rollObj.roll_id)}.json?auth=${encodeURIComponent(auth.idToken)}`;
    const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (r.status === 403 || r.status === 401) {
      const ex = await fetch(url);
      if (ex.ok) { const d = await ex.json(); if (d?.roll_id === rollObj.roll_id) return d; }
      throw new Error(`Roll rejected (HTTP ${r.status})`);
    }
    if (!r.ok) throw new Error(`Roll sync failed (${r.status})`);
    // Mirror crisp inline roll card into live story_feed so both friends see it immediately
    const pcName = getState().publicState?.pcs?.[pcId]?.name?.split(" ")[0] || pcId;
    await writeStoryMessage(pcId, {
      id: `mr_${rollObj.roll_id}`,
      kind: "roll",
      author_name: pcName,
      text: rollObj.label || `${rollObj.stat} Check`,
      tag: "rp",
      roll: { dice: rollObj.dice, total: rollObj.total, outcome: rollObj.outcome, source: rollObj.source, label: rollObj.label || "" },
    }).catch(() => {});
    return payload;
  };

  const writeTelegraphReply = async (pcId, telegraphId, decision, note = "") => {
    const auth = await ensureAnonAuth(cfg, false); authRef.current = auth;
    const r = await fetch(`${base}/players/${encodeURIComponent(pcId)}/telegraph_reply.json?auth=${encodeURIComponent(auth.idToken)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid: auth.uid, telegraph_id: telegraphId, decision, note: String(note || "").slice(0, 400), created_at: Date.now() }),
    });
    if (!r.ok) throw new Error(`Reply failed (${r.status})`);
    return true;
  };

  return { start, stop, reconnect, writeRoll, writeStoryMessage, writeTelegraphReply };
}
