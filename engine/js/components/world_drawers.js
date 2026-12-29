// Zero-Spoiler Companion Panels: Boss Break (when live) + Clubs/Calendar + Minimal People Met (ZERO bonds/clocks/quests!)
import { el } from "../dom_safe.js";
import { getSkin } from "../store.js";

export function renderSetpieceBanner(state) {
  const sp = state.publicState?.active_setpiece;
  if (!sp) return null;
  const skin = getSkin();
  const cur = Number(sp.progress_current) || 0, max = Math.max(1, Number(sp.progress_max) || 4);
  const pips = Array.from({ length: max }, (_, i) => el("span", { class: `pip pip-sm ${i < cur ? "on" : ""}` }));
  return el("section", { class: "peak-frame", "aria-label": skin.setpiece_label || "Active Encounter" },
    el("div", { class: "peak-inner" },
      el("div", { class: "peak-head" },
        el("div", null,
          el("span", { class: "mono muted", style: "font-size:.68rem" }, `⚠ ${String(skin.setpiece_label || "Encounter").toUpperCase()} · RANK ${sp.rank_mod >= 0 ? `+${sp.rank_mod}` : sp.rank_mod}`),
          el("h2", { class: "peak-title" }, sp.name || "Encounter")
        ),
        el("div", { style: "display:flex;align-items:center;gap:.45rem" },
          el("span", { class: "card-meta mono" }, `${skin.progress_label || "Break"} ${cur}/${max}`),
          el("div", { class: "pips" }, ...pips)
        )
      ),
      el("p", { style: "font-size:.8rem" }, el("strong", null, `${skin.hurdle_label || "Gate"}: `), sp.hurdle || "-", " • ", el("strong", null, `${skin.telegraph_label || "Telegraph"}: `), sp.telegraph || "-"),
      el("p", { class: "muted mono", style: "font-size:.68rem" }, `10+ = +1 • 12+ Crit or Z3 Push = +2 • 7–9 = +1 + ${skin.telegraph_label || "Telegraph"} • 6- = 0 + ${skin.telegraph_label || "Telegraph"}`)
    )
  );
}

export function renderCampusPanel(state) {
  const pub = state.publicState || {}, skin = getSkin();
  const curDay = Number(pub.campaign?.current_day || 1);
  const cals = pub.calendar_commitments || [];
  const people = pub.cast_directory || [];

  const calCards = cals.map((c) => {
    const due = Number(c.next_due_day || 0);
    const badge = due === curDay ? el("span", { class: "pill pill-gold" }, "TODAY") : due === curDay + 1 ? el("span", { class: "pill pill-accent" }, "NEXT") : null;
    return el("div", { class: "card" },
      el("div", { class: "peak-head" }, el("strong", { class: "card-title" }, c.title), badge),
      el("span", { class: "card-meta mono" }, `Day ${due} ${c.due_slot || ""}${c.time_label ? ` · ${c.time_label}` : ""}`),
      c.location ? el("span", { class: "muted", style: "font-size:.75rem" }, c.location) : null
    );
  });

  const peopleRows = people.map((n) =>
    el("li", { class: "power-row", style: "grid-template-columns:1fr" },
      el("div", { class: "peak-head" },
        el("strong", null, n.name),
        el("span", { class: "card-meta mono" }, [n.cohort, n.standing].filter(Boolean).join(" · "))
      ),
      n.base ? el("span", { class: "muted", style: "font-size:.73rem" }, n.base) : null
    )
  );

  return el("div", { style: "display:grid;gap:.75rem" },
    el("h2", { class: "section-head" }, skin.profile_labels?.schedule || "Schedule & Calendar"),
    el("div", { class: "world-grid" }, ...calCards),
    peopleRows.length ? el("details", { class: "acc" },
      el("summary", null, `People Met (${peopleRows.length})`),
      el("ul", { class: "acc-body" }, ...peopleRows)
    ) : null
  );
}
