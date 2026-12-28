// Boss Break card (hidden when null), Bro-Sync + Narrative Bond cards (0 numeric bars!), World drawers
import { el } from "../dom_safe.js";
import { getSkin } from "../store.js";

function bondDiamonds(stage) {
  const s = Math.max(0, Math.min(3, Number(stage) || 0));
  return [0, 1, 2].map((i) => (i < s ? "◆" : "◇")).join(" ");
}

function actorName(pub, id) {
  return pub?.pcs?.[id]?.name || pub?.npcs?.[id]?.name || id;
}

export function renderSetpieceBanner(state) {
  const sp = state.publicState?.active_setpiece;
  if (!sp) return null;
  const skin = getSkin();
  const cur = Number(sp.progress_current) || 0;
  const max = Math.max(1, Number(sp.progress_max) || 4);
  const pips = [];
  for (let i = 0; i < max; i++) pips.push(el("span", { class: `pip pip-sm ${i < cur ? "on" : ""}` }));
  return el(
    "section",
    { class: "peak-frame", "aria-label": skin.setpiece_label || "Active Setpiece" },
    el("div", { class: "peak-inner" },
      el("div", { class: "peak-head" },
        el("div", null,
          el("span", { class: "mono muted", style: "font-size: 0.68rem" }, `⚠ ${String(skin.setpiece_label || "Boss Encounter").toUpperCase()} · RANK ${sp.rank_mod >= 0 ? `+${sp.rank_mod}` : sp.rank_mod}`),
          el("h2", { class: "peak-title" }, sp.name || "Encounter")
        ),
        el("div", { style: "display: flex; align-items: center; gap: 0.45rem" },
          el("span", { class: "card-meta mono" }, `${skin.progress_label || "Break"} ${cur}/${max}`),
          el("div", { class: "pips" }, ...pips)
        )
      ),
      el("p", { style: "font-size: 0.8rem" },
        el("strong", null, `${skin.hurdle_label || "Gate"}: `), sp.hurdle || "-",
        "  •  ",
        el("strong", null, `${skin.telegraph_label || "Telegraph"}: `), sp.telegraph || "-"
      ),
      el("p", { class: "muted mono", style: "font-size: 0.68rem" },
        `10+ = +1 • 12+ Crit or Z3 Push = +2 • 7–9 = +1 + ${skin.telegraph_label || "Telegraph"} • 6- = 0 + ${skin.telegraph_label || "Telegraph"}`
      )
    )
  );
}

export function renderBondsPanel(state) {
  const pub = state.publicState || {};
  const skin = getSkin();
  const pcs = pub.pcs || {};
  const bonds = Object.values(pub.bonds || {}).filter((b) => b && typeof b === "object");
  const pcSync = [];
  const npcBonds = [];

  for (const b of bonds) {
    const a = b.actor_a;
    const c = b.actor_b;
    if (a in pcs && c in pcs) pcSync.push(b);
    else npcBonds.push(b);
  }

  const labelState = (st) => skin.bond_states?.[st] || st || "Neutral";
  const pillClass = (st) => (st === "In Sync" ? "pill-sync" : st === "Frayed" ? "pill-frayed" : "pill");

  const syncStrip = pcSync.map((b) =>
    el("div", { class: "bro-sync-strip" },
      el("div", { style: "display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem" },
        el("strong", { style: "font-family: var(--font-display)" }, `✦ ${actorName(pub, b.actor_a)} ↔ ${actorName(pub, b.actor_b)}`),
        el("span", { class: "diamonds", "aria-label": `Stage ${b.stage} of 3` }, bondDiamonds(b.stage)),
        el("span", { class: `pill ${pillClass(b.state)}` }, labelState(b.state))
      ),
      el("span", { class: "muted", style: "font-size: 0.74rem" }, b.public_obstacle || "Team Sync (+2 Setup cap)")
    )
  );

  const cards = npcBonds.map((b) => {
    const npcId = b.actor_b in pcs ? b.actor_a : b.actor_b;
    const pcId = b.actor_b in pcs ? b.actor_b : b.actor_a;
    const npc = pub.npcs?.[npcId] || {};
    const obsTxt = b.obstacle_resolved ? `✓ Cleared: ${b.public_obstacle || "Resolved"}` : `🔒 2→3: ${b.public_obstacle || "Unrevealed"}`;
    return el(
      "article",
      { class: "bond-card", dataset: { bond: b.state || "Neutral" } },
      el("div", { class: "bond-head" },
        el("span", { class: "bond-name" }, actorName(pub, npcId)),
        el("span", { class: "diamonds", "aria-label": `Stage ${b.stage} of 3` }, bondDiamonds(b.stage))
      ),
      el("div", { style: "display: flex; flex-wrap: wrap; gap: 0.3rem; align-items: center" },
        el("span", { class: `pill ${pillClass(b.state)}` }, labelState(b.state)),
        el("span", { class: "card-meta" }, `w/ ${actorName(pub, pcId).split(" ")[0]} · ${npc.profile?.standing || ""}`)
      ),
      b.last_beat ? el("p", { class: "bond-beat" }, b.last_beat) : null,
      el("p", { class: "bond-obs" }, obsTxt)
    );
  });

  return el("div", { style: "display: grid; gap: 0.65rem" },
    el("h2", { class: "section-head" }, "Team Sync & Narrative Bonds (Zero Numeric Bars)"),
    ...syncStrip,
    el("div", { class: "bonds-grid" }, ...cards)
  );
}

export function renderWorldPanel(state) {
  const pub = state.publicState || {};
  const skin = getSkin();
  const curDay = Number(pub.campaign?.current_day || 1);
  const clocks = pub.clocks || [];
  const cals = pub.calendar_commitments || [];
  const quests = pub.quests || [];
  const npcs = Object.entries(pub.npcs || {}).filter(([, n]) => n && n.status !== "retired");

  const clockCards = clocks.map((c) => {
    const cur = Number(c.current) || 0;
    const max = Math.max(1, Number(c.max) || 4);
    const pips = [];
    for (let i = 0; i < max; i++) pips.push(el("span", { class: `pip pip-sm ${i < cur ? "on" : ""}` }));
    return el("div", { class: "card" },
      el("div", { class: "peak-head" },
        el("strong", { class: "card-title" }, c.title || c.id),
        el("span", { class: "mono card-meta" }, `${cur}/${max}`)
      ),
      el("div", { class: "pips" }, ...pips)
    );
  });

  const calCards = cals.map((c) => {
    const due = Number(c.next_due_day || 0);
    const tag = due === curDay ? el("span", { class: "pill pill-gold" }, "TODAY") : due === curDay + 1 ? el("span", { class: "pill pill-accent" }, "NEXT") : null;
    return el("div", { class: "card" },
      el("div", { class: "peak-head" }, el("strong", { class: "card-title" }, c.title), tag),
      el("span", { class: "card-meta mono" }, `Day ${due} ${c.due_slot || ""} · ${c.location || ""}`),
      c.public_notes ? el("p", { style: "font-size: 0.76rem", class: "muted" }, c.public_notes) : null
    );
  });

  const castList = npcs.map(([, n]) =>
    el("li", { class: "power-row", style: "grid-template-columns: 1fr" },
      el("div", { class: "peak-head" },
        el("strong", null, n.name),
        el("span", { class: "card-meta mono" }, `${n.location || "?"}`)
      ),
      n.public_summary ? el("span", { class: "muted" }, n.public_summary) : null
    )
  );

  const questList = quests.map((q) =>
    el("li", { class: "power-row", style: "grid-template-columns: 1fr" },
      el("strong", null, q.title || q.id),
      q.summary ? el("span", { class: "muted" }, q.summary) : null
    )
  );

  return el("div", { style: "display: grid; gap: 0.75rem" },
    clockCards.length ? el("div", { style: "display: grid; gap: 0.4rem" },
      el("h2", { class: "section-head" }, "Public Threat Clocks"),
      el("div", { class: "world-grid" }, ...clockCards)
    ) : null,
    el("div", { style: "display: grid; gap: 0.4rem" },
      el("h2", { class: "section-head" }, skin.profile_labels?.schedule || "Schedule & Calendar"),
      el("div", { class: "world-grid" }, ...calCards)
    ),
    el("details", { class: "acc", name: "world-acc" },
      el("summary", null, `Active Mysteries & Threads (${questList.length})`),
      el("ul", { class: "acc-body" }, ...questList)
    ),
    el("details", { class: "acc", name: "world-acc" },
      el("summary", null, `Active Cast (${castList.length})`),
      el("ul", { class: "acc-body" }, ...castList)
    )
  );
}
