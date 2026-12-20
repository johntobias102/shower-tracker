// views/wrapped.js — the year in review: showers, streaks, deep cleans, items,
// gear and spend for one year, a share image, and next year's shower goal.

import { BADGES, SHOWER_ID } from "../config.js";
import { setSetting } from "../db.js";
import { addDays, parseKey, showerTime, isDaily, itemEvery } from "../scoring.js";
import { h, fmtDate, fmtMoney } from "../ui.js";
import { drawCard, shareCanvas } from "../share.js";

// Everything the card shows, for one year (up to today).
export function yearSummary(state, year) {
  const { days, items, gear, skinChecks } = state.data;
  const { result, today } = state;
  const start = `${year}-01-01`, end = `${year}-12-31` < today ? `${year}-12-31` : today;
  const keys = Object.keys(days).filter((k) => k >= start && k <= end).sort();
  let showers = 0, points = 0, bestStreak = 0, logged = 0;
  const hours = {}, itemDays = {}, gearUses = {};
  for (const k of keys) {
    const entries = days[k].entries || [];
    const sh = entries.filter((e) => e.itemId === SHOWER_ID);
    if (entries.length) logged++;
    if (sh.length) { showers++; const hr = showerTime(sh[0]).getHours(); hours[hr] = (hours[hr] || 0) + 1; }
    for (const id of new Set(entries.map((e) => e.itemId))) itemDays[id] = (itemDays[id] || 0) + 1;
    for (const e of entries) for (const g of new Set(e.gear || [])) gearUses[g] = (gearUses[g] || 0) + 1;
    const r = result.dayResults[k];
    if (r) { points += r.points; bestStreak = Math.max(bestStreak, r.streak || 0); }
  }
  const elapsed = Math.max(1, Math.round((parseKey(end) - parseKey(keys[0] || end)) / 864e5) + 1);
  const topHour = Object.entries(hours).sort((a, b) => b[1] - a[1])[0];
  const topGearId = Object.entries(gearUses).sort((a, b) => b[1] - a[1])[0];
  const topGear = topGearId && gear.find((g) => g.id === topGearId[0]);
  const spent = gear.flatMap((g) => g.purchases || []).filter((p) => p.date >= start && p.date <= end).reduce((a, p) => a + (Number(p.price) || 0), 0);
  const badges = BADGES.filter((b) => { const d = state.data.badges[b.id] || result.badgeDates[b.id]; return d && d >= start && d <= end; });
  // The item you kept up with best, as a share of the times it was due.
  const best = items.filter((i) => i.active && i.id !== SHOWER_ID).map((i) => {
    const due = Math.max(1, Math.floor(elapsed / itemEvery(i)));
    return { i, pct: Math.min(100, ((itemDays[i.id] || 0) / due) * 100) };
  }).sort((a, b) => b.pct - a.pct)[0];
  return {
    year, start, end, showers, logged, points, bestStreak, elapsed,
    deepCleans: (result.deepDates || []).filter((k) => k >= start && k <= end).length,
    usualHour: topHour ? new Date(2000, 0, 1, Number(topHour[0])).toLocaleTimeString(undefined, { hour: "numeric" }) : null,
    topGear: topGear ? { name: topGear.name, uses: Number(topGearId[1]) } : null,
    spent, perShower: showers ? spent / showers : null, badges,
    bestItem: best && best.pct > 0 ? best : null,
    skin: skinChecks.filter((c) => c.date >= start && c.date <= end).length,
    daily: items.filter((i) => i.active && isDaily(i)).length,
  };
}

export function render(root, ctx) {
  const { state, back, refresh } = ctx;
  const year = state.wrappedYear || Number(state.today.slice(0, 4));
  const y = yearSummary(state, year);
  const goals = state.data.settings.yearGoals || {};
  const next = year + 1;
  const goal = goals[next] || Math.min(365, Math.max(100, Math.round((y.showers / y.elapsed) * 365 * 1.05)));

  const tile = (big, label, sub) => h("div.wr-tile", h("b", big), h("span", label), sub ? h("span.small.muted.block", sub) : null);
  const card = () => drawCard({
    title: `My ${year}, wrapped`, bigEmoji: "🚿", big: String(y.showers), bigLabel: `showers in ${y.logged} days logged`,
    rows: [
      ["Longest streak", `🔥 ${y.bestStreak} days`],
      ["Deep cleans", `✨ ${y.deepCleans}`],
      ["Points", y.points.toLocaleString()],
      ["Badges", `🏅 ${y.badges.length}`],
      y.topGear ? ["Most used", `${y.topGear.name}`] : ["Skin check-ins", String(y.skin)],
      ["Spent on gear", fmtMoney(y.spent)],
    ],
    footer: `${next} goal: ${goal} showers`,
  });
  const setGoal = async (n) => { await setSetting("yearGoals", { ...goals, [next]: Math.min(366, Math.max(1, n)) }); await refresh(); };

  root.append(...[
    back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
    h("div.wrapped-hero",
      h("div.small", "YEAR IN REVIEW"),
      h("h1", `Your ${year}, wrapped`),
      h("div.wr-big", h("b", String(y.showers)), h("span", `showers · ${y.logged} days logged`))),
    h("div.wr-grid",
      tile(`🔥 ${y.bestStreak}`, "Longest streak", "days"),
      tile(`✨ ${y.deepCleans}`, "Deep cleans"),
      tile(y.points.toLocaleString(), "Points"),
      tile(`🏅 ${y.badges.length}`, "Badges earned", y.badges.slice(0, 5).map((b) => b.emoji).join(" ")),
      tile(y.usualHour || "—", "Usual shower time"),
      tile(`📷 ${y.skin}`, "Skin check-ins")),
    h("div.card.stack",
      y.bestItem ? h("div.row", h("span.grow", "Kept up best"), h("b", `${y.bestItem.i.name} · ${Math.round(y.bestItem.pct)}%`)) : null,
      y.topGear ? h("div.row", h("span.grow", "Most used gear"), h("b", `${y.topGear.name} · ${y.topGear.uses}×`)) : null,
      h("div.row", h("span.grow", "Spent on gear"), h("b", fmtMoney(y.spent))),
      y.perShower ? h("div.row", h("span.grow", "Gear per shower"), h("b", fmtMoney(y.perShower))) : null),
    h("button", { style: "width:100%;min-height:52px", onclick: () => shareCanvas(card(), `wrapped-${year}.png`) }, "📤 Share my year"),
    h("h2", `Your ${next} goal`),
    h("div.card.stack",
      h("p.small.muted", { style: "margin:0" }, `How many showers in ${next}? This year's pace works out to about ${Math.round((y.showers / y.elapsed) * 365)}.`),
      h("div.row.goal-row",
        h("button.icon-btn", { "aria-label": "Ten fewer", onclick: () => setGoal(goal - 10) }, "−10"),
        h("b.grow.center", { style: "font-size:34px" }, String(goal)),
        h("button.icon-btn", { "aria-label": "Ten more", onclick: () => setGoal(goal + 10) }, "+10")),
      goals[next] ? h("p.small.muted", { style: "margin:0" }, `Saved. Stats tracks it all through ${next}.`)
        : h("button.secondary", { onclick: () => setGoal(goal) }, `Set ${goal} as my goal`)),
  ].filter(Boolean));
}
