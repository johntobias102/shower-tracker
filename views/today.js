// views/today.js — home screen: this month's door calendar.
// Logging the routine opens that day's door; doing the day's twist adds a star.
// Tap a door for its sheet (reward, twist, log or light day); the day itself
// is logged in views/day.js.

import { SHIELDS, POINTS, RINSE_ID, BADGES, eventFor } from "../config.js";
import { put, setSetting } from "../db.js";
import { addDays, parseKey, dateKey, isDaily, dueInfo, everyLabel, replaceInfo } from "../scoring.js";
import { h, fmtDate, dragToClose } from "../ui.js";
import { twistAction, rinseAllowed, liveClock, TIMER_STALE_MS } from "./day.js";
import { unreadCount } from "./inbox.js";
import { sceneFor } from "../scenes.js";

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
  const peek = !!settings.showUpcoming; // show future days' rewards (Settings → Look)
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
  if (!showeredToday && result.dayResults[today]?.status !== "rinsed" && result.currentStreak > 0 && now.getHours() * 60 + now.getMinutes() >= rh * 60 + rm) {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const mins = Math.max(0, Math.ceil((midnight - now) / 60000));
    const shieldUsedYesterday = result.dayResults[addDays(today, -1)]?.status === "shielded";
    const cover = shieldUsedYesterday
      ? "Your shield already covered yesterday. Miss today and the streak resets."
      : result.shields > 0
        ? `A shield would cover a miss (${result.shields} held), but the streak won't grow.`
        : "No shields left. Miss today and it resets to 0.";
    riskCard = h("button.risk", { onclick: () => openDay(today) },
      h("b", `⏰ ${Math.floor(mins / 60)}h ${mins % 60}m left to save your ${result.currentStreak}-day streak`),
      h("div.small", cover));
  }

  // ---- Week-1 reminder card: no reminder, no habit ----
  let reminderCard = null;
  // Shown until you say it's set.
  if (!settings.reminderDone && monthOffset === 0) {
    reminderCard = h("div.card.reminder",
      h("div.row", h("span.ev-emoji", { "aria-hidden": "true" }, "⏰"),
        h("span.grow", h("b", "Set your daily reminder"), h("span.small.muted.block", "2 minutes in Shortcuts. It's the thing that keeps the streak going."))),
      showSteps ? h("ol.steps.small",
        h("li", "Open Shortcuts, go to Automation, tap New Automation."),
        h("li", `Choose Time of Day, set ${fmt12(settings.reminderTime)}, repeat Daily, choose Run Immediately.`),
        h("li", "Add the action Show Notification with text like “Routine time. Keep the streak alive.”"),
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
    h("button.icon-btn", { "aria-label": "Next month", disabled: monthOffset >= 12, onclick: () => { monthOffset++; redraw(); } }, "›"),
    h("button.icon-btn.bell", { "aria-label": unread ? `Inbox, ${unread} new` : "Inbox", onclick: () => go("inbox") }, "✉️",
      unread ? h("span.dot", unread > 9 ? "9+" : unread) : null),
    h("button.icon-btn.settings-btn", { "aria-label": "Settings", onclick: () => go("settings") }, "⚙️"));

  // ---- Progress strip (doors, stars, streak, shields) ----
  const total = ev ? ev.days.length : 0;
  const strip = h("div.card.strip",
    h("div.row", h("b.grow", `📅 ${er.doors} of ${total} days · ⭐ ${er.stars}`),
      h("span", `🔥 ${result.currentStreak} · 🛡️ ${result.shields}`)),
    h("div.level-bar.thin", { role: "progressbar", "aria-label": "Days logged", "aria-valuenow": er.doors, "aria-valuemax": total },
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
    let cls = "door", face = "", label = `${monthTitle.split(" ")[0]} ${i + 1}`;
    if (r.door && st === "rinsed") { cls += ".rinsed"; face = "🍃"; label += ", light day"; }
    else if (r.door) { cls += ".open"; face = d.reward; label += ", logged"; }
    else if (isToday) { cls += ".tonight"; face = "✨"; label += ", today"; }
    else if (future) { cls += ".future"; face = peek ? d.reward : "?"; label += ", coming up"; }
    else if (st === "shielded") { cls += ".shielded"; face = "🛡️"; label += ", shielded"; }
    else if (editable.includes(d.date)) { cls += ".closed"; face = "🎁"; label += ", not logged"; }
    else if (st === "missed") { cls += ".missed"; face = "·"; label += ", missed"; }
    else { cls += ".blank"; }
    if (isToday) cls += ".is-today";
    if (opening === d.date && r.door) cls += ".opening";
    cells.push({ el: h("button." + cls, {
      "aria-label": label + (r.star ? ", star earned" : ""),
      "data-date": d.date,
      onclick: () => { doorOpen = d.date; redraw(); },
    }, h("span.num", i + 1), h("span.face", face), r.star ? h("span.star", "⭐") : null,
      result.dayResults[d.date]?.deepClean ? h("span.deep-mark", { "aria-label": "deep clean" }, "✨") : null) });
  });
  const grid = h("div.doors",
    ["S", "M", "T", "W", "T", "F", "S"].map((d) => h("span.dow", d)),
    cells.map((c) => (c.blank ? h("span") : c.el)));
  const legend = h("div.legend.cal-legend",
    h("span", h("i.lg-open"), "logged"), h("span", "🍃 light day"), h("span", h("i.lg-shield"), "shielded"),
    h("span", h("i.lg-closed"), "not logged yet"), h("span", "⭐ twist done"), h("span", "✨ deep clean"));

  // ---- This month's picture: a link to the Build tab ----
  const scene = sceneFor(parseKey(first).getMonth() + 1);
  const shelf = ev ? h("button.event-card.build-link", { onclick: () => go("build") },
    h("span.ev-emoji", { "aria-hidden": "true" }, "🧩"),
    h("span.grow", h("b", `${scene.name} · ${er.doors} of ${total} pieces`),
      h("span.sub", "Every shower adds a piece. Tap to see the picture.")),
    h("span", { "aria-hidden": "true" }, "›")) : null;

  const run = result.realRun % SHIELDS.earnEvery;
  const shieldLine = monthOffset !== 0 ? null
    : result.shields >= settings.maxShields
      ? h("p.center.small.muted", `🛡️ Shields full (${result.shields}/${settings.maxShields})`)
      : h("div.shield-progress",
          h("div.small.muted", `🛡️ ${run} of ${SHIELDS.earnEvery} shower days to your next shield`),
          h("div.dots", Array.from({ length: SHIELDS.earnEvery }, (_, i) => h("span" + (i < run ? ".on" : "")))));

  // ---- What's due today: every-few-days items due or late, not done yet ----
  const doneToday = new Set((days[today]?.entries || []).map((e) => e.itemId));
  const dueToday = state.data.items.filter((i) => i.active && !isDaily(i) && !doneToday.has(i.id))
    .map((i) => ({ i, d: dueInfo(days, i, today) })).filter((x) => x.d.due);
  const swaps = state.data.gear.filter((g) => replaceInfo(g, today)?.overdue);
  const dueLine = dueToday.length || swaps.length ? h("span.sub.due-line", "Due: ", dueToday.map(({ i, d }, n) => {
    const late = d.next && d.next < today ? Math.round((parseKey(today) - parseKey(d.next)) / 864e5) : 0;
    return h("span" + (late ? ".late" : ""), `${n ? ", " : ""}${i.name}${late ? ` (${late}d late)` : ""}`);
  }), swaps.map((g, n) => h("span.late", `${n || dueToday.length ? ", " : ""}🔄 change ${g.name}`))) : null;

  // ---- Tonight's door ----
  let tonight = null;
  const todayDay = monthOffset === 0 && ev && ev.days.find((d) => d.date === today);
  if (todayDay) {
    const r = er.days[today] || {};
    const showeredToday0 = (days[today]?.entries || []).some((e) => e.itemId === "shower");
    tonight = h("div.event-card.tonight-card", { onclick: () => openDay(today), role: "button", tabindex: "0" },
      h("span.ev-emoji", { "aria-hidden": "true" }, r.door ? todayDay.reward : "✨"),
      h("span.grow",
        h("b", r.door ? "Today's shower is logged" : "Log today's shower"),
        h("span.sub", `Twist: ${todayDay.twist.text} ${r.star ? "· ⭐ done" : `· +${POINTS.eventStar} and a ⭐`}`),
        dueLine),
      // One tap: log the shower right here, then land on the day screen with its sheet.
      showeredToday0 || settings.showerTimer ? h("span", { "aria-hidden": "true" }, "›")
        : h("div.quick-btns",
            h("button.quick-log", { onclick: (e) => { e.stopPropagation(); state.autoLog = today; openDay(today); } }, "🚿 Log"),
            h("button.quick-log.secondary", { "aria-label": "Start the shower timer", onclick: async (e) => {
              e.stopPropagation();
              await setSetting("showerTimer", { date: today, startedAt: new Date().toISOString() });
              await refresh();
            } }, "▶ Timer")));
  }

  // ---- A running shower timer: the clock, and End ----
  let timerCard = null;
  const tmr = settings.showerTimer;
  if (tmr) {
    const clock = h("b.timer-clock", "0:00");
    liveClock(clock, tmr.startedAt);
    const stale = Date.now() - new Date(tmr.startedAt).getTime() > TIMER_STALE_MS;
    timerCard = h("div.event-card.timer-card", { onclick: () => openDay(tmr.date), role: "button", tabindex: "0" },
      h("span.ev-emoji", { "aria-hidden": "true" }, "🚿"),
      h("span.grow", h("b", "Shower running "), clock,
        h("span.sub", stale ? "Still going? Open it to end it or log it without a length." : "Tap End when you're out.")),
      h("button.quick-log", { onclick: (e) => { e.stopPropagation(); state.autoEnd = tmr.date; openDay(tmr.date); } }, "■ End"));
  }

  // ---- Sunday recap: the last 7 days, shown Sunday and Monday ----
  let recap = null;
  const dow = parseKey(today).getDay();
  const recapEnd = dow === 0 ? today : dow === 1 ? addDays(today, -1) : null;
  if (monthOffset === 0 && recapEnd && settings.recapDismissed !== recapEnd && Object.keys(days).length) {
    const start = addDays(recapEnd, -6);
    let showers = 0, pts = 0, done = 0, possible = 0;
    const daily = state.data.items.filter((i) => i.active && isDaily(i) && i.countsForFullRoutine);
    for (let k = start; k <= recapEnd; k = addDays(k, 1)) {
      const ids = new Set((days[k]?.entries || []).map((e) => e.itemId));
      if (ids.has("shower")) showers++;
      pts += result.dayResults[k]?.points || 0;
      possible += daily.length; done += daily.filter((i) => ids.has(i.id)).length;
    }
    const spent = state.data.gear.flatMap((g) => g.purchases || []).filter((b) => b.date >= start && b.date <= recapEnd)
      .reduce((a, b) => a + (Number(b.price) || 0), 0);
    const prog = result.progress || {};
    const close = Object.entries(prog).filter(([id, [have, need]]) => have < need && have > 0 && !state.data.badges[id] && !result.badgeDates[id])
      .sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1])[0];
    const closeBadge = close && BADGES.find((b) => b.id === close[0]);
    const deeps = (result.deepDates || []).filter((k) => k >= start && k <= recapEnd).length;
    const lateNow = state.data.items.filter((i) => i.active && !isDaily(i)).map((i) => ({ i, d: dueInfo(days, i, recapEnd) }))
      .filter(({ d }) => d.due && d.next && d.next < recapEnd)
      .map(({ i, d }) => `${i.name} (${Math.round((parseKey(recapEnd) - parseKey(d.next)) / 864e5)}d late)`);
    recap = h("div.card.recap",
      h("div.row", h("b.grow", `🗞️ Your week · ${fmtDate(start, { month: "short", day: "numeric" })} – ${fmtDate(recapEnd, { month: "short", day: "numeric" })}`),
        h("button.ghost", { "aria-label": "Dismiss", onclick: async () => { await setSetting("recapDismissed", recapEnd); refresh(); } }, "✕")),
      h("div.recap-grid",
        h("div", h("b", `${showers}/7`), h("span", "showers")),
        h("div", h("b", `${possible ? Math.round((done / possible) * 100) : 0}%`), h("span", "routine")),
        h("div", h("b", pts.toLocaleString()), h("span", "points")),
        h("div", h("b", "$" + Math.round(spent)), h("span", "gear"))),
      h("p.small", { style: "margin:8px 0 0" }, `✨ ${deeps} deep clean${deeps === 1 ? "" : "s"}${lateNow.length ? ` · Late: ${lateNow.join(", ")}` : " · nothing late"}`),
      closeBadge ? h("p.small", { style: "margin:4px 0 0" }, `Closest badge: ${closeBadge.emoji} ${closeBadge.name}, ${close[1][1] - close[1][0]} to go.`) : null);
  }

  // ---- Next month teaser (last stretch of the month) ----
  let teaser = null;
  if (monthOffset === 0 && ev) {
    const last = ev.days[ev.days.length - 1].date;
    const left = Math.round((parseKey(last) - parseKey(today)) / 864e5) + 1;
    const next = eventFor(addDays(last, 1));
    if (next && left <= 12) teaser = h("p.teaser.small.center", `${next.emoji} ${next.name} starts in ${left} day${left === 1 ? "" : "s"}.`);
  }

  // ---- Year in review: Dec 15 – Jan 15 ----
  let reviewCard = null;
  const md = today.slice(5);
  if (monthOffset === 0 && (md >= "12-15" || md <= "01-15")) {
    const inJan = md <= "01-15";
    const year = Number(today.slice(0, 4)) - (inJan ? 1 : 0);
    reviewCard = h("button.event-card.wrapped-link", {
      onclick: () => { state.wrappedYear = year; go("wrapped"); },
    }, h("span.ev-emoji", { "aria-hidden": "true" }, "🎁"),
      h("span.grow", h("b", `Your ${year}, wrapped`), h("span.sub", "Showers, streaks, deep cleans, gear and spend. Tap to see, share and set next year's goal.")),
      h("span", { "aria-hidden": "true" }, "›"));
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
      ? (st === "rinsed" ? `Light day. ${dd.reward} is on your shelf.` : `Logged. ${dd.reward} is on your shelf.`)
      : canEdit ? `Reward: ${dd.reward}. It unlocks when you log ${k === today ? "today's" : "this day's"} shower.`
      : k > today ? (peek ? `Reward: ${dd.reward}. It unlocks when you log this day's shower.` : "The reward is a surprise until the day comes. Log that day's shower to unlock it.")
      : st === "shielded" ? "A shield covered this day; the reward stayed locked." : "Not logged; the reward stayed locked.";
    doorSheet = h("div.sheet-layer", { onclick: (e) => { if (e.target.classList.contains("sheet-layer")) close(); } },
      h("div.sheet", { role: "dialog", "aria-label": `Day ${n}` },
        h("div.grab"),
        h("div.row", h("h2.grow", { style: "margin:0" }, fmtDate(k, { weekday: "long", month: "short", day: "numeric" })),
          h("span.small.muted", k === today ? "today" : fmtDate(k, { month: "short", day: "numeric" }))),
        h("div.row", { style: "margin:10px 0" }, h("span", { style: "font-size:40px" }, r.door || canEdit || (k > today && peek) ? dd.reward : k > today ? "🎁" : "🔒"), h("span.grow.small", behind)),
        h("div.twist" + (r.star ? ".done" : ""),
          h("span.grow", h("b", `Twist: ${dd.twist.text}`),
            h("span.sub", r.star ? `Done · +${POINTS.eventStar} and a ⭐` : canEdit || k > today ? `+${POINTS.eventStar} and a ⭐. Needs the full routine logged.` : "Not done")),
          act ? h("button.secondary.twist-do", { onclick: () => { doorOpen = null; if (act.label.startsWith("✍️") && !showered) openDay(k); else act.run(); } }, act.label) : null),
        canEdit
          ? h("button", { style: "width:100%;min-height:52px;margin-top:6px", onclick: () => openDay(k) }, showered ? "Open this day" : k === today ? "🚿 Log today's shower" : "🚿 Log this day's shower")
          : k > today ? h("p.small.muted.center", { style: "margin:8px 0 0" }, "Coming up. You can log it on the day.")
          : h("button.secondary", { style: "width:100%;margin-top:6px", onclick: () => openDay(k) }, "See this day"),
        rinseOk ? h("button.secondary", { style: "width:100%;margin-top:8px", onclick: logRinse }, "🍃 Light day instead · 1 left this week") : null,
        canEdit && !showered && st !== "rinsed" ? h("p.small.muted.center", { style: "margin:8px 0 0" },
          rinseOk ? "A light day unlocks the reward and holds your streak, but earns no points and doesn't grow it." : "Light day already used this week.") : null));
    dragToClose(doorSheet, close);
  }

  root.append(...[
    banner,
    top,
    timerCard,
    tmr ? null : riskCard,
    tonight,
    reviewCard,
    recap,
    reminderCard,
    strip,
    grid,
    legend,
    shelf,
    shieldLine,
    teaser,
    doorSheet,
  ].filter(Boolean));
}
