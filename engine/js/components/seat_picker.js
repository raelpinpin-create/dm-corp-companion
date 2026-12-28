// 1-Tap Seat Picker + 1 easy shared table word (once per device, zero ugly magic links)
import { el } from "../dom_safe.js";

export function renderSeatPicker({ state, isLive, onJoin, onDemo }) {
  const pcs = state.publicState?.pcs || {};
  const pcEntries = Object.entries(pcs);
  let selectedSeat = state.seat || pcEntries[0]?.[0] || "party";
  const errEl = el("p", { class: "muted", role: "alert", hidden: true });
  const codeInput = el("input", {
    id: "table-code-input",
    type: "text",
    autocomplete: "off",
    autocapitalize: "none",
    placeholder: "e.g. cobalt214",
    "aria-label": "Shared table word",
  });

  const buttons = [];
  function syncPressed() {
    for (const [sid, b] of buttons) {
      b.setAttribute("aria-pressed", String(sid === selectedSeat));
    }
  }

  for (const [pid, pc] of pcEntries) {
    const spec = pc.specialty?.name || "";
    const role = pc.profile?.standing || "";
    const btn = el(
      "button",
      { type: "button", class: "seat-btn", "aria-pressed": String(selectedSeat === pid) },
      el("strong", null, pc.name || pid),
      el("span", null, [spec, role].filter(Boolean).join(" · ") || "Player Character")
    );
    btn.addEventListener("click", () => {
      selectedSeat = pid;
      syncPressed();
      if (!isLive) onJoin(pid, "");
    });
    buttons.push([pid, btn]);
  }

  const watchBtn = el(
    "button",
    { type: "button", class: "seat-btn seat-btn-watch", "aria-pressed": String(selectedSeat === "party") },
    el("strong", null, "Watch / Party View"),
    el("span", null, "Shared screen overview · Read-only")
  );
  watchBtn.addEventListener("click", () => {
    selectedSeat = "party";
    syncPressed();
    if (!isLive) onJoin("party", "");
  });
  buttons.push(["party", watchBtn]);

  const formKids = [
    el("div", { class: "seat-grid" }, ...buttons.map((x) => x[1])),
  ];

  if (isLive) {
    const goBtn = el("button", { type: "submit", class: "btn btn-primary" }, "Enter Table");
    const form = el(
      "form",
      { class: "welcome-wrap" },
      el("span", { class: "pill pill-accent" }, state.publicState?.campaign?.skin?.engine_title || "Cadence Engine v1.2"),
      el("h1", { class: "welcome-title" }, state.publicState?.campaign?.name || "DM Corp Companion"),
      el("p", { class: "muted" }, "Tap who you're playing. Enter the shared table word once on this device — switch seats anytime with one tap."),
      ...formKids,
      el("div", { class: "field" }, el("label", { for: "table-code-input" }, "Table Word (Once per device)"), codeInput),
      errEl,
      el("div", { class: "btn-row" }, goBtn, el("button", { type: "button", class: "btn", id: "demo-fallback-btn" }, "Try Offline Demo"))
    );
    form.querySelector("#demo-fallback-btn").addEventListener("click", onDemo);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errEl.hidden = true;
      goBtn.disabled = true;
      try {
        await onJoin(selectedSeat, codeInput.value.trim());
      } catch (err) {
        errEl.textContent = err.message || "Could not join room.";
        errEl.hidden = false;
      } finally {
        goBtn.disabled = false;
      }
    });
    return form;
  }

  return el(
    "section",
    { class: "welcome-wrap" },
    el("span", { class: "pill pill-gold" }, "Offline Demo • Pure 2d6"),
    el("h1", { class: "welcome-title" }, state.publicState?.campaign?.name || "DM Corp Companion"),
    el("p", { class: "muted" }, "Tap a character to jump straight in! Open a second tab to watch live BroadcastChannel sync between seats."),
    ...formKids
  );
}
