// views/stats.js — Week / Month / Year stats: tiles, calendar, trend chart,
// your shower rhythm (time of day and gap between showers), ratings, and share cards.

import { SHOWER_ID, TAGS, BADGES } from "../config.js";
import { addDays, dateKey, isMorning, parseKey, showerTime } from "../scoring.js";
import { shareCard } from "../share.js";
import { h, fmtNum, fmtDate } from "../ui.js";

let range = "month"; // week | month | year
let offset = 0;      // 0 = current period, -1 = previous, ...

const svgBox = (inner, W, H, label) => {
  const d = h("div");
  d.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${label}">${inner}</svg>`;
  return d;
};
function bars(items, { W = 320, H = 130, fmt = (v) => v || "" } = {}) {
  const max = Math.max(1, ...items.map((i) => i.v));
  const bw = W / items.length;
  return items.map((it, i) => {
    const gap = Math.min(6, bw * 0.15);
    const bh = (it.v / max) * (H - 34);
    const x = i * bw + gap, w = bw - 2 * gap, y = H - 18 - bh;
    return `<rect class="bar" x="${x}" y="${y}" width="${w}" height="${bh}" rx="3"></rect>
      <text x="${x + w / 2}" y="${H - 4}" text-anchor="middle">${it.label}</text>
      ${it.v ? `<text x="${x + w / 2}" y="${y - 4}" text-anchor="middle">${fmt(it.v)}</text>` : ""}`;
  }).join("");
}

// The period being shown: { start, end, title }.
function period(today) {
  const base = parseKey(today);
  if (range === "week") {
    const start = addDays(today, -((base.getDay() + 6) % 7) + 7 * offset);
    const end = addDays(start, 6);
    return { start, end, title: `${fmtDate(start, { month: "short", day: "numeric" })} – ${fmtDate(end, { month: "short", day: "numeric" })}` };
  }
  if (range === "year") {
    const y = base.getFullYear() + offset;
    return { start: `${y}-01-01`, end: `${y}-12-31`, title: String(y) };
  }
  const first = new Date(base.getFullYear(), base.getMonth() + offset, 1, 12);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12);
  return { start: dateKey(first), end: dateKey(last), title: first.toLocaleDateString(undefined, { month: "long", year: "numeric" }) };
}

// Everything the tiles and charts need for one period.
function summarize(state, start, end) {
  const { days, settings, gear } = state.data;
  const { result, today } = state;
  const s = { elapsed: 0, showers: 0, showerDays: 0, points: 0, rated: 0, ratingSum: 0,
    am: 0, pm: 0, hours: new Array(24).fill(0), times: [], tags: {}, gear: {}, longest: 0, perDay: [] };
  // Days before you started tracking don't count against you.
  const firstDay = Object.keys(days).sort()[0] || today;
  for (let k = start; k <= end; k = addDays(k, 1)) {
    const entries = days[k]?.entries || [];
    const r = result.dayResults[k];
    if (k <= today && k >= firstDay) s.elapsed++;
    const showers = entries.filter((e) => e.itemId === SHOWER_ID);
    s.perDay.push({ k, points: r?.points || 0, showers: showers.length });
    if (!entries.length) continue;
    s.points += r?.points || 0;
    if (r) s.longest = Math.max(s.longest, r.streak || 0);
    if (showers.length) s.showerDays++;
    for (const e of showers) {
      s.showers++;
      const t = showerTime(e);
      s.hours[t.getHours()]++;
      s.times.push(t.getTime());
      if (isMorning(e, settings)) s.am++; else s.pm++;
      (e.tags || []).forEach((tg) => { s.tags[tg] = (s.tags[tg] || 0) + 1; });
      (e.gear || []).forEach((g) => { s.gear[g] = (s.gear[g] || 0) + 1; });
    }
    const rating = Math.max(0, ...showers.map((e) => e.rating || 0));
    if (rating) { s.rated++; s.ratingSum += rating; }
  }
  s.times.sort((a, b) => a - b);
  const gaps = s.times.slice(1).map((t, i) => (t - s.times[i]) / 3600e3);
  s.avgGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
  s.peakHour = s.showers ? s.hours.indexOf(Math.max(...s.hours)) : null;
  const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1])[0];
  const tg = top(s.gear);
  s.topGear = tg ? gear.find((g) => g.id === tg[0])?.name : null;
  return s;
}

const hourLabel = (hr) => new Date(2000, 0, 1, hr).toLocaleTimeString(undefined, { hour: "numeric" });

export function render(root, ctx) {
  const { state } = ctx;
  const { result, today } = state;
  if (state.statsJump) { ({ range, offset } = state.statsJump); state.statsJump = null; }
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const p = period(today);
  const s = summarize(state, p.start, p.end);
  const status = (k) => result.dayResults[k]?.status || "none";

  // ---- Range picker and period navigation ----
  const seg = h("div.seg", ["week", "month", "year"].map((r) =>
    h("button", { "aria-pressed": String(r === range), onclick: () => { range = r; offset = 0; redraw(); } }, r[0].toUpperCase() + r.slice(1))));
  const nav = h("div.cal-head",
    h("button.icon-btn", { onclick: () => { offset--; redraw(); }, "aria-label": "Previous" }, "‹"),
    h("b", p.title),
    h("button.icon-btn", { onclick: () => { offset++; redraw(); }, "aria-label": "Next", disabled: offset >= 0 }, "›"));

  // ---- Tiles ----
  const tile = (v, label) => h("div.tile", h("b", v), h("span", label));
  const tiles = h("div.tiles",
    tile(s.showers, "Showers"),
    tile(s.elapsed ? (s.showers / s.elapsed).toFixed(2) : "0", "Showers per day"),
    tile(`${s.showerDays}/${s.elapsed}`, "Shower days"),
    tile(s.rated ? `${(s.ratingSum / s.rated).toFixed(1)} ★` : "—", "Average rating"),
    tile(fmtNum(s.points), "Points"),
    tile(s.longest, "Best streak in this period"));

  // ---- Calendar (week and month) or showers per month (year) ----
  const monthly = (field) => {
    const y = Number(p.start.slice(0, 4));
    return Array.from({ length: 12 }, (_, m) => {
      const prefix = `${y}-${String(m + 1).padStart(2, "0")}`;
      return { label: new Date(y, m, 1).toLocaleDateString(undefined, { month: "narrow" }),
        v: s.perDay.filter((d) => d.k.startsWith(prefix)).reduce((a, d) => a + d[field], 0) };
    });
  };
  let calendar;
  if (range === "year") {
    calendar = h("div.card", h("b", "Showers by month"), svgBox(bars(monthly("showers")), 320, 130, "Showers by month"));
  } else {
    const cells = ["S", "M", "T", "W", "T", "F", "S"].map((d) => h("div.dow", d));
    for (let i = 0; i < parseKey(p.start).getDay(); i++) cells.push(h("div"));
    for (let k = p.start; k <= p.end; k = addDays(k, 1)) {
      const st = status(k);
      const cls = ["cell", ["shower", "shielded", "missed"].includes(st) ? st : "", k === today ? "today" : ""].filter(Boolean).join(".");
      cells.push(h("div." + cls, { "aria-label": `${k}: ${st === "none" ? "no data" : st}` }, parseKey(k).getDate()));
    }
    calendar = h("div.card",
      h("div.cal", cells),
      h("div.legend",
        h("span", h("i", { style: "background:var(--accent)" }), "Shower"),
        h("span", h("i", { style: "background:var(--shield)" }), "Shielded"),
        h("span", h("i", { style: "background:var(--miss-soft);border:1px solid var(--miss)" }), "Missed")));
  }

  // ---- Points trend: per day (week), per week (month), per month (year) ----
  let trendItems;
  if (range === "week") trendItems = s.perDay.map((d) => ({ label: fmtDate(d.k, { weekday: "narrow" }), v: d.points }));
  else if (range === "month") {
    trendItems = [];
    for (let i = 0; i < s.perDay.length; i += 7) {
      const chunk = s.perDay.slice(i, i + 7);
      trendItems.push({ label: String(parseKey(chunk[0].k).getDate()), v: chunk.reduce((a, d) => a + d.points, 0) });
    }
  } else trendItems = monthly("points");

  // ---- Rhythm: when you shower, and how long between showers ----
  const rhythm = h("div.card",
    h("b", "Your rhythm"),
    s.showers
      ? [h("p.small", { style: "margin:6px 0" },
          `Usually around ${hourLabel(s.peakHour)}`,
          s.avgGap ? ` · ${s.avgGap.toFixed(1)} hours between showers on average` : ""),
         svgBox(bars(s.hours.map((v, i) => ({ label: ["12a", "", "", "", "", "", "6a", "", "", "", "", "", "12p", "", "", "", "", "", "6p"][i] || "", v })), { H: 110, fmt: () => "" }), 320, 110, "Showers by hour of day"),
         h("div.split", h("div.am", { style: `width:${(s.am / s.showers) * 100}%` }), h("div.pm", { style: `width:${(s.pm / s.showers) * 100}%` })),
         h("div.row.small.muted", h("span.grow", `🌅 Morning ${s.am}`), h("span", `🌙 Night ${s.pm}`))]
      : h("p.small.muted", "No showers in this period yet."));

  // ---- Ratings and tags ----
  const tagList = Object.entries(s.tags).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const ratings = h("div.card",
    h("b", "Ratings and tags"),
    tagList.length
      ? h("div.chips", tagList.map(([id, n]) => h("span.chip", `${TAGS.find((t) => t.id === id)?.label || id} × ${n}`)))
      : h("p.small.muted", "Rate and tag a shower from its day to see your top tags here."),
    s.topGear ? h("p.small", { style: "margin:8px 0 0" }, `Most-used gear: ${s.topGear}`) : null);

  // ---- Share cards ----
  const earnedDate = (b) => state.data.badges[b.id] || result.badgeDates[b.id] || "";
  const shareStreak = () => shareCard({
    title: "Current streak", bigEmoji: "🔥", big: String(result.currentStreak), bigLabel: result.currentStreak === 1 ? "day" : "days",
    rows: [["Longest streak", `${result.longestStreak} days`], ["Level", `${result.level.level} · ${result.level.name}`],
      ["Lifetime showers", fmtNum(result.totalShowers || 0)], ["Shields", String(result.shields)],
      ["Badges", String(BADGES.filter(earnedDate).length)]],
    footer: fmtDate(today, { month: "long", day: "numeric", year: "numeric" }),
  }, "streak.png");
  const year = p.start.slice(0, 4);
  const shareYear = () => shareCard({
    title: `My ${year} in showers`, bigEmoji: "🚿", big: String(s.showers), bigLabel: s.showers === 1 ? "shower" : "showers",
    rows: [["Shower days", `${s.showerDays} of ${s.elapsed}`], ["Best streak", `${s.longest} days`],
      ["Average rating", s.rated ? `${(s.ratingSum / s.rated).toFixed(1)} ★` : "—"], ["Usual time", s.peakHour !== null ? hourLabel(s.peakHour) : "—"],
      ["Favorite gear", s.topGear || "—"], ["Badges earned", String(BADGES.filter((b) => earnedDate(b).startsWith(year)).length)]],
    footer: `Level ${result.level.level} · ${result.level.name}`,
  }, `year-in-review-${year}.png`);

  root.append(...[
    h("h1", "Stats"),
    h("div.kpis",
      h("div.kpi", h("b", `🔥 ${result.currentStreak}`), h("span", "Current streak")),
      h("div.kpi", h("b", result.longestStreak), h("span", "Longest streak")),
      h("div.kpi", h("b", fmtNum(result.totalPoints)), h("span", "Lifetime points"))),
    h("div.share-row",
      h("button.secondary", { onclick: shareStreak }, "📤 Share streak"),
      range === "year" ? h("button.secondary", { onclick: shareYear }, `📤 ${year} in review`) : null),
    seg,
    nav,
    tiles,
    calendar,
    h("div.card", h("b", range === "week" ? "Points by day" : range === "month" ? "Points by week" : "Points by month"),
      svgBox(bars(trendItems, { fmt: (v) => fmtNum(v) }), 320, 130, "Points trend")),
    rhythm,
    ratings,
  ].filter(Boolean));
}
