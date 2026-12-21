// views/stats.js — your profile: level, showering since, tiles with trends
// against the previous period, calendar, points trend, rhythm (time, rating,
// gap), tags, month shelves, top badges and share cards.

import { SHOWER_ID, TAGS, BADGES, EVENTS, GEAR_CATEGORIES } from "../config.js";
import { addDays, dateKey, isMorning, parseKey, showerTime, spending, spendByItem, itemEvery, itemStreak, usedCost } from "../scoring.js";
import { setSetting } from "../db.js";
import { shareCard } from "../share.js";
import { h, fmtNum, fmtDate, fmtMoney } from "../ui.js";

let range = "month"; // week | month | year
let offset = 0;      // 0 = current period, -1 = previous, ...
let rhythmMode = "time"; // time | rating | gap
let spendMode = "bought"; // bought | used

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
function period(today, off = offset) {
  const offset = off;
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
    am: 0, pm: 0, hours: new Array(24).fill(0), times: [], tags: {}, gear: {}, longest: 0, perDay: [],
    minutes: [], lengths: [], cold: 0, hot: 0, ratings: [0, 0, 0, 0, 0], itemDays: {}, spend: {}, spendTotal: 0 };
  // Gear bought in this period, by category.
  for (const g of gear) for (const b of g.purchases || []) {
    if (b.date < start || b.date > end) continue;
    const price = Number(b.price) || 0;
    s.spend[g.category] = (s.spend[g.category] || 0) + price;
    s.spendTotal += price;
  }
  // Days before you started tracking don't count against you.
  const firstDay = Object.keys(days).sort()[0] || today;
  for (let k = start; k <= end; k = addDays(k, 1)) {
    const entries = days[k]?.entries || [];
    const r = result.dayResults[k];
    if (k <= today && k >= firstDay) s.elapsed++;
    const showers = entries.filter((e) => e.itemId === SHOWER_ID);
    s.perDay.push({ k, points: r?.points || 0, showers: showers.length });
    if (!entries.length) continue;
    for (const id of new Set(entries.map((e) => e.itemId))) s.itemDays[id] = (s.itemDays[id] || 0) + 1;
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
      if (e.minutes) {
        s.minutes.push(e.minutes);
        s.lengths.push({ min: e.minutes, am: isMorning(e, settings), timed: !!e.timed,
          cold: e.temp === "cold" || (e.tags || []).includes("cold_finish") });
      }
      if (e.temp === "cold") s.cold++;
      if (e.temp === "hot") s.hot++;
    }
    const rating = Math.max(0, ...showers.map((e) => e.rating || 0));
    if (rating) { s.rated++; s.ratingSum += rating; s.ratings[rating - 1]++; }
  }
  s.times.sort((a, b) => a - b);
  const gaps = s.times.slice(1).map((t, i) => (t - s.times[i]) / 3600e3);
  s.avgGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
  s.gaps = gaps;
  s.avgMin = s.minutes.length ? s.minutes.reduce((a, b) => a + b, 0) / s.minutes.length : null;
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

  // ---- Tiles, each with a trend against the previous period ----
  const prevP = period(today, offset - 1);
  const ps = summarize(state, prevP.start, prevP.end);
  const perWeek = (x) => (x.elapsed ? (x.showers / x.elapsed) * 7 : 0);
  const avgR = (x) => (x.rated ? x.ratingSum / x.rated : null);
  const trend = (now, before, { better = "up", digits = 1, unit = "", money = false } = {}) => {
    if (now === null || before === null || !ps.elapsed) return null;
    const d = now - before;
    if (Math.abs(d) < Math.pow(10, -digits) / 2) return h("em.flat", "same as last " + range);
    const good = (d > 0) === (better === "up");
    return h("em" + (good ? ".up" : ".down"), `${d > 0 ? "▲" : "▼"} ${money ? fmtMoney(Math.abs(d), true) : Math.abs(d).toFixed(digits) + unit}`);
  };
  const sp = spending(state.data.gear, result.gearUse, result.totalShowers, today);
  const usedGear = Object.keys(s.gear).length;
  const tile = (v, label, tr) => h("div.tile", h("b", v), h("span", label), tr || null);
  const tiles = h("div.tiles",
    tile(s.showers, `Showers · ${s.showerDays}/${s.elapsed} days`, trend(s.showers, ps.showers, { digits: 0 })),
    tile(perWeek(s).toFixed(1), "Showers per week", trend(perWeek(s), perWeek(ps))),
    tile(avgR(s) ? `${avgR(s).toFixed(1)} ★` : "—", "Average rating", trend(avgR(s), avgR(ps))),
    tile(s.avgMin ? `${Math.round(s.avgMin)} min` : "—", "Average length", trend(s.avgMin, ps.avgMin, { better: "down", digits: 0, unit: " min" })),
    tile(s.peakHour !== null ? hourLabel(s.peakHour) : "—", "Usual time"),
    tile(s.cold || s.hot ? `🥶 ${s.cold} · ♨️ ${s.hot}` : "—", "Cold vs hot"),
    tile(usedGear, "Gear used"),
    tile(s.spendTotal && s.elapsed ? fmtMoney(s.spendTotal / s.elapsed) : "—", "Gear spend per day", trend(s.elapsed ? s.spendTotal / s.elapsed : null, ps.elapsed ? ps.spendTotal / ps.elapsed : null, { better: "down", money: true })));

  // ---- Routine breakdown: how often each item got done ----
  const { items } = state.data;
  const breakdown = h("div.card",
    h("div.row", h("b.grow", "Routine breakdown"), h("span.small.muted", `${s.elapsed} day${s.elapsed === 1 ? "" : "s"}`)),
    h("ul.bd", items.filter((i) => i.active || s.itemDays[i.id]).map((i) => {
      const n = i.id === SHOWER_ID ? s.showers : s.itemDays[i.id] || 0;
      // Share of the times it was due: every day for daily items, every N days for the rest.
      const every = i.id === SHOWER_ID ? 1 : itemEvery(i);
      const due = Math.max(1, Math.floor(s.elapsed / every));
      const pct = s.elapsed ? Math.min(100, (n / due) * 100) : 0;
      const st = itemStreak(state.data.days, i, today);
      return h("li",
        h("div.row", h("span.grow", i.id === SHOWER_ID ? `🚿 ${i.name}` : i.name,
          st.current > 1 ? h("span.streak-chip", { title: `Best ${st.best}` }, ` 🔥${st.current}`) : null),
          h("b", `${n}×`), h("span.small.muted", { style: "min-width:64px;text-align:right" }, every === 1 ? `${Math.round(pct)}% of days` : `${Math.round(pct)}% on pace`)),
        h("div.level-bar.thin", h("div", { style: `width:${pct}%;background:var(--good)` })));
    })));

  // ---- Spending by category in this period ----
  // Bought: what you paid in this period. Used: what you went through, each
  // purchase spread over the days it lasted.
  const used = usedCost(state.data.gear, state.data.days, p.start, p.end < today ? p.end : today, today);
  const usedPrev = usedCost(state.data.gear, state.data.days, prevP.start, prevP.end, today);
  const src = spendMode === "used" ? { by: used.byCategory, total: used.total, prev: usedPrev.total } : { by: s.spend, total: s.spendTotal, prev: ps.spendTotal };
  const cats = GEAR_CATEGORIES.filter((c) => src.by[c.id] >= 0.005).sort((a, b) => src.by[b.id] - src.by[a.id]);
  const maxSpend = Math.max(1, ...cats.map((c) => src.by[c.id]));
  const spendCard = h("div.card",
    h("div.row", h("b.grow", "Spending"), h("b", fmtMoney(src.total)), trend(src.total, src.prev, { better: "down", money: true })),
    h("div.seg.small-seg", [["bought", "Bought"], ["used", "Used"]].map(([id, label]) =>
      h("button", { "aria-pressed": String(spendMode === id), onclick: () => { spendMode = id; redraw(); } }, label))),
    spendMode === "used" ? h("p.small.muted", { style: "margin:4px 0" }, "What you went through: each purchase spread over the days it lasted.") : null,
    cats.length
      ? h("ul.bd", cats.map((c) => h("li",
          h("div.row", h("span.grow", `${c.emoji} ${c.label}`), h("b", fmtMoney(src.by[c.id])),
            h("span.small.muted", { style: "min-width:64px;text-align:right" }, `${Math.round((src.by[c.id] / src.total) * 100)}%`)),
          h("div.level-bar.thin", h("div", { style: `width:${(src.by[c.id] / maxSpend) * 100}%` })))))
      : h("p.small.muted", spendMode === "used" ? "Nothing to spread yet. Add purchases on the Gear tab." : "No gear bought in this period. Add purchases on the Gear tab."),
    (() => {
      // By checklist item: each purchase shared between the items its gear is used with.
      const byItem = spendByItem(state.data.gear, items, p.start, p.end);
      const rows = items.filter((i) => byItem[i.id]).sort((a, b) => byItem[b.id] - byItem[a.id]);
      if (!rows.length) return null;
      return [h("div.lbl", { style: "margin-top:10px" }, "By routine item"),
        h("ul.bd", rows.map((i) => {
          const n = i.id === SHOWER_ID ? s.showers : s.itemDays[i.id] || 0;
          return h("li", h("div.row", h("span.grow", i.name), h("b", fmtMoney(byItem[i.id])),
            h("span.small.muted", { style: "min-width:64px;text-align:right" }, n ? `${fmtMoney(byItem[i.id] / n)}/use` : "—")));
        }))];
    })(),
    (() => {
      // Average per month over the calendar days so far in this period.
      const end = p.end < today ? p.end : today;
      const calDays = Math.round((parseKey(end) - parseKey(p.start)) / 864e5) + 1;
      return range === "year" && s.spendTotal && calDays >= 28
        ? h("p.small.muted", { style: "margin:8px 0 0" }, `About ${fmtMoney((s.spendTotal / calDays) * 30.4)} a month this year`) : null;
    })());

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
        h("span", h("i", { style: "background:var(--accent)" }), "Done"),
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

  // ---- Rhythm: when you shower, how you rate it, and the gap between showers ----
  const modeSeg = h("div.seg", [["time", "Time"], ["rating", "Rating"], ["gap", "Gap"]].map(([id, label]) =>
    h("button", { "aria-pressed": String(rhythmMode === id), onclick: () => { rhythmMode = id; redraw(); } }, label)));
  let rhythmBody;
  if (!s.showers) rhythmBody = h("p.small.muted", "Nothing logged in this period yet.");
  else if (rhythmMode === "time") {
    rhythmBody = [h("p.small", { style: "margin:6px 0" }, `Usually around ${hourLabel(s.peakHour)}`),
      svgBox(bars(s.hours.map((v, i) => ({ label: ["12a", "", "", "", "", "", "6a", "", "", "", "", "", "12p", "", "", "", "", "", "6p"][i] || "", v })), { H: 110, fmt: () => "" }), 320, 110, "Showers by hour of day"),
      h("div.split", h("div.am", { style: `width:${(s.am / s.showers) * 100}%` }), h("div.pm", { style: `width:${(s.pm / s.showers) * 100}%` })),
      h("div.row.small.muted", h("span.grow", `🌅 Morning ${s.am}`), h("span", `🌙 Night ${s.pm}`))];
  } else if (rhythmMode === "rating") {
    rhythmBody = s.rated
      ? [h("p.small", { style: "margin:6px 0" }, `${s.rated} rated · average ${avgR(s).toFixed(1)} ★`),
         svgBox(bars(s.ratings.map((v, i) => ({ label: `${i + 1}★`, v }))), 320, 130, "Ratings")]
      : h("p.small.muted", "Rate a shower in its details sheet to see this.");
  } else {
    const buckets = [["< 20h", 0, 20], ["20–28h", 20, 28], ["28–48h", 28, 48], ["2–3 days", 48, 72], ["3+ days", 72, 1e9]];
    rhythmBody = s.gaps.length
      ? [h("p.small", { style: "margin:6px 0" }, `${s.avgGap.toFixed(1)} hours between showers on average`),
         svgBox(bars(buckets.map(([label, lo, hi]) => ({ label, v: s.gaps.filter((g) => g >= lo && g < hi).length }))), 320, 130, "Gaps between showers")]
      : h("p.small.muted", "Two showers in this period are needed for this.");
  }
  const rhythm = h("details.card.fold", h("summary", h("b", "Your rhythm"), h("span.small.muted", s.showers ? ` · usually ${hourLabel(s.peakHour)}` : "")), modeSeg, rhythmBody);

  // ---- Month shelves and top badges ----
  const shelves = EVENTS.filter((ev) => result.events[ev.id]?.doors).reverse();
  const shelfCard = shelves.length ? h("details.card.fold",
    h("summary", h("b", "Month shelves"), h("span.small.muted", ` · ${shelves.length}`)),
    h("ul.summary", shelves.map((ev) => {
      const er = result.events[ev.id];
      return h("li", h("span", { style: "font-size:22px" }, ev.emoji), h("span.grow", ev.name, h("span.small.muted.block",
        ev.days.filter((d) => er.days[d.date]?.door).map((d) => d.reward).join(""))),
        h("span.small.muted", `${er.doors}/${ev.days.length}`));
    }))) : null;
  const earnedList = BADGES.filter((b) => state.data.badges[b.id] || result.badgeDates[b.id]);
  const tierRank = { legendary: 0, epic: 1, rare: 2, common: 3 };
  const recent = [...earnedList].sort((a, b) => {
    const da = state.data.badges[a.id] || result.badgeDates[a.id], db = state.data.badges[b.id] || result.badgeDates[b.id];
    return da < db ? 1 : da > db ? -1 : tierRank[a.tier] - tierRank[b.tier];
  });
  const topBadges = h("button.card.top-badges", { onclick: () => ctx.go("badges") },
    h("div.row", h("b.grow", `Badges (${earnedList.length})`), h("span.small.muted", "See all ›")),
    earnedList.length ? h("div.badge-peek",
      recent.slice(0, 3).map((b) => h("span.peek", h("span.peek-ico.t-" + b.tier, b.emoji), h("span.peek-name", b.name))),
      recent.length > 3 ? h("span.peek", h("span.peek-ico.more", `+${recent.length - 3}`), h("span.peek-name", "More")) : null)
      : h("p.small.muted", "None yet."));

  // ---- Ratings and tags ----
  const tagList = Object.entries(s.tags).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const ratings = h("details.card.fold",
    h("summary", h("b", "Tags and gear"), h("span.small.muted", tagList.length ? ` · ${tagList.length} tags` : "")),
    tagList.length
      ? h("div.chips", tagList.map(([id, n]) => h("span.chip", `${[...TAGS, ...(state.data.settings.customTags || [])].find((t) => t.id === id)?.label || id} × ${n}`)))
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

  const firstDay = Object.keys(result.dayResults).sort()[0];
  const lv = result.level;
  const pct = Math.min(100, ((result.totalPoints - lv.min) / (lv.next - lv.min)) * 100);
  // ---- Shower length: from the timer or the Length stepper ----
  let lengthCard = null;
  if (s.lengths.length) {
    const L = s.lengths;
    const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y.min, 0) / a.length) : null);
    const mins = L.map((x) => x.min);
    const am = L.filter((x) => x.am), pm = L.filter((x) => !x.am);
    const cold = L.filter((x) => x.cold), warm = L.filter((x) => !x.cold);
    const timed = L.filter((x) => x.timed).length;
    const cell = (v, label) => h("div", h("b", v == null ? "—" : `${v} min`), h("span", label));
    lengthCard = h("div.card.length-stats",
      h("div.row", h("b.grow", "⏱️ Shower length"),
        h("b", `${avg(L)} min`), trend(s.avgMin, ps.avgMin, { better: "down", digits: 0, unit: " min" })),
      h("div.deep-grid",
        cell(Math.min(...mins), "shortest"),
        cell(Math.max(...mins), "longest"),
        cell(avg(am), "morning"),
        cell(avg(pm), "later")),
      cold.length && warm.length ? h("p.small.muted", { style: "margin:8px 0 0" }, `Cold-finish showers average ${avg(cold)} min, others ${avg(warm)} min.`) : null,
      h("p.small.muted", { style: "margin:6px 0 0" }, `${L.length} shower${L.length === 1 ? "" : "s"} with a length${timed ? `, ${timed} timed with ▶` : ""}. Tap ▶ on the shower row to time one.`));
  }

  // ---- Deep cleans: shower and every item in one day ----
  const deeps = result.deepDates || [];
  const inP = (a, b) => deeps.filter((k) => k >= a && k <= b).length;
  const byMonth = {};
  deeps.forEach((k) => { byMonth[k.slice(0, 7)] = (byMonth[k.slice(0, 7)] || 0) + 1; });
  const bestM = Object.entries(byMonth).sort((a, b) => b[1] - a[1])[0];
  const deepCard = h("div.card.deep-stats",
    h("div.row", h("b.grow", "✨ Deep cleans"), h("b", String(inP(p.start, p.end))), trend(inP(p.start, p.end), inP(prevP.start, prevP.end), { digits: 0 })),
    h("div.deep-grid",
      h("div", h("b", String(deeps.length)), h("span", "all time")),
      h("div", h("b", bestM ? `${bestM[1]}` : "—"), h("span", bestM ? `best · ${parseKey(bestM[0] + "-15").toLocaleDateString(undefined, { month: "short", year: "numeric" })}` : "best month")),
      h("div", h("b", deeps.length ? fmtDate(deeps[deeps.length - 1], { month: "short", day: "numeric" }) : "—"), h("span", "last one"))),
    h("p.small.muted", { style: "margin:6px 0 0" }, "Shower and every checklist item on the same day."));

  // ---- Heatmap: one row per item, one square per day (week and month) ----
  let heat = null;
  if (range !== "year") {
    const keys = [];
    for (let k = p.start; k <= p.end; k = addDays(k, 1)) keys.push(k);
    const shown = items.filter((i) => i.active);
    heat = h("div.card",
      h("b", "Who slipped"),
      h("div.heat", { style: `--cols:${keys.length}` },
        shown.flatMap((i) => {
          const every = i.id === SHOWER_ID ? 1 : itemEvery(i);
          return [h("span.heat-name", i.id === SHOWER_ID ? "🚿 Shower" : i.name),
            h("span.heat-row", keys.map((k) => {
              const did = (state.data.days[k]?.entries || []).some((e) => e.itemId === i.id);
              const cls = k > today || (k === today && !did) ? "future" : did ? (result.dayResults[k]?.deepClean ? "deep" : "on") : every > 1 ? "rest" : "off";
              return h("i." + cls, { title: `${k}: ${did ? "done" : "not done"}` });
            }))];
        })),
      h("div.legend",
        h("span", h("i.heat-on"), "Done"), h("span", h("i.heat-deep"), "Deep clean"), h("span", h("i.heat-off"), "Missed (daily)"), h("span", h("i.heat-rest"), "Not done (every few days)")));
  }

  // ---- Year goal ----
  let goalCard = null;
  if (range === "year") {
    const goals = state.data.settings.yearGoals || {};
    const g = goals[year];
    const end = p.end < today ? p.end : today;
    // Pace from the first day you logged in this year, so a late start isn't penalized.
    const from = firstDay && firstDay > p.start ? firstDay : p.start;
    const dayN = Math.max(1, Math.round((parseKey(end) - parseKey(from)) / 864e5) + 1);
    const yearLen = Math.round((parseKey(p.end) - parseKey(from)) / 864e5) + 1;
    const setGoal = async (n) => { await setSetting("yearGoals", { ...goals, [year]: Math.min(366, Math.max(1, n)) }); ctx.refresh(); };
    if (g) {
      const pace = Math.round((s.showers / dayN) * yearLen);
      goalCard = h("div.card",
        h("div.row", h("b.grow", `🎯 ${year} goal`), h("b", `${s.showers} of ${g}`)),
        h("div.level-bar", h("div", { style: `width:${Math.min(100, (s.showers / g) * 100)}%` })),
        h("div.row.small", { style: "margin-top:6px" },
          h("span.grow.muted", s.showers >= g ? "Goal reached." : `On pace for ${pace}. ${pace >= g ? "On track." : `Need ${Math.max(0, g - s.showers)} more.`}`),
          h("button.ghost", { "aria-label": "Lower goal", onclick: () => setGoal(g - 10) }, "−10"),
          h("button.ghost", { "aria-label": "Raise goal", onclick: () => setGoal(g + 10) }, "+10")));
    } else if (offset === 0) {
      goalCard = h("button.secondary", { style: "width:100%;margin:12px 0", onclick: () => setGoal(300) }, `🎯 Set a ${year} shower goal`);
    }
  }

  root.append(...[
    h("div.profile",
      h("div.avatar", { "aria-hidden": "true" }, "✨"),
      h("div.grow",
        h("b", `Level ${lv.level} · ${lv.name}`),
        h("span.small.muted.block", firstDay ? `Going since ${fmtDate(firstDay, { month: "short", day: "numeric", year: "numeric" })}` : "Nothing logged yet"),
        h("div.level-bar.thin", h("div", { style: `width:${pct}%` })),
        h("span.small.muted.block", `🔥 ${result.currentStreak} now · best ${result.longestStreak} · ${fmtNum(result.totalPoints)} points`))),
    h("div.share-row",
      h("button.secondary", { onclick: shareStreak }, "📤 Share streak"),
      range === "year" ? h("button.secondary", { onclick: () => { state.wrappedYear = Number(year); ctx.go("wrapped"); } }, `🎁 ${year} wrapped`) : null),
    seg,
    nav,
    tiles,
    goalCard,
    deepCard,
    lengthCard,
    breakdown,
    spendCard,
    range === "year" ? calendar : heat,
    h("div.card", h("b", range === "week" ? "Points by day" : range === "month" ? "Points by week" : "Points by month"),
      svgBox(bars(trendItems, { fmt: (v) => fmtNum(v) }), 320, 130, "Points trend")),
    rhythm,
    ratings,
    shelfCard,
    topBadges,
  ].filter(Boolean));
}
