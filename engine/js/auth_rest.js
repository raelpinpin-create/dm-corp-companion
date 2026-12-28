// Firebase Anonymous Auth REST + 1-Tap Seat / Shared Table Word enrollment
const LOCK_NAME = "dmc-fb-auth";

function authStorageKey(cfg) {
  return `dmc_auth_${cfg.projectId || "default"}`;
}
function seatStorageKey(cfg) {
  return `dmc_seat_${cfg.roomSlug || "default"}`;
}

export function loadSavedSeat(cfg) {
  try {
    return JSON.parse(localStorage.getItem(seatStorageKey(cfg)) || "null");
  } catch { return null; }
}

export function saveSeat(cfg, seat, tableCode = null) {
  const prev = loadSavedSeat(cfg) || {};
  const next = { seat, tableCode: tableCode !== null ? tableCode : (prev.tableCode || "") };
  localStorage.setItem(seatStorageKey(cfg), JSON.stringify(next));
  return next;
}

export function clearSavedSeat(cfg) {
  localStorage.removeItem(seatStorageKey(cfg));
}

function loadAuth(cfg) {
  try { return JSON.parse(localStorage.getItem(authStorageKey(cfg)) || "null"); }
  catch { return null; }
}

function saveAuth(cfg, data) {
  localStorage.setItem(authStorageKey(cfg), JSON.stringify(data));
  return data;
}

async function withLock(fn) {
  if (navigator.locks?.request) return navigator.locks.request(LOCK_NAME, fn);
  return fn();
}

export async function ensureAnonAuth(cfg, forceRefresh = false) {
  return withLock(async () => {
    const cached = loadAuth(cfg);
    const now = Date.now();
    if (!forceRefresh && cached?.idToken && cached.expiresAt - now > 300_000) {
      return cached;
    }
    if (cached?.refreshToken) {
      const resp = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(cfg.apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: cached.refreshToken }),
      });
      if (resp.ok) {
        const d = await resp.json();
        return saveAuth(cfg, {
          uid: d.user_id || cached.uid,
          idToken: d.id_token,
          refreshToken: d.refresh_token || cached.refreshToken,
          expiresAt: Date.now() + Number(d.expires_in || 3600) * 1000,
        });
      }
    }
    const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(cfg.apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err?.error?.message || `Auth HTTP ${resp.status}`);
    }
    const d = await resp.json();
    return saveAuth(cfg, {
      uid: d.localId,
      idToken: d.idToken,
      refreshToken: d.refreshToken,
      expiresAt: Date.now() + Number(d.expiresIn || 3600) * 1000,
    });
  });
}

export async function enrollMember(cfg, auth, seat, tableCode, ver = 1) {
  const url = `${cfg.databaseURL.replace(/\/$/, "")}/dm_corp/${encodeURIComponent(cfg.roomSlug)}/members/${encodeURIComponent(auth.uid)}.json`;
  const resp = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.idToken}` },
    body: JSON.stringify({ seat, active: true, ver: Number(ver) || 1, code: tableCode.trim(), joined_at: Date.now() }),
  });
  if (resp.status === 401 || resp.status === 403) {
    throw new Error("Wrong table word or room locked. Double-check with your DM.");
  }
  if (!resp.ok) throw new Error(`Join failed (HTTP ${resp.status})`);
  saveSeat(cfg, seat, tableCode.trim());
  return true;
}

export async function fetchMemberVer(cfg, auth) {
  const url = `${cfg.databaseURL.replace(/\/$/, "")}/dm_corp/${encodeURIComponent(cfg.roomSlug)}/members/${encodeURIComponent(auth.uid)}/ver.json`;
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${auth.idToken}` } });
  if (!resp.ok) return 1;
  const v = await resp.json();
  return Number(v) || 1;
}
