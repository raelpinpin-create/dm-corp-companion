// DM Corp v2026.2 Companion v2 — Live Story + In-UI Chat + Voice + Zero-Spoiler Side Rail
import { renderHeaderBar } from "./components/header_bar.js";
import { renderPcCard } from "./components/pc_card.js";
import { renderSeatPicker } from "./components/seat_picker.js";
import { createStoryStageController } from "./components/story_feed.js";
import { createDiceDialogController, renderTelegraphCard } from "./components/telegraph_dice.js";
import { renderCampusPanel, renderSetpieceBanner } from "./components/world_drawers.js";
import { el, replace } from "./dom_safe.js";
import { closeDialogSmooth, initPopoverFallback, runViewTransition, wireDialogLightDismiss } from "./overlay_fx.js";
import { getSkin, getState, patch, setPolarity, setVoiceEnginePref, setVoiceFilter, showToast, subscribe, toggleRail } from "./store.js";
import { createTransport } from "./transport.js";

export async function bootCompanion(cfg) {
  initPopoverFallback();
  const root = document.getElementById("app") || document.body;
  patch({ config: cfg });
  let transport = createTransport(cfg);

  const diceDlg = createDiceDialogController({
    getStateFn: getState,
    onSubmitRoll: (id, r) => transport.client.writeRoll(id, r),
  });
  const seatDlg = el("dialog", { class: "sheet-dialog", closedby: "any", "aria-labelledby": "seat-dlg-title" });
  wireDialogLightDismiss(seatDlg);
  document.body.appendChild(seatDlg);

  // Persistent DOM mounts so live Firebase SSE never wipes textarea focus or stops voice dictation!
  const headerMount = el("div", { class: "hdr-mount" });
  const bossMount = el("div", { class: "boss-mount" });
  const railTabsMount = el("div", { class: "rail-tabs" });
  const railBodyMount = el("div", { class: "rail-body" });
  const dockMount = el("nav", { class: "bottom-dock", "aria-label": "Main navigation" });
  const toastMount = el("div", { class: "toast-mount" });
  let mountedShell = false;

  const storyStage = createStoryStageController({
    onSend: async ({ text, tag }) => {
      const st = getState();
      if (!st.seat || st.seat === "party") return;
      const pcName = st.publicState?.pcs?.[st.seat]?.name?.split(" ")[0] || st.seat;
      await transport.client.writeStoryMessage(st.seat, { kind: "player", author_name: pcName, text, tag });
    },
    onOpenDice: () => {
      const st = getState();
      const pcs = Object.keys(st.publicState?.pcs || {});
      const primary = st.seat && st.seat !== "party" && pcs.includes(st.seat) ? st.seat : pcs[0];
      diceDlg.open({ pcId: primary });
    },
    getVoicePrefs: () => ({ engine: getState().voiceEnginePref, filter: getState().voiceFilter }),
    onToggleFilter: () => setVoiceFilter(!getState().voiceFilter),
  });

  const sideRail = el("aside", { class: "side-rail", "aria-label": "Character and schedule" }, bossMount, railTabsMount, railBodyMount);
  const playground = el("main", { class: "playground" }, storyStage.root, sideRail);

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
    if (act === "beat") {
      const id = `m_dm_${Date.now()}`;
      transport.client.setDemoState({
        storyFeed: { ...(st.storyFeed || {}), [id]: { id, kind: "narration", author_id: "dm", author_name: "DM", scene_label: "Day 7 Morning · Chalkboard", text: "Mira folds her arms near the window, breeze catching her sleeve. *\"We can argue in circles or actually ask Thane what drills we need to pass first.\"* What do you do?", tag: "rp", status: "live", created_at: Date.now() } },
      });
    } else if (act === "split") {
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
    h.dataset.mobileTab = st.mobileTab;
    h.dataset.rail = st.railOpen ? "open" : "closed";

    replace(toastMount, st.toast ? el("div", { class: "toast", role: "status", "aria-live": "polite" }, st.toast) : null);

    if (!st.enrolled) {
      mountedShell = false;
      replace(root, renderSeatPicker({
        state: st, isLive: transport.mode === "live",
        onJoin: async (seat, code) => { if (transport.mode === "live") await transport.join(seat, code); runViewTransition(() => patch({ seat, enrolled: true })); },
        onDemo: async () => { transport.client.stop?.(); transport = createTransport({ ...cfg, apiKey: "", databaseURL: "" }); await transport.client.start(); patch({ enrolled: false, demoMode: true }); },
      }), toastMount);
      return;
    }

    if (!mountedShell) {
      replace(root, headerMount, playground, dockMount, toastMount);
      mountedShell = true;
    }

    replace(headerMount, renderHeaderBar({
      state: st, onOpenSeatModal: openSeatModal, onOpenDemoAction: demoAct,
      onSetPolarity: setPolarity, onSetSkin: (sk) => patch({ skinOverride: sk }),
      onToggleRail: toggleRail, onSetVoiceEngine: setVoiceEnginePref,
    }));

    const telNode = renderTelegraphCard({
      state: st,
      onCommitTelegraph: (t) => diceDlg.open({ pcId: t.pc_id, stat: t.stat, rank_mod: t.rank_mod, sync_mod: t.sync_mod || 0, surge_mod: t.surge_mod || 0, tag_mod: t.tag_mod || 0, label: t.action, telegraph_id: t.id }),
      onReplyTelegraph: async (t, dec) => { await transport.client.writeTelegraphReply(t.pc_id, t.id, dec); showToast(`Sent ${dec.toUpperCase()}`); },
    });
    storyStage.update(st, telNode);

    replace(bossMount, renderSetpieceBanner(st));

    const pcs = Object.entries(st.publicState?.pcs || {});
    const primary = st.seat && st.seat !== "party" && st.publicState?.pcs?.[st.seat] ? st.seat : pcs[0]?.[0];
    const partner = pcs.find(([id]) => id !== primary)?.[0] || primary;

    const rTab = st.mobileTab === "campus" ? "campus" : st.railTab;
    replace(railTabsMount, ...[["me", "My Sheet"], ["partner", "Partner"], ["campus", "Campus"]].map(([k, lbl]) => {
      const b = el("button", { type: "button", class: "mode-tab", "aria-pressed": String(rTab === k) }, lbl);
      b.addEventListener("click", () => patch({ railTab: k, mobileTab: k === "campus" ? "campus" : "sheet" }));
      return b;
    }));

    if (rTab === "campus") {
      replace(railBodyMount, renderCampusPanel(st));
    } else {
      const pid = rTab === "partner" ? partner : primary;
      const pc = st.publicState?.pcs?.[pid];
      replace(railBodyMount, pc ? renderPcCard({
        pcId: pid, pc, allItems: st.publicState?.items || {},
        teamSync: st.publicState?.team_sync || null,
        onTapStat: (id, stat) => diceDlg.open({ pcId: id, stat }),
      }) : null);
    }

    replace(dockMount, ...[["story", "Story", "📖"], ["sheet", "Sheet", "✦"], ["campus", "Campus", "◷"], ["roll", "Roll", "🎲"]].map(([k, l, ic]) => {
      const b = el("button", { type: "button", class: "dock-btn", "aria-current": k !== "roll" && st.mobileTab === k ? "page" : undefined },
        el("span", { "aria-hidden": "true" }, ic), el("span", null, l),
        k === "roll" && st.telegraph ? el("span", { class: "dock-dot" }) : null
      );
      b.addEventListener("click", () => {
        if (k === "roll") diceDlg.open({ pcId: primary });
        else patch({ mobileTab: k, ...(k === "campus" ? { railTab: "campus" } : k === "sheet" && st.railTab === "campus" ? { railTab: "me" } : {}) });
      });
      return b;
    }));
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
