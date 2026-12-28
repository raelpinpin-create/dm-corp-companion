// Clean transport adapter boundary (1-file swap point if vendored SDK shim is ever needed)
import { ensureAnonAuth, enrollMember, fetchMemberVer, loadSavedSeat, saveSeat } from "./auth_rest.js";
import { createOfflineTransport } from "./transport_offline.js";
import { createRtdbStreamTransport } from "./transport_rtdb_stream.js";

export function isDemoConfigured(cfg) {
  const params = new URLSearchParams(location.search);
  if (params.get("demo") === "1") return true;
  if (!cfg?.apiKey || !cfg?.databaseURL) return true;
  return String(cfg.apiKey).includes("PASTE_") || String(cfg.databaseURL).includes("PASTE_");
}

export function createTransport(cfg) {
  if (isDemoConfigured(cfg)) {
    return { mode: "demo", client: createOfflineTransport(cfg), auth: null };
  }
  const authRef = { current: null };
  const client = createRtdbStreamTransport(cfg, authRef);
  return {
    mode: "live",
    client,
    async join(seat, tableCode) {
      const auth = await ensureAnonAuth(cfg, false);
      authRef.current = auth;
      const saved = loadSavedSeat(cfg);
      const code = tableCode || saved?.tableCode || "";
      if (!code) throw new Error("Enter the shared table word to join.");
      const ver = await fetchMemberVer(cfg, auth).catch(() => 1);
      await enrollMember(cfg, auth, seat, code, ver);
      await client.start();
    },
    async switchSeat(newSeat) {
      const saved = loadSavedSeat(cfg);
      if (!saved?.tableCode) throw new Error("Re-enter table word first.");
      const auth = await ensureAnonAuth(cfg, false);
      authRef.current = auth;
      const ver = await fetchMemberVer(cfg, auth).catch(() => 1);
      await enrollMember(cfg, auth, newSeat, saved.tableCode, ver);
      saveSeat(cfg, newSeat, saved.tableCode);
      await client.reconnect(false);
    },
    hasSavedJoin() {
      const saved = loadSavedSeat(cfg);
      return Boolean(saved?.seat && saved?.tableCode);
    },
    getSavedSeat() {
      return loadSavedSeat(cfg);
    },
  };
}
