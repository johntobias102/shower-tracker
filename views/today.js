// views/today.js — home screen: this month's door calendar.
// Every shower opens that day's door; doing the day's twist adds a star.
// Tap a door to open that day and log everything (views/day.js).

import { POINTS, SHIELDS, eventFor } from "../config.js";
import { put } from "../db.js";
import { addDays, parseKey, dateKey } from "../scoring.js";
import { h } from "../ui.js";

let monthOffset = 0; // 0 = this month, -1 = last month, ...

// Days the user may still edit: today plus editWindowDays before it.
export function editableDays(state) {
  const n = state.data.settings.editWindowDays;
  return Array.from({ length: n + 1 }, (_, i) => addDays(state.today, -n + i));
}

export function render(root, ctx) {
  const { state, refresh, go } = ctx;
  const { days, settings } = state.data;
  const { result, today } = state;
  const editable = editableDays(state);
  const openDay = (k) => { state.selectedDate = k; go("day"); };
  const redraw = () => { root.replaceChildren(); render(root, ctx); };

  // ---- Backup reminder banner ----
  const lastBackup = settings.lastExportAt || settings.firstRunAt;
  const staleDays = lastBackup ? (Date.now() - new Date(lastBackup)) / 864e5 : 0;
  const banner = Object.keys(days).length && staleDays > settings.backupReminderDays && settings.bannerDismissedOn !== today
    ? h("div.banner",
        h("span.grow", settings.lastExportAt ? `Last backup ${Math.floor(staleDays)} days ago.` : "No backup yet."),
        h("button.secondary", { onclick: () => go("settings") }, "Back up"),
        h("button.ghost", { "aria-label": "Dismiss",
          onclick: async () => { await put("settings", { key: "bannerDismissedOn", value: today }); refresh(); } }, "✕"))
    : null;

  // ---- Streak at risk: no shower today, past riskTime ----
  const showeredToday = (days[today]?.entries || []).some((e) => e.itemId === "shower");
  const now = new Date();
  const [rh, rm] = settings.riskTime.split(":").map(Number);
  let riskCard = null;
  if (!showeredToday && result.currentStreak > 0 && now.getHours() * 60 + now.getMinutes() >= rh * 60 + rm) {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const mins = Math.max(0, Math.ceil((midnight - now) / 60000));
    const shieldUsedYesterday = result.dayResults[addDays(today, -1)]?.status === "shielded";
    const cover = shieldUsedYesterday
      ? "Your shield already covered yesterday. Miss tonight and the streak resets."
      : result.shields > 0
        ? `A shield would cover a miss (${result.shields} held), but the streak won't grow.`
        : "No shields left. Miss tonight and it resets to 0.";
    riskCard = h("button.risk", { onclick: () => openDay(today) },
      h("b", `⏰ ${Math.floor(mins / 60)}h ${mins % 60}m left to save your ${result.currentStreak}-day streak`),
      h("div.small", cover));
  }

  // ---- The month being shown ----
  const base = parseKey(today);
  const first = dateKey(new Date(base.getFullYear(), base.getMonth() + monthOffset, 1, 12));
  const ev = eventFor(first);
  const er = (ev && result.events[ev.id]) || { doors: 0, stars: 0, days: {} };
  const monthTitle = parseKey(first).toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const top = h("div.top-row",
    h("button.icon-btn", { "aria-label": "Previous month", onclick: () => { monthOffset--; redraw(); } }, "‹"),
    h("div.month-title", h("b", ev ? `${ev.emoji} ${ev.name}` : monthTitle), h("span.small.muted", monthTitle)),
    h("button.icon-btn", { "aria-label": "Next month", disabled: monthOffset >= 0, onclick: () => { monthOffset++; redraw(); } }, "›"),
    h("button.icon-btn.settings-btn", { "aria-label": "Settings", onclick: () => go("settings") }, "⚙️"));

  const kpis = h("div.kpis.kpis4",
    h("div.kpi", h("b", `🔥 ${result.currentStreak}`), h("span", "Streak")),
    h("div.kpi", h("b", `🛡️ ${result.shields}`), h("span", "Shields")),
    h("div.kpi", h("b", `🚪 ${er.doors}`), h("span", ev ? `of ${ev.days.length} doors` : "Doors")),
    h("div.kpi", h("b", `⭐ ${er.stars}`), h("span", "Stars")));

  const run = result.realRun % SHIELDS.earnEvery;
  const shieldLine = monthOffset !== 0 ? null
    : result.shields >= settings.maxShields
      ? h("p.center.small.muted", `🛡️ Shields full (${result.shields}/${settings.maxShields})`)
      : h("div.shield-progress",
          h("div.small.muted", `🛡️ ${run} of ${SHIELDS.earnEvery} shower days to your next shield`),
          h("div.dots", Array.from({ length: SHIELDS.earnEvery }, (_, i) => h("span" + (i < run ? ".on" : "")))));

  // ---- Doors ----
  const opening = state.justOpened;
  state.justOpened = null;
  const doors = (ev ? ev.days : []).map((d, i) => {
    const r = er.days[d.date] || {};
    const st = result.dayResults[d.date]?.status;
    const isToday = d.date === today;
    const future = d.date > today;
    let cls = "door", face = "", label = `${monthTitle.split(" ")[0]} ${i + 1}`;
    if (r.door) { cls += ".open"; face = d.reward; label += ", opened"; }
    else if (isToday) { cls += ".tonight"; face = "🚿"; label += ", tonight"; }
    else if (future) { cls += ".future"; }
    else if (st === "shielded") { cls += ".shielded"; face = "🛡️"; label += ", shielded"; }
    else if (editable.includes(d.date)) { cls += ".closed"; face = "🚪"; label += ", not logged"; }
    else if (st === "missed") { cls += ".missed"; face = "·"; label += ", missed"; }
    else { cls += ".blank"; }
    if (isToday) cls += ".is-today";
    if (opening === d.date && r.door) cls += ".opening";
    return h("button." + cls, {
      "aria-label": label + (r.star ? ", star earned" : ""),
      "data-date": d.date,
      disabled: future,
      onclick: () => openDay(d.date),
    },
      h("span.num", i + 1),
      h("span.face", face),
      r.star ? h("span.star", "⭐") : null);
  });

  // ---- Tonight's door ----
  let tonight = null;
  const todayDay = monthOffset === 0 && ev && ev.days.find((d) => d.date === today);
  if (todayDay) {
    const r = er.days[today] || {};
    tonight = h("button.event-card.tonight-card", { onclick: () => openDay(today) },
      h("span.ev-emoji", { "aria-hidden": "true" }, r.door ? todayDay.reward : "🚿"),
      h("span.grow",
        h("b", r.door ? "Tonight's door is open" : "Log tonight's shower"),
        h("span.sub", `Twist: ${todayDay.twist.text} ${r.star ? "· ⭐ done" : `· +${POINTS.eventStar} and a ⭐`}`)),
      h("span", { "aria-hidden": "true" }, "›"));
  }

  // ---- Next month teaser (last stretch of the month) ----
  let teaser = null;
  if (monthOffset === 0 && ev) {
    const last = ev.days[ev.days.length - 1].date;
    const left = Math.round((parseKey(last) - parseKey(today)) / 864e5) + 1;
    const next = eventFor(addDays(last, 1));
    if (next && left <= 12) {
      teaser = h("p.teaser.small.center",
        `${next.emoji} ${next.name} starts in ${left} day${left === 1 ? "" : "s"}.`);
    }
  }

  // ---- Year in review: Dec 26 – Jan 7 ----
  let reviewCard = null;
  const md = today.slice(5);
  if (monthOffset === 0 && (md >= "12-26" || md <= "01-07")) {
    const inJan = md <= "01-07";
    const year = Number(today.slice(0, 4)) - (inJan ? 1 : 0);
    reviewCard = h("button.event-card", {
      onclick: () => { state.statsJump = { range: "year", offset: inJan ? -1 : 0 }; go("stats"); },
    }, h("span.ev-emoji", { "aria-hidden": "true" }, "🗓️"),
      h("span.grow", h("b", `Your ${year} in review`), h("span.sub", "Showers, best streak, usual time, favorite gear. Tap to see and share.")));
  }

  root.append(...[
    banner,
    top,
    riskCard,
    tonight,
    h("div.doors",
      ["S", "M", "T", "W", "T", "F", "S"].map((d) => h("span.dow", d)),
      Array.from({ length: parseKey(first).getDay() }, () => h("span")),
      doors),
    kpis,
    shieldLine,
    teaser,
    reviewCard,
    h("p.small.muted.center", "Shower to open the day's door. Do the twist for a star. Tap a door to log or edit that day."),
  ].filter(Boolean));
}
