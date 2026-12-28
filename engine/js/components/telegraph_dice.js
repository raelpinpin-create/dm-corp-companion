import { bandLabel, createDieSvg, evaluate2d6, formatRollCopy, roll2d6 } from "../dice_2d6.js";
import { el, replace } from "../dom_safe.js";
import { closeDialogSmooth, wireDialogLightDismiss } from "../overlay_fx.js";
import { getSkin, setDiceInputMode, showToast } from "../store.js";

const fmt = (n) => (Number(n) >= 0 ? `+${Number(n)}` : `${Number(n)}`);
const oc = (o) => o === "fail" ? "on-fail" : o === "crit" ? "on-crit" : o === "success" ? "on-success" : "on-partial";

export function renderTelegraphCard({ state, onCommitTelegraph, onReplyTelegraph }) {
  const t = state.telegraph; if (!t) return null;
  const skin = getSkin(), stale = Number(t.state_rev || 0) < Number(state.publicState?.meta?.rev || 0);
  const mine = state.seat === t.pc_id || state.seat === "party";
  const name = state.publicState?.pcs?.[t.pc_id]?.name || t.pc_id;
  const commit = el("button", { type: "button", class: "btn btn-gold", disabled: stale || !mine }, state.diceInputMode === "manual" ? "Commit & Enter 2d6" : "Commit & Roll 2d6");
  const pivot = el("button", { type: "button", class: "btn", disabled: !mine }, "Pivot");
  const cancel = el("button", { type: "button", class: "btn", disabled: !mine }, "Cancel");
  commit.addEventListener("click", () => onCommitTelegraph(t));
  pivot.addEventListener("click", () => onReplyTelegraph(t, "pivot"));
  cancel.addEventListener("click", () => onReplyTelegraph(t, "cancel"));
  return el("section", { class: "peak-frame", "aria-label": "Active Pre-Roll Telegraph" },
    el("div", { class: "peak-inner" },
      el("div", { class: "peak-head" },
        el("div", null, el("span", { class: "mono muted", style: "font-size:.68rem" }, `⚡ ${name.toUpperCase()} · ${String(t.zone || "").toUpperCase()} (${t.cost_summary || "0"})`), el("h2", { class: "peak-title" }, t.action)),
        el("div", { class: "chip-group" },
          el("span", { class: "pill pill-accent mono" }, `${skin.stats?.[t.stat] || t.stat} ${fmt(t.stat_mod)} · Rank ${fmt(t.rank_mod)} · Net ${fmt(t.net_mod)}`),
          t.triggers_burnout ? el("span", { class: "pill pill-burn" }, "⚠ BURNOUT") : t.triggers_warn ? el("span", { class: "pill pill-warn" }, "⚠ 3/4 WARN") : null,
          stale ? el("span", { class: "pill pill-harm" }, "STALE") : null
        )
      ),
      el("p", { style: "font-size:.8rem" }, el("strong", null, "Effect: "), t.effect || "-"),
      el("p", { class: "muted", style: "font-size:.76rem" }, `Always: ${t.always || "None"} • 7–9: ${t.risk_partial || "Twist"} • 6-: ${t.risk_fail || "Stake"}`),
      el("div", { class: "btn-row" }, commit, pivot, cancel)
    )
  );
}

export function renderRecentRolls(state) {
  const list = Object.values(state.recentRolls || {}).filter(Boolean).sort((a, b) => (b.created_at || 0) - (a.created_at || 0)).slice(0, 6);
  if (!list.length) return null;
  const skin = getSkin();
  return el("section", { class: "card" },
    el("h3", { class: "section-head" }, "Recent 2d6 Rolls"),
    el("div", { class: "roll-feed" }, ...list.map((r) =>
      el("div", { class: "roll-item" },
        el("span", null, `${r.source === "manual" ? "✋" : "🎲"} `, el("strong", null, state.publicState?.pcs?.[r.actor]?.name?.split(" ")[0] || r.actor), ` · ${r.label || skin.stats?.[r.stat] || r.stat}`),
        el("span", { class: `band-cell ${oc(r.outcome)}` }, `[${r.dice?.[0]},${r.dice?.[1]}] → ${r.total}`)
      )
    ))
  );
}

export function createDiceDialogController({ getStateFn, onSubmitRoll }) {
  const dlg = el("dialog", { class: "sheet-dialog", closedby: "any", "aria-labelledby": "dice-dlg-title" });
  wireDialogLightDismiss(dlg); document.body.appendChild(dlg);
  let ctx = {}, manualDice = [4, 3], shown = null, rolling = false;

  const chip = (txt, pressed, fn, dis = false) => {
    const b = el("button", { type: "button", class: "chip", disabled: dis, "aria-pressed": String(pressed) }, txt);
    b.addEventListener("click", fn); return b;
  };

  function render() {
    const st = getStateFn(), skin = getSkin(), pcs = st.publicState?.pcs || {};
    const pcId = pcs[ctx.pcId] ? ctx.pcId : (st.seat && st.seat !== "party" ? st.seat : Object.keys(pcs)[0]);
    ctx.pcId = pcId; const pc = pcs[pcId] || {}, sl = skin.stats || { body: "Body", mind: "Mind", craft: "Craft", heart: "Heart" };
    const statMod = Number(pc.stats?.[ctx.stat] ?? 0), burn = (Number(pc.stress) || 0) >= (Number(pc.max_stress) || 4);
    if (burn) ctx.surge_mod = 0;
    const mods = { stat_mod: statMod, rank_mod: ctx.rank_mod, sync_mod: ctx.sync_mod, surge_mod: ctx.surge_mod, tag_mod: ctx.tag_mod };
    const isMan = st.diceInputMode === "manual", res = shown || evaluate2d6({ dice: manualDice, ...mods });

    const dTab = el("button", { type: "button", class: "mode-tab", "aria-pressed": String(!isMan) }, "🎲 Digital 2d6");
    const mTab = el("button", { type: "button", class: "mode-tab", "aria-pressed": String(isMan) }, "✋ Manual / Real");
    dTab.addEventListener("click", () => { setDiceInputMode("digital"); shown = null; render(); });
    mTab.addEventListener("click", () => { setDiceInputMode("manual"); shown = null; render(); });

    const picker = (i, lbl) => {
      const inp = el("input", { type: "number", min: "1", max: "6", value: String(manualDice[i]), "aria-label": lbl, style: "inline-size:52px;min-block-size:34px;text-align:center;border-radius:6px;border:1px solid var(--line-strong);background:var(--bg-0)" });
      inp.addEventListener("input", () => { manualDice[i] = Math.max(1, Math.min(6, parseInt(inp.value, 10) || 1)); shown = null; render(); });
      return el("div", { class: "die-picker" },
        el("div", { style: "display:flex;justify-content:space-between;align-items:center" }, el("span", { class: "card-meta mono" }, lbl), inp),
        el("div", { class: "face-row" }, ...[1, 2, 3, 4, 5, 6].map((f) => {
          const b = el("button", { type: "button", class: "face-btn", "aria-pressed": String(manualDice[i] === f) }, String(f));
          b.addEventListener("click", () => { manualDice[i] = f; shown = null; render(); }); return b;
        }))
      );
    };

    const actBtn = el("button", { type: "button", class: "btn btn-primary", disabled: rolling }, isMan ? "Record Manual 2d6" : "Roll Digital 2d6");
    actBtn.addEventListener("click", async () => {
      if (rolling) return; rolling = true;
      const dice = isMan ? [...manualDice] : roll2d6(), fin = evaluate2d6({ dice, ...mods });
      const payload = {
        roll_id: ctx.telegraph_id ? `r_${ctx.telegraph_id}` : `r_free_${Date.now()}_${Math.floor(Math.random() * 9000 + 1000)}`,
        telegraph_id: ctx.telegraph_id || undefined, label: ctx.label || `${sl[ctx.stat]} Check`,
        dice_mode: "2d6", source: isMan ? "manual" : "digital", dice: fin.dice, stat: ctx.stat, ...mods,
        total: fin.total, outcome: fin.outcome, status: "pending", created_at: Date.now(),
      };
      try {
        const saved = await onSubmitRoll(pcId, payload), settled = evaluate2d6({ dice: saved.dice, ...mods });
        if (!isMan && !window.matchMedia?.("(prefers-reduced-motion:reduce)").matches) {
          for (let i = 0; i < 3; i++) { shown = { ...settled, dice: roll2d6() }; render(); await new Promise((r) => setTimeout(r, 70)); }
        }
        shown = settled; rolling = false; render();
        showToast(`${pc.name?.split(" ")[0] || pcId}: ${settled.total} (${settled.outcome.toUpperCase()})`);
      } catch (err) { rolling = false; render(); showToast(err.message || "Roll failed"); }
    });

    const copyBtn = shown ? el("button", { type: "button", class: "btn" }, "Copy for Chat") : null;
    if (copyBtn) copyBtn.addEventListener("click", async () => {
      await navigator.clipboard?.writeText(formatRollCopy({ actorName: pc.name || pcId, statLabel: sl[ctx.stat], result: shown, mods, source: st.diceInputMode, label: ctx.label })).catch(() => {});
      showToast("Copied roll!");
    });
    const closeBtn = el("button", { type: "button", class: "icon-btn", "aria-label": "Close" }, "✕");
    closeBtn.addEventListener("click", () => closeDialogSmooth(dlg));

    replace(dlg,
      el("div", { class: "dlg-head" }, el("div", null, el("h2", { id: "dice-dlg-title", class: "peak-title" }, ctx.label || `2d6 · ${pc.name?.split(" ")[0] || pcId}`), el("span", { class: "card-meta mono" }, ctx.telegraph_id ? "HIGH-STAKES TELEGRAPH" : "ROUTINE · Z2 · 0 COST")), closeBtn),
      el("div", { class: "dlg-body" },
        el("div", { class: "mode-switch" }, dTab, mTab),
        el("div", { class: "dice-stage" }, createDieSvg(res.dice[0], shown ? res.outcome : ""), createDieSvg(res.dice[1], shown ? res.outcome : ""),
          el("div", { class: "roll-total-box" }, el("div", { class: "roll-total-num" }, shown ? String(res.total) : "?"), el("div", { class: "card-meta mono" }, shown ? bandLabel(res.outcome, res.isSnake, res.isBoxcars) : `Net ${fmt(statMod + ctx.rank_mod + ctx.sync_mod + ctx.surge_mod + ctx.tag_mod)}`))),
        el("div", { class: "bands-bar" }, ...[["fail", "6- / [1,1]"], ["partial", "7–9 Part"], ["success", "10–11 Clean"], ["crit", "12+ / [6,6]"]].map(([k, l]) => el("div", { class: `band-cell${shown?.outcome === k ? " " + oc(k) : ""}` }, l))),
        isMan ? el("div", { class: "manual-pickers" }, picker(0, "DIE 1"), picker(1, "DIE 2")) : null,
        el("div", { class: "mod-grid" },
          el("div", { class: "chip-group" }, ...["body", "mind", "craft", "heart"].map((k) => chip(`${sl[k]} ${fmt(pc.stats?.[k] ?? 0)}`, ctx.stat === k, () => { ctx.stat = k; shown = null; render(); }))),
          el("div", { class: "chip-group" }, ...[[0, "Peer +0"], [-1, "Trained -1"], [-3, "Elite -3"]].map(([v, l]) => chip(l, ctx.rank_mod === v, () => { ctx.rank_mod = v; shown = null; render(); }))),
          el("div", { class: "chip-group" },
            chip("Sync +2", ctx.sync_mod === 2, () => { ctx.sync_mod = ctx.sync_mod === 2 ? 0 : 2; shown = null; render(); }),
            chip(burn ? "Push Locked" : "Push +2", ctx.surge_mod === 2, () => { ctx.surge_mod = ctx.surge_mod === 2 ? 0 : 2; shown = null; render(); }, burn),
            chip("Tag -1", ctx.tag_mod === -1, () => { ctx.tag_mod = ctx.tag_mod === -1 ? 0 : -1; shown = null; render(); })
          )
        ),
        el("div", { class: "btn-row" }, actBtn, copyBtn)
      )
    );
  }
  return {
    open(c = {}) { ctx = { pcId: null, stat: "body", rank_mod: 0, sync_mod: 0, surge_mod: 0, tag_mod: 0, label: "", telegraph_id: null, ...c }; shown = null; render(); if (!dlg.open) dlg.showModal(); },
    close() { closeDialogSmooth(dlg); },
  };
}
