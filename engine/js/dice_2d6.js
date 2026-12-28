// Pure 2d6 engine (1:1 mirror of state_tx.py) + vector SVG dice + CSPRNG
import { svgEl } from "./dom_safe.js";

const PIP_MAP = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[30, 24], [70, 24], [30, 50], [70, 50], [30, 76], [70, 76]],
};

function randomDieFace() {
  const buf = new Uint32Array(1);
  // Rejection sampling: 4294967292 = 6 * 715827882 (zero modulo bias)
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= 4294967292);
  return (buf[0] % 6) + 1;
}

export function roll2d6() {
  return [randomDieFace(), randomDieFace()];
}

export function evaluate2d6({ dice, stat_mod = 0, rank_mod = 0, sync_mod = 0, surge_mod = 0, tag_mod = 0 }) {
  const d1 = Math.max(1, Math.min(6, Number(dice[0]) || 1));
  const d2 = Math.max(1, Math.min(6, Number(dice[1]) || 1));
  const total = d1 + d2 + Number(stat_mod) + Number(rank_mod) + Number(sync_mod) + Number(surge_mod) + Number(tag_mod);
  let outcome = "partial";
  if (d1 === 1 && d2 === 1) outcome = "fail";
  else if (d1 === 6 && d2 === 6) outcome = "crit";
  else if (total <= 6) outcome = "fail";
  else if (total >= 12) outcome = "crit";
  else if (total >= 10) outcome = "success";
  return { dice: [d1, d2], total, outcome, isSnake: d1 === 1 && d2 === 1, isBoxcars: d1 === 6 && d2 === 6 };
}

export function bandLabel(outcome, isSnake = false, isBoxcars = false) {
  if (isSnake) return "Snake Eyes • Hard Fail!";
  if (isBoxcars) return "Boxcars • Spotlight Crit!";
  if (outcome === "crit") return "Spotlight Crit (12+)";
  if (outcome === "success") return "Clean Success (10–11)";
  if (outcome === "partial") return "Partial Success (7–9)";
  return "Hard Fail (6-)";
}

export function createDieSvg(face, band = "") {
  const f = Math.max(1, Math.min(6, Number(face) || 1));
  const fill = band === "fail" ? "var(--st-harm)" : band === "crit" ? "var(--accent-2)" : "var(--ink-0)";
  const stroke = band === "fail" ? "var(--st-harm)" : band === "crit" ? "var(--accent-2)" : "var(--line-strong)";
  const pips = PIP_MAP[f].map(([cx, cy]) => svgEl("circle", { cx, cy, r: 9.5, fill }));
  return svgEl(
    "svg",
    { class: "die-svg", viewBox: "0 0 100 100", role: "img", "aria-label": `Die ${f}`, "data-band": band || undefined },
    svgEl("rect", { x: 4, y: 4, width: 92, height: 92, rx: 16, fill: "var(--bg-2)", stroke, "stroke-width": 4 }),
    ...pips
  );
}

export function formatRollCopy({ actorName, statLabel, result, mods, source, label }) {
  const fmt = (n) => (n >= 0 ? `+${n}` : `${n}`);
  const parts = [`${statLabel}(${fmt(mods.stat_mod)})`];
  if (mods.rank_mod) parts.push(`Rank(${fmt(mods.rank_mod)})`);
  if (mods.sync_mod) parts.push(`Sync(${fmt(mods.sync_mod)})`);
  if (mods.surge_mod) parts.push(`Push(${fmt(mods.surge_mod)})`);
  if (mods.tag_mod) parts.push(`Tag(${fmt(mods.tag_mod)})`);
  const srcTag = source === "manual" ? "Manual 2d6" : "Digital 2d6";
  const head = label ? `${actorName} — ${label}` : actorName;
  return `🎲 ${head} [${srcTag}]: [${result.dice[0]}][${result.dice[1]}] + ${parts.join(" + ")} = ${result.total} → ${bandLabel(result.outcome, result.isSnake, result.isBoxcars)}`;
}
