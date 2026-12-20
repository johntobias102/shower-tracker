// views/stats.js — calendar heat map, streaks, month comparison, weekly points, morning vs night.

import { SHOWER_ID, TAGS } from "../config.js";
import { addDays, dateKey, isMorning, parseKey } from "../scoring.js";
import { h, fmtNum } from "../ui.js";

let monthOffset = 0; // 0 = this month, -1 = last month, ...

export function render(root, ctx) {
  const { state } = ctx;
  const { result, today } = state;
  const { days, settings } = state.data;
  const status = (k) => result.dayResults[k]?.status || "none";

  // ---- Calendar heat map for one month ----
  const base = parseKey(today);
  const first = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1, 12);
  const monthName = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = ["S", "M", "T", "W", "T", "F", "S"].map((d) => h("div.dow", d));
  for (let i = 0; i < first.getDay(); i++) cells.push(h("div"));
  for (let d = 1; d <= daysInMonth; d++) {
    const k = dateKey(new Date(first.getFullYear(), first.getMonth(), d, 12));
    const st = status(k);
    const cls = ["cell", st === "shower" || st === "shielded" || st === "missed" ? st : "", k === today ? "today" : ""].filter(Boolean).join(".");
    cells.push(h("div." + cls, { "aria-label": `${k}: ${st === "none" ? "no data" : st}` }, d));
  }
  const nav = (delta) => () => { monthOffset += delta; root.replaceChildren(); render(root, ctx); };

  // ---- Month vs last month ----
  const countShowerDays = (y, m) => {
    let n = 0;
    for (const k in days) {
      const d = parseKey(k);
      if (d.getFullYear() === y && d.getMonth() === m && days[k].entries.some((e) => e.itemId === SHOWER_ID)) n++;
    }
    return n;
  };
  const thisM = countShowerDays(base.getFullYear(), base.getMonth());
  const prev = new Date(base.getFullYear(), base.getMonth() - 1, 1);
  const lastM = countShowerDays(prev.getFullYear(), prev.getMonth());

  // ---- Points by week (last 8 weeks, weeks start Monday) ----
  const weekStart = addDays(today, -((base.getDay() + 6) % 7));
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const start = addDays(weekStart, -7 * w);
    let pts = 0;
    for (let i = 0; i < 7; i++) pts += result.dayResults[addDays(start, i)]?.points || 0;
    weeks.push({ start, pts });
  }
  const max = Math.max(1, ...weeks.map((w) => w.pts));
  const W = 320, H = 140, bw = W / weeks.length;
  const bars = weeks.map((w, i) => {
    const bh = (w.pts / max) * (H - 34);
    const x = i * bw + 6, y = H - 18 - bh;
    const label = parseKey(w.start).toLocaleDateString(undefined, { month: "numeric", day: "numeric" });
    return `<rect class="bar" x="${x}" y="${y}" width="${bw - 12}" height="${bh}" rx="4"><title>${w.pts} points</title></rect>
      <text x="${x + (bw - 12) / 2}" y="${H - 4}" text-anchor="middle">${label}</text>
      <text x="${x + (bw - 12) / 2}" y="${y - 4}" text-anchor="middle">${w.pts || ""}</text>`;
  }).join("");
  const chart = h("div");
  chart.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Points by week">${bars}</svg>`;

  // ---- Morning vs night showers ----
  let am = 0, pm = 0;
  for (const k in days) for (const e of days[k].entries) {
    if (e.itemId === SHOWER_ID) isMorning(e, settings) ? am++ : pm++;
  }
  const total = am + pm;

  root.append(
    h("h1", "Stats"),
    h("div.kpis",
      h("div.kpi", h("b", `🔥 ${result.currentStreak}`), h("span", "Current streak")),
      h("div.kpi", h("b", result.longestStreak), h("span", "Longest streak")),
      h("div.kpi", h("b", fmtNum(result.totalPoints)), h("span", "Lifetime points"))),
    h("div.card",
      h("div.cal-head",
        h("button.icon-btn", { onclick: nav(-1), "aria-label": "Previous month" }, "‹"),
        h("b", monthName),
        h("button.icon-btn", { onclick: nav(1), "aria-label": "Next month", disabled: monthOffset >= 0 }, "›")),
      h("div.cal", cells),
      h("div.legend",
        h("span", h("i", { style: "background:var(--accent)" }), "Shower"),
        h("span", h("i", { style: "background:var(--shield)" }), "Shielded"),
        h("span", h("i", { style: "background:var(--miss-soft);border:1px solid var(--miss)" }), "Missed"))),
    h("div.card",
      h("b", "Shower days"),
      h("div.row", { style: "margin-top:8px" },
        h("div.grow", h("div", { style: "font-size:28px;font-weight:700" }, thisM), h("div.small.muted", "This month")),
        h("div.grow", h("div", { style: "font-size:28px;font-weight:700" }, lastM), h("div.small.muted", "Last month")))),
    h("div.card", h("b", "Points by week"), chart),
    h("div.card",
      h("b", "Shower ratings"),
      result.ratedCount
        ? [h("div.row", { style: "margin-top:8px" },
            h("div.grow", h("div", { style: "font-size:28px;font-weight:700" }, `${(result.ratingSum / result.ratedCount).toFixed(1)} ★`), h("div.small.muted", "Average")),
            h("div.grow", h("div", { style: "font-size:28px;font-weight:700" }, result.ratedCount), h("div.small.muted", "Rated showers"))),
           h("div.chips", Object.entries(result.tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) =>
             h("span.chip", `${TAGS.find((t) => t.id === id)?.label || id} × ${n}`)))]
        : h("p.small.muted", "Rate a shower on Today to see averages and your top tags here.")),
    h("div.card",
      h("b", "Morning vs night showers"),
      h("div.split", total
        ? [h("div.am", { style: `width:${(am / total) * 100}%` }), h("div.pm", { style: `width:${(pm / total) * 100}%` })]
        : null),
      h("div.row.small.muted", h("span.grow", `🌅 Morning ${am}`), h("span", `🌙 Night ${pm}`))),
  );
}
