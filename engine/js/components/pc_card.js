// Hero PC Card: .tracks-pair (show_harm-aware, dynamic max_stress), 4-Stat roll strip, 3-line/7-line Power Card
import { el } from "../dom_safe.js";
import { getSkin, isOnCamera, isSplitScene, trackStatusKey } from "../store.js";

function renderPips(cur, max, sm = false) {
  const nodes = [];
  for (let i = 0; i < max; i++) {
    nodes.push(el("span", { class: `pip ${sm ? "pip-sm " : ""}${i < cur ? "on" : ""}`, "aria-hidden": "true" }));
  }
  return el("div", { class: "pips", role: "img", "aria-label": `${cur} of ${max}` }, ...nodes);
}

function renderTrack(kind, label, val, maxVal, statusText) {
  const stateKey = trackStatusKey(val, maxVal);
  const badge = stateKey === "warn"
    ? "⚠ WARN · 0 PEN"
    : stateKey === "max"
      ? (kind === "harm" ? "DOWNED / KO" : "LOCKED · AWAKE")
      : (statusText || "Clear");
  return el(
    "div",
    { class: "track-box", dataset: { kind, state: stateKey } },
    el("div", { class: "track-top" },
      el("span", null, `${label} `, el("span", { class: "mono" }, `${val}/${maxVal}`)),
      el("span", { class: "track-badge" }, badge)
    ),
    renderPips(val, maxVal)
  );
}

export function renderPcCard({ pcId, pc, allItems, teamSync, onTapStat }) {
  const skin = getSkin();
  const statLabels = skin.stats || { body: "Body", mind: "Mind", craft: "Craft", heart: "Heart" };
  const split = isSplitScene();
  const onCam = isOnCamera(pcId);
  const maxStress = Number(pc.max_stress) || 4;
  const stress = Number(pc.stress) || 0;
  const harm = Number(pc.harm) || 0;
  const spec = pc.specialty || {};
  const prof = pc.profile || {};
  const pcard = pc.power_card || {};
  const goal = pc.personal_goal || null;
  const fmtMod = (n) => (Number(n) >= 0 ? `+${Number(n)}` : `${Number(n)}`);

  const trackNodes = [];
  if (skin.show_harm !== false) {
    trackNodes.push(renderTrack("harm", skin.harm_label || "Harm", harm, 4, pc.harm_status));
  }
  trackNodes.push(renderTrack("stress", skin.stress_label || "Stress", stress, maxStress, pc.stress_status));

  const statButtons = ["body", "mind", "craft", "heart"].map((k) => {
    const val = Number(pc.stats?.[k] ?? 0);
    const lbl = statLabels[k] || k;
    const b = el(
      "button",
      { type: "button", class: "stat-btn", "aria-label": `Roll 2d6 ${lbl} ${fmtMod(val)} for ${pc.name}` },
      el("span", { class: "stat-lbl" }, lbl),
      el("span", { class: "stat-val" }, fmtMod(val))
    );
    b.addEventListener("click", () => onTapStat(pcId, k, val));
    return b;
  });

  const tags = Array.isArray(pc.tags) && pc.tags.length
    ? el("div", { class: "chip-group" },
      ...pc.tags.map((t) => el("span", { class: "pill pill-warn" }, typeof t === "object" ? `${t.name} (${t.severity || "minor"})` : String(t))))
    : null;

  const powerRows = [
    ["CORE", pcard.core_verb || "-"],
    ["LIMIT", pcard.active_limit || "-"],
    ["Z1 FREE", pcard.z1 || "-"],
    ["Z2 STD", pcard.z2 || "-"],
    ["Z3 PUSH", pcard.z3 || "-"],
    ["Z4A OVR", pcard.z4a || "-"],
    ["⊘ Z4B", pcard.hard_nos || "-", true],
  ].map(([k, v, isNo]) =>
    el("div", { class: "power-row" },
      el("span", { class: `power-key${isNo ? " no" : ""}` }, k),
      el("span", null, v)
    )
  );

  const invItems = (pc.inventory || []).map((iid) => {
    const meta = allItems?.[iid] || {};
    return el("li", { class: "power-row", style: "grid-template-columns: 1fr" },
      el("strong", null, meta.name || iid),
      meta.notes ? el("span", { class: "muted" }, meta.notes) : null
    );
  });

  const camPill = split
    ? el("span", { class: `pill ${onCam ? "pill-accent" : "pill-warn"}` }, onCam ? "● ON CAMERA" : `◷ ${pc.location || "Standby"}`)
    : null;

  return el(
    "article",
    {
      class: "pc-card",
      dataset: { camera: split && onCam ? "on" : "off" },
    },
    el("div", { class: "pc-head" },
      el("div", { style: "min-inline-size: 0; display: grid; gap: 0.1rem" },
        el("h2", { class: "pc-name" }, pc.name || pcId),
        el("p", { class: "pc-sub mono" }, [prof.cohort, prof.standing, prof.base].filter(Boolean).join(" · "))
      ),
      el("div", { style: "display: grid; justify-items: end; gap: 0.25rem; flex-shrink: 0" },
        el("span", { class: "pill pill-accent" }, [spec.name, spec.category, spec.rank].filter(Boolean).join(" · ")),
        teamSync?.active ? el("span", { class: "pill pill-gold" }, `✦ ${teamSync.label || "Bro-Sync (+2 Setup)"}`) : null,
        camPill
      )
    ),
    el("div", { class: "tracks-pair" }, ...trackNodes),
    tags,
    el("div", { class: "stats-grid" }, ...statButtons),
    // Compact 3-line Power Anchor on phones
    el("div", { class: "power-anchor power-mobile-details" },
      el("p", null, el("strong", null, `${skin.specialty_label || "Power"}: `), pcard.core_verb || "-"),
      el("p", { class: "muted" }, el("strong", null, "Limit: "), pcard.active_limit || "-"),
      el("p", { style: "color: var(--st-harm)" }, el("strong", null, "⊘ Hard NO: "), pcard.hard_nos || "-")
    ),
    // Full 7-Line Power Card visible on desktop >= 960px
    el("div", { class: "power-full-desktop" }, ...powerRows),
    goal
      ? el("div", { class: "goal-row" },
        el("span", null, el("strong", { class: "muted" }, `${skin.goal_label || "Goal"}: `), goal.title || "-"),
        el("div", { style: "display: flex; align-items: center; gap: 0.4rem; flex-shrink: 0" },
          renderPips(Number(goal.current) || 0, Number(goal.max) || 4, true),
          el("span", { class: "mono muted" }, `${goal.current || 0}/${goal.max || 4}`)
        )
      )
      : null,
    el("details", { class: "acc power-mobile-details", name: `pc-${pcId}` },
      el("summary", null, `${skin.specialty_label || "Power"} Zones (Z1–Z4A)`),
      el("div", { class: "acc-body" }, ...powerRows.slice(2, 6))
    ),
    invItems.length
      ? el("details", { class: "acc", name: `pc-${pcId}` },
        el("summary", null, `Gear & Inventory (${invItems.length})`),
        el("ul", { class: "acc-body" }, ...invItems)
      )
      : null
  );
}
