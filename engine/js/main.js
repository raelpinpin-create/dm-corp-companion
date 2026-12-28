import { renderHeaderBar } from "./components/header_bar.js";
import { renderPcCard } from "./components/pc_card.js";
import { renderSeatPicker } from "./components/seat_picker.js";
import { createDiceDialogController, renderRecentRolls, renderTelegraphCard } from "./components/telegraph_dice.js";
import { renderBondsPanel, renderSetpieceBanner, renderWorldPanel } from "./components/world_drawers.js";
import { el, replace } from "./dom_safe.js";
import { closeDialogSmooth, initPopoverFallback, runViewTransition, wireDialogLightDismiss } from "./overlay_fx.js";
import { getSkin, getState, isSplitScene, patch, setPolarity, showToast, subscribe } from "./store.js";
import { createTransport } from "./transport.js";

export async function bootCompanion(cfg) {
  initPopoverFallback();
  const root = document.getElementById("app") || document.body;
  patch({ config: cfg });
  let transport = createTransport(cfg);
  const diceDlg = createDiceDialogController({ getStateFn: getState, onSubmitRoll: (id, r) => transport.client.writeRoll(id, r) });
  const seatDlg = el("dialog", { class: "sheet-dialog", closedby: "any", "aria-labelledby": "seat-dlg-title" });
  wireDialogLightDismiss(seatDlg); document.body.appendChild(seatDlg);

  function openSeatModal() {
    const st = getState(), pcs = Object.entries(st.publicState?.pcs || {});
    const closeBtn = el("button", { type: "button", class: "icon-btn", "aria-label": "Close" }, "✕");
    closeBtn.addEventListener("click", () => closeDialogSmooth(seatDlg));
    const opts = [...pcs.map(([id, pc]) => [id, pc.name || id, pc.specialty?.name || ""]), ["party", "Watch / Party View", "Read-only"]];
    replace(seatDlg,
      el("div", { class: "dlg-head" }, el("h2", { id: "seat-dlg-title", class: "peak-title" }, "Switch Seat"), closeBtn),
      el("div", { class: "dlg-body" }, el("div", { class: "seat-grid" }, ...opts.map(([id, t, s]) => {
        const b = el("button", { type: "button", class: `seat-btn${id === "party" ? " seat-btn-watch" : ""}`, "aria-pressed": String(st.seat === id) }, el("strong", null, t), el("span", null, s));
        b.addEventListener("click", async () => {
          try { if (transport.mode === "live") await transport.switchSeat(id); runViewTransition(() => patch({ seat: id })); closeDialogSmooth(seatDlg); showToast(`Seat: ${t}`); }
          catch (e) { showToast(e.message || "Switch failed"); }
        }); return b;
      })))
    );
    if (!seatDlg.open) seatDlg.showModal();
  }

  function demoAct(act) {
    if (transport.mode !== "demo") return;
    const st = getState(), pub = structuredClone(st.publicState || {}), ks = Object.keys(pub.pcs || {}), p0 = ks[0] || "rael", p1 = ks[1] || "joaqs";
    if (act === "split") {
      if (pub.pcs[p0]) pub.pcs[p0].location = "Lower Training Grounds";
      if (pub.pcs[p1]) pub.pcs[p1].location = "Ensemble Hall";
      transport.client.setDemoState({ publicState: pub, spotlight: { mode: "split", lane: "action", scene_label: "Scene A — Lower Training Grounds", active_pc_ids: [p0] } });
    } else if (act === "telegraph") {
      transport.client.setDemoState({ telegraph: { id: `tel_${Date.now() % 9999}`, pc_id: p0, state_rev: pub.meta?.rev || 1, action: "Contact Parry Shock vs. Cassen", zone: "z3", cost_summary: "+1 Strain", stat: "body", stat_mod: pub.pcs[p0]?.stats?.body ?? 2, rank_mod: -1, sync_mod: 0, surge_mod: 2, tag_mod: 0, net_mod: (pub.pcs[p0]?.stats?.body ?? 2) + 1, effect: "+2 Break Progress on 10+", always: "Static crack draws attention", risk_partial: "Recoil stings", risk_fail: "Rattled Wrist (-1 Tag)" } });
    } else if (act === "boss") {
      pub.active_setpiece = pub.active_setpiece ? null : { id: "sp_solgard", name: "Instructor Solgard — Form IV Test", progress_current: 2, progress_max: 4, rank_mod: -3, hurdle: "Contact cadence break", telegraph: "Wooden-halberd feint" };
      transport.client.setDemoState({ publicState: pub });
    } else if (act === "strain" && pub.pcs[p0]) {
      const m = Number(pub.pcs[p0].max_stress) || 4;
      pub.pcs[p0].stress = pub.pcs[p0].stress === m - 1 ? 0 : m - 1;
      pub.pcs[p0].stress_status = pub.pcs[p0].stress === m - 1 ? "Overdrawn (0 penalty warning)" : "Clear";
      transport.client.setDemoState({ publicState: pub });
    } else if (act === "reset") { localStorage.removeItem(`dmc_demo_${cfg.roomSlug || "demo"}`); location.reload(); }
    showToast(`Demo: ${act}`);
  }

  function render() {
    const st = getState(), skin = getSkin(), h = document.documentElement;
    h.dataset.skin = skin.id || "anime_academy";
    h.dataset.showHarm = skin.show_harm === false ? "false" : "true";
    h.dataset.slot = st.publicState?.campaign?.current_slot || "Morning";
    h.dataset.polarity = st.polarity;
    const toast = st.toast ? el("div", { class: "toast", role: "status", "aria-live": "polite" }, st.toast) : null;
    if (!st.enrolled) {
      replace(root, renderSeatPicker({
        state: st, isLive: transport.mode === "live",
        onJoin: async (seat, code) => { if (transport.mode === "live") await transport.join(seat, code); runViewTransition(() => patch({ seat, enrolled: true })); },
        onDemo: async () => { transport.client.stop?.(); transport = createTransport({ ...cfg, apiKey: "", databaseURL: "" }); await transport.client.start(); patch({ enrolled: false, demoMode: true }); },
      }), toast); return;
    }
    const pcs = Object.entries(st.publicState?.pcs || {});
    const primary = st.seat && st.seat !== "party" && st.publicState?.pcs?.[st.seat] ? st.seat : pcs[0]?.[0];
    const partner = pcs.find(([id]) => id !== primary);
    const pulse = partner ? el("div", { class: "partner-pulse" },
      el("span", null, el("strong", null, partner[1].name?.split(" ")[0] || partner[0]), ` · ${skin.show_harm === false ? "" : `${partner[1].harm || 0}/4 · `}${partner[1].stress || 0}/${partner[1].max_stress || 4}`),
      isSplitScene() ? el("span", { class: "pill" }, `📍 ${partner[1].location || "?"}`) : el("span", { class: "muted" }, "Same scene")) : null;

    const dock = el("nav", { class: "bottom-dock", "aria-label": "Main navigation" }, ...[["me", "Me", "✦"], ["bonds", "Bonds", "◆"], ["world", "World", "◷"], ["roll", "Roll", "🎲"]].map(([k, l, ic]) => {
      const b = el("button", { type: "button", class: "dock-btn", "aria-current": k !== "roll" && st.activeTab === k ? "page" : undefined }, el("span", { "aria-hidden": "true" }, ic), el("span", null, l), k === "roll" && st.telegraph ? el("span", { class: "dock-dot" }) : null);
      b.addEventListener("click", () => (k === "roll" ? diceDlg.open({ pcId: primary }) : patch({ activeTab: k }))); return b;
    }));

    replace(root,
      renderHeaderBar({ state: st, onOpenSeatModal: openSeatModal, onOpenDemoAction: demoAct, onSetPolarity: setPolarity, onSetSkin: (sk) => patch({ skinOverride: sk }) }),
      el("main", { class: "shell" },
        renderSetpieceBanner(st),
        renderTelegraphCard({
          state: st,
          onCommitTelegraph: (t) => diceDlg.open({ pcId: t.pc_id, stat: t.stat, rank_mod: t.rank_mod, sync_mod: t.sync_mod || 0, surge_mod: t.surge_mod || 0, tag_mod: t.tag_mod || 0, label: t.action, telegraph_id: t.id }),
          onReplyTelegraph: async (t, dec) => { await transport.client.writeTelegraphReply(t.pc_id, t.id, dec); showToast(`Sent ${dec.toUpperCase()}`); },
        }),
        el("section", { class: "view-panel", dataset: { active: String(st.activeTab === "me") } },
          el("div", { class: "party-grid" }, ...pcs.map(([pid, pc]) => renderPcCard({ pcId: pid, pc, allItems: st.publicState?.items || {}, secondaryOnMobile: pid !== primary, onTapStat: (id, stat) => diceDlg.open({ pcId: id, stat }) }))),
          pulse, renderRecentRolls(st)),
        el("section", { class: "view-panel", dataset: { active: String(st.activeTab === "bonds") } }, renderBondsPanel(st)),
        el("section", { class: "view-panel", dataset: { active: String(st.activeTab === "world") } }, renderWorldPanel(st))
      ), dock, toast
    );
  }

  subscribe(render);
  if (transport.mode === "demo") { await transport.client.start(); render(); }
  else {
    try { const r = await fetch(cfg.stateUrl || "./state/public_state.json"); if (r.ok) patch({ publicState: await r.json() }); } catch { /* ignore */ }
    if (transport.hasSavedJoin()) {
      const s = transport.getSavedSeat();
      try { await transport.join(s.seat, s.tableCode); patch({ seat: s.seat, enrolled: true }); } catch { patch({ enrolled: false }); }
    }
    render();
  }
}
