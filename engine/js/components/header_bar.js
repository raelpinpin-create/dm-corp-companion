// Compact 52px sticky bar (< 8% svh) — zero mail/whisper icon!
import { el } from "../dom_safe.js";
import { getSkin, isOnCamera, isSplitScene } from "../store.js";

export function renderHeaderBar({ state, onOpenSeatModal, onOpenDemoAction, onSetPolarity, onSetSkin, onToggleRail, onSetVoiceEngine }) {
  const camp = state.publicState?.campaign || {};
  const skin = getSkin();
  const pcs = Object.entries(state.publicState?.pcs || {});
  const split = isSplitScene();
  const myPc = state.seat && state.seat !== "party" ? state.publicState?.pcs?.[state.seat] : null;
  const seatLabel = myPc ? myPc.name.split(" ")[0] : "Party";
  const onCam = state.seat === "party" || isOnCamera(state.seat);
  const dow = camp.current_day_of_week ? camp.current_day_of_week.slice(0, 3) : "";

  const locChips = split
    ? pcs.map(([pid, pc]) =>
      el("span", { class: "pill" }, `${(pc.name || pid).split(" ")[0]}: ${pc.location || "?"}`)
    )
    : [el("span", { class: "pill" }, camp.party_location || "Starting Hub")];

  const rulesPop = el(
    "div",
    { id: "pop-rules", popover: "auto", class: "app-popover" },
    el("h3", { class: "card-title" }, "Pure 2d6 & Recovery"),
    el("p", { class: "card-meta mono" }, "2d6 + Stat (-1..+3) + Rank (0 / -1 / -3) + Setup/Sync (+2 cap)"),
    el("div", { class: "bands-bar", style: "margin-block: 0.6rem" },
      el("div", { class: "band-cell on-fail" }, "6- / [1,1] Fail"),
      el("div", { class: "band-cell on-partial" }, "7–9 Partial"),
      el("div", { class: "band-cell on-success" }, "10–11 Clean"),
      el("div", { class: "band-cell on-crit" }, "12+ / [6,6] Crit"),
    ),
    el("p", { class: "muted", style: "font-size: 0.76rem" },
      skin.show_harm !== false
        ? `Breather: -2 ${skin.stress_label || "Stress"} / -1 ${skin.harm_label || "Harm"} • Chill/Meal: -2 ${skin.harm_label || "Harm"}, full ${skin.stress_label || "Stress"}, Minor Tags • Full Sleep >=4h: Reset all.`
        : `Breather: -2 ${skin.stress_label || "Stress"} • Chill/Meal: full ${skin.stress_label || "Stress"}, Minor Tags • Full Sleep >=4h: Reset all.`
    ),
    el("p", { class: "muted", style: "font-size: 0.72rem; margin-block-start: 0.45rem" },
      `Warning (${skin.stress_label || "Stress"} max−1) has 0 penalty! Max ${skin.stress_label || "Stress"} locks ${skin.specialty_label || "Specialty"} only — stay conscious.`
    )
  );

  const skinSelect = el(
    "select",
    { "aria-label": "Preview genre skin", class: "icon-btn", style: "inline-size: 100%; justify-content: flex-start" },
    ...["anime_academy", "cozy_sol", "noir", "cyberpunk", "fantasy", "mecha", "neutral"].map((s) =>
      el("option", { value: s, selected: (state.skinOverride || camp.skin?.id || "anime_academy") === s }, s)
    )
  );
  skinSelect.addEventListener("change", () => onSetSkin(skinSelect.value));

  const polBtns = ["auto", "dark", "light"].map((p) => {
    const b = el("button", { type: "button", class: "chip", "aria-pressed": String(state.polarity === p) }, p);
    b.addEventListener("click", () => onSetPolarity(p));
    return b;
  });

  const voiceBtns = [["auto", "Auto (Fast)"], ["local", "On-Device AI"]].map(([id, label]) => {
    const b = el("button", { type: "button", class: "chip", "aria-pressed": String((state.voiceEnginePref || "auto") === id) }, label);
    b.addEventListener("click", () => onSetVoiceEngine?.(id));
    return b;
  });

  const settingsKids = [
    el("h3", { class: "card-title" }, "Display & Theme"),
    el("p", { class: "card-meta" }, "Polarity"),
    el("div", { class: "chip-group" }, ...polBtns),
    el("p", { class: "card-meta", style: "margin-block-start: 0.35rem" }, "Preview Skin (Local)"),
    skinSelect,
    el("p", { class: "card-meta", style: "margin-block-start: 0.35rem" }, "Voice Engine"),
    el("div", { class: "chip-group" }, ...voiceBtns),
  ];

  if (state.demoMode) {
    const simActions = [
      ["beat", "Simulate DM Beat"],
      ["split", "Simulate Split Scene"],
      ["telegraph", "Simulate Telegraph"],
      ["boss", "Simulate Boss Break"],
      ["strain", "Toggle 3/4 Warning"],
      ["reset", "Reset Demo Scene"],
    ];
    settingsKids.push(
      el("p", { class: "card-meta", style: "margin-block-start: 0.55rem" }, "Demo Sandbox Controls"),
      el("div", { class: "chip-group" }, ...simActions.map(([id, label]) => {
        const b = el("button", { type: "button", class: "chip" }, label);
        b.addEventListener("click", () => onOpenDemoAction(id));
        return b;
      }))
    );
  }

  const settingsPop = el("div", { id: "pop-settings", popover: "auto", class: "app-popover" }, el("div", { style: "display: grid; gap: 0.5rem" }, ...settingsKids));

  const railBtn = el(
    "button",
    {
      type: "button",
      class: "icon-btn rail-toggle-btn",
      "aria-expanded": String(Boolean(state.railOpen)),
      "aria-label": state.railOpen ? "Collapse character sheet panel" : "Show character sheet panel",
      title: "Toggle side sheet panel",
    },
    state.railOpen ? "Sheet ▸" : "◂ Sheet"
  );
  railBtn.addEventListener("click", () => onToggleRail?.());

  const seatBtn = el(
    "button",
    { type: "button", class: "icon-btn", "aria-label": `Switch seat (current: ${seatLabel})` },
    el("span", { class: `dot ${state.conn === "demo" ? "dot-demo" : state.conn === "error" ? "dot-warn" : ""}` }),
    `${seatLabel} ▾`
  );
  seatBtn.addEventListener("click", onOpenSeatModal);

  const initials = (camp.name || "DM").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  return el(
    "header",
    { class: "topbar" },
    el("div", { class: "topbar-brand" },
      el("span", { class: "brand-mark", "aria-hidden": "true" }, initials),
      el("div", { style: "min-inline-size: 0; display: grid; line-height: 1.15" },
        el("span", { class: "brand-title" }, camp.name || "DM Corp"),
        el("span", { class: "brand-sub mono" }, `D${camp.current_day || 1} ${dow} ${camp.current_slot || ""} · ${skin.engine_title || "Cadence v1.2"}`)
      )
    ),
    el("div", { class: "topbar-meta" },
      el("div", { class: "loc-chips" }, ...locChips),
      split ? el("span", { class: `pill ${onCam ? "pill-accent" : "pill-warn"}` }, onCam ? "● ON CAMERA" : "◷ STANDBY") : null
    ),
    el("div", { class: "topbar-actions" },
      railBtn,
      seatBtn,
      el("button", { type: "button", class: "icon-btn", popovertarget: "pop-rules", "aria-label": "2d6 Rules & Recovery" }, "?"),
      el("button", { type: "button", class: "icon-btn", popovertarget: "pop-settings", "aria-label": "Theme & Settings" }, "⚙"),
      rulesPop,
      settingsPop
    )
  );
}
