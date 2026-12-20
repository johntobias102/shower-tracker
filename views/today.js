// views/today.js — home screen: this month's door calendar.
// Every shower opens that day's door; doing the day's twist adds a star.
// Tap a door for its sheet (reward, twist, log or quick rinse); the day itself
// is logged in views/day.js.

import { SHIELDS, POINTS, RINSE_ID, eventFor } from "../config.js";
import { put, setSetting } from "../db.js";
import { addDays, parseKey, dateKey } from "../scoring.js";
import { h, fmtDate } from "../ui.js";
import { twistAction, rinseAllowed } from "./day.js";
import { unreadCount } from "./inbox.js";

let monthOffset = 0;   // 0 = this month, -1 = last month, ...
let doorOpen = null;   // date whose door sheet is showing
let showSteps = false; // reminder card expanded

// Days the user may still edit: today plus editWindowDays before it.
export function editableDays(state) {
  const n = state.data.settings.editWindowDays;
  return Array.from({ length: n + 1 }, (_, i) => addDays(state.today, -n + i));
}

const fmt12 = (hm) => { const [hh, mm] = hm.split(":").map(Number); return new Date(2000, 0, 1, hh, mm).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };

export function render(root, ctx) {
  const { state, refresh, go } = ctx;
  const { days, settings } = state.data;
  const { result, today } = state;
  const editable = editableDays(state);
  const openDay = (k) => { doorOpen = null; state.selectedDate = k; go("day"); };
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const firstDay = Object.keys(result.dayResults).sort()[0] || null; // first logged day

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
  if (!showeredToday && result.dayResults[today]?.status !== "rinsed" && result.currentStreak > 0 && now.getHours() * 60 + now.getMinutes() >= rh * 60 + rm) {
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

  // ---- Week-1 reminder card: no reminder, no habit ----
  let reminderCard = null;
  if (!settings.reminderDone && monthOffset === 0) {
    reminderCard = h("div.card.reminder",
      h("div.row", h("span.ev-emoji", { "aria-hidden": "true" }, "⏰"),
        h("span.grow", h("b", "Set your nightly reminder"), h("span.small.muted.block", "2 minutes in Shortcuts. It's the thing that keeps the streak going."))),
      showSteps ? h("ol.steps.small",
        h("li", "Open Shortcuts, go to Automation, tap New Automation."),
        h("li", `Choose Time of Day, set ${fmt12(settings.reminderTime)}, repeat Daily, choose Run Immediately.`),
        h("li", "Add the action Show Notification with text like “Shower time. Keep the streak alive.”"),
        h("li", `Optional: a second one at ${fmt12(settings.lastCallTime)}: “Last call. Your day ends at midnight.”`)) : null,
      h("div.row", { style: "margin-top:8px" },
        showSteps ? null : h("button.grow", { onclick: () => { showSteps = true; redraw(); } }, "Show me how"),
        h(showSteps ? "button.grow" : "button.secondary", { onclick: async () => { await setSetting("reminderDone", true); refresh(); } }, showSteps ? "Done, it's set" : "Already set")));
  }

  // ---- The month being shown ----
  const base = parseKey(today);
  const first = dateKey(new Date(base.getFullYear(), base.getMonth() + monthOffset, 1, 12));
  const ev = eventFor(first);
  const er = (ev && result.events[ev.id]) || { doors: 0, stars: 0, days: {} };
  const monthTitle = parseKey(first).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const unread = unreadCount(state);

  const top = h("div.top-row",
    h("button.icon-btn", { "aria-label": "Previous month", onclick: () => { monthOffset--; redraw(); } }, "‹"),
    h("div.month-title", h("b", ev ? `${ev.emoji} ${ev.name}` : monthTitle),
      h("span.small.muted", `${monthTitle} · Level ${result.level.level}`)),
    h("button.icon-btn", { "aria-label": "Next month", disabled: monthOffset >= 0, onclick: () => { monthOffset++; redraw(); } }, "›"),
    h("button.icon-btn.bell", { "aria-label": unread ? `Inbox, ${unread} new` : "Inbox", onclick: () => go("inbox") }, "🔔",
      unread ? h("span.dot", unread > 9 ? "9+" : unread) : null),
    h("button.icon-btn.settings-btn", { "aria-label": "Settings", onclick: () => go("settings") }, "⚙️"));

  // ---- Progress strip (doors, stars, streak, shields) ----
  const total = ev ? ev.days.length : 0;
  const strip = h("div.card.strip",
    h("div.row", h("b.grow", `🚪 ${er.doors} of ${total} doors · ⭐ ${er.stars}`),
      h("span", `🔥 ${result.currentStreak} · 🛡️ ${result.shields}`)),
    h("div.level-bar.thin", { role: "progressbar", "aria-label": "Doors opened", "aria-valuenow": er.doors, "aria-valuemax": total },
      h("div", { style: `width:${total ? (er.doors / total) * 100 : 0}%;background:var(--accent)` })));

  // ---- Doors ----
  const opening = state.justOpened;
  state.justOpened = null;
  const cells = [];
  for (let i = 0; i < parseKey(first).getDay(); i++) cells.push({ blank: true });
  (ev ? ev.days : []).forEach((d, i) => {
    const r = er.days[d.date] || {};
    const st = result.dayResults[d.date]?.status;
    const isToday = d.date === today;
    const future = d.date > today;
    const beforeStart = !firstDay || d.date < firstDay;
    let cls = "door", face = "", label = `${monthTitle.split(" ")[0]} ${i + 1}`;
    if (r.door && st === "rinsed") { cls += ".rinsed"; face = "💧"; label += ", quick rinse"; }
    else if (r.door) { cls += ".open"; face = d.reward; label += ", opened"; }
    else if (isToday) { cls += ".tonight"; face = "🚿"; label += ", tonight"; }
    else if (future) { cls += ".future"; }
    else if (st === "shielded") { cls += ".shielded"; face = "🛡️"; label += ", shielded"; }
    else if (editable.includes(d.date)) { cls += ".closed"; face = "🚪"; label += ", not logged"; }
    else if (st === "missed") { cls += ".missed"; face = "·"; label += ", missed"; }
    else { cls += ".blank"; }
    if (isToday) cls += ".is-today";
    if (opening === d.date && r.door) cls += ".opening";
    // Days before you started (and not editable) take no space in a row on their own.
    const hidden = beforeStart && !isToday && !editable.includes(d.date) && !r.door;
    cells.push({ hidden, el: h("button." + cls, {
      "aria-label": label + (r.star ? ", star earned" : ""),
      "data-date": d.date,
      disabled: future,
      onclick: () => { doorOpen = d.date; redraw(); },
    }, h("span.num", i + 1), h("span.face", face), r.star ? h("span.star", "⭐") : null) });
  });
  // Drop whole weeks before you started; keep partial ones as empty space.
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  while (rows.length > 1 && rows[0].every((c) => c.blank || c.hidden)) rows.shift();
  const dropped = cells.length - rows.flat().length;
  const grid = h("div.doors",
    ["S", "M", "T", "W", "T", "F", "S"].map((d) => h("span.dow", d)),
    rows.flat().map((c) => (c.blank || c.hidden ? h("span") : c.el)));
  const allHidden = ev && cells.every((c) => c.blank || c.hidden);
  const legend = h("div.legend.cal-legend",
    dropped && firstDay && firstDay.slice(0, 7) === first.slice(0, 7) ? h("span.block", `Earlier days hidden: you started ${fmtDate(firstDay, { month: "short", day: "numeric" })}.`) : null,
    h("span", h("i.lg-open"), "opened"), h("span", "💧 quick rinse"), h("span", h("i.lg-shield"), "shielded"),
    h("span", h("i.lg-closed"), "not logged yet"), h("span", "⭐ twist done"));

  // ---- Month shelf: each opened door's reward ----
  const shelf = ev && er.doors ? h("div.card.shelf-card",
    h("div.row", h("b.grow", `${ev.emoji} ${ev.name.replace(" Doors", "")} shelf`), h("span.small.muted", `${er.doors} of ${total}`)),
    h("div.shelf", ev.days.map((d) => {
      const r = er.days[d.date] || {};
      const rinsed = result.dayResults[d.date]?.status === "rinsed";
      return h("span" + (r.door ? "" : ".x"), { title: fmtDate(d.date) }, r.door ? (rinsed ? "💧" : d.reward) : d.reward);
    }))) : null;

  const run = result.realRun % SHIELDS.earnEvery;
  const shieldLine = monthOffset !== 0 ? null
    : result.shields >= settings.maxShields
      ? h("p.center.small.muted", `🛡️ Shields full (${result.shields}/${settings.maxShields})`)
      : h("div.shield-progress",
          h("div.small.muted", `🛡️ ${run} of ${SHIELDS.earnEvery} shower days to your next shield`),
          h("div.dots", Array.from({ length: SHIELDS.earnEvery }, (_, i) => h("span" + (i < run ? ".on" : "")))));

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
    if (next && left <= 12) teaser = h("p.teaser.small.center", `${next.emoji} ${next.name} starts in ${left} day${left === 1 ? "" : "s"}.`);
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

  // ---- Door sheet: what's behind a door, its twist, and what you can do ----
  let doorSheet = null;
  const dd = ev && doorOpen && ev.days.find((d) => d.date === doorOpen);
  if (dd) {
    const k = dd.date, n = ev.days.indexOf(dd) + 1;
    const r = er.days[k] || {};
    const st = result.dayResults[k]?.status;
    const entries = days[k]?.entries || [];
    const showered = entries.some((e) => e.itemId === "shower");
    const canEdit = editable.includes(k);
    const close = () => { doorOpen = null; redraw(); };
    const act = canEdit && !r.star ? twistAction(dd.twist, k, { go, state }) : null;
    const rinseOk = canEdit && !showered && st !== "rinsed" && rinseAllowed(result, k);
    const logRinse = async () => {
      await put("days", { ...(days[k] || {}), date: k, entries: [...entries, { itemId: RINSE_ID, loggedAt: new Date().toISOString() }], note: days[k]?.note || "" });
      state.justOpened = k; doorOpen = null; await refresh();
    };
    const behind = r.door
      ? (st === "rinsed" ? `Opened with a quick rinse. ${dd.reward} is on your shelf.` : `Opened. ${dd.reward} is on your shelf.`)
      : canEdit ? `Behind this door: ${dd.reward}. It opens when you log ${k === today ? "tonight's" : "this day's"} shower.`
      : st === "shielded" ? "A shield covered this day, so the door stayed shut." : "This door stayed shut.";
    doorSheet = h("div.sheet-layer", { onclick: (e) => { if (e.target.classList.contains("sheet-layer")) close(); } },
      h("div.sheet", { role: "dialog", "aria-label": `Door ${n}` },
        h("div.grab"),
        h("div.row", h("h2.grow", { style: "margin:0" }, `Door ${n} · ${fmtDate(k, { weekday: "long" })}`),
          h("span.small.muted", k === today ? "tonight" : fmtDate(k, { month: "short", day: "numeric" }))),
        h("div.row", { style: "margin:10px 0" }, h("span", { style: "font-size:40px" }, r.door || canEdit ? dd.reward : "🚪"), h("span.grow.small", behind)),
        h("div.twist" + (r.star ? ".done" : ""),
          h("span.grow", h("b", `Twist: ${dd.twist.text}`),
            h("span.sub", r.star ? `Done · +${POINTS.eventStar} and a ⭐` : canEdit ? `+${POINTS.eventStar} and a ⭐. Needs a real shower.` : "Not done")),
          act ? h("button.secondary.twist-do", { onclick: () => { doorOpen = null; if (act.label.startsWith("✍️") && !showered) openDay(k); else act.run(); } }, act.label) : null),
        canEdit
          ? h("button", { style: "width:100%;min-height:52px;margin-top:6px", onclick: () => openDay(k) }, showered ? "Open this day" : k === today ? "🚿 Log tonight's shower" : "🚿 Log this day's shower")
          : h("button.secondary", { style: "width:100%;margin-top:6px", onclick: () => openDay(k) }, "See this day"),
        rinseOk ? h("button.secondary", { style: "width:100%;margin-top:8px", onclick: logRinse }, "💧 Quick rinse instead · 1 left this week") : null,
        canEdit && !showered && st !== "rinsed" ? h("p.small.muted.center", { style: "margin:8px 0 0" },
          rinseOk ? "A quick rinse opens the door and holds your streak, but earns no points and doesn't grow it." : "Quick rinse already used this week.") : null));
  }

  root.append(...[
    banner,
    top,
    riskCard,
    tonight,
    reminderCard,
    strip,
    allHidden ? h("p.small.muted.center", firstDay ? "You hadn't started yet this month." : "Log your first shower to start filling doors.") : null,
    allHidden ? null : grid,
    allHidden ? null : legend,
    shelf,
    shieldLine,
    teaser,
    reviewCard,
    doorSheet,
  ].filter(Boolean));
}
