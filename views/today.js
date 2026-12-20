// views/today.js — the nightly logging screen. Tap Shower, tap extras, close the app.

import { SHOWER_ID, POINTS } from "../config.js";
import { put } from "../db.js";
import { addDays, showerTime, weeklyDoneOn } from "../scoring.js";
import { h, fmtDate } from "../ui.js";

let celebrate = null; // set when a shower was just logged; played after the next render

// Days the user may still edit: today plus editWindowDays before it.
export function editableDays(state) {
  const n = state.data.settings.editWindowDays;
  return Array.from({ length: n + 1 }, (_, i) => addDays(state.today, -n + i));
}

export function render(root, { state, refresh }) {
  const { items, days, settings } = state.data;
  const { result } = state;
  const date = state.selectedDate;
  const editable = editableDays(state);
  const isToday = date === state.today;
  const entries = days[date]?.entries || [];
  const showers = entries.filter((e) => e.itemId === SHOWER_ID);
  const dayRes = result.dayResults[date] || { points: 0 };

  // Save a changed entry list, then recompute everything.
  async function save(newEntries) {
    await put("days", { ...(days[date] || {}), date, entries: newEntries, note: days[date]?.note || "" });
    await refresh();
  }
  const newEntry = (itemId) => {
    const e = { itemId, loggedAt: new Date().toISOString(), location: null };
    // Logging a past day: assume a 9 PM shower; "It was earlier" can change it.
    if (!isToday && itemId === SHOWER_ID) {
      const [y, m, d] = date.split("-").map(Number);
      e.actualTime = new Date(y, m - 1, d, 21, 0).toISOString();
    }
    return e;
  };

  async function toggleShower() {
    if (showers.length) {
      // Undo: remove the most recent shower entry.
      const last = showers[showers.length - 1];
      return save(entries.filter((e) => e !== last));
    }
    const before = dayRes.points;
    celebrate = { before };
    await save([...entries, newEntry(SHOWER_ID)]);
  }
  async function addSecondShower() {
    await save([...entries, newEntry(SHOWER_ID)]);
  }
  async function toggleItem(id) {
    const has = entries.some((e) => e.itemId === id);
    await save(has ? entries.filter((e) => e.itemId !== id) : [...entries, newEntry(id)]);
  }
  async function setShowerTime(value) {
    if (!value || !showers.length) return;
    const [y, m, d] = date.split("-").map(Number);
    const [hh, mm] = value.split(":").map(Number);
    const first = showers[0];
    await save(entries.map((e) => (e === first ? { ...e, actualTime: new Date(y, m - 1, d, hh, mm).toISOString() } : e)));
  }

  // ---- Backup reminder banner ----
  const lastBackup = settings.lastExportAt || settings.firstRunAt;
  const staleDays = lastBackup ? (Date.now() - new Date(lastBackup)) / 864e5 : 0;
  const hasData = Object.keys(days).length > 0;
  const banner = hasData && staleDays > settings.backupReminderDays && settings.bannerDismissedOn !== state.today
    ? h("div.banner",
        h("span.grow", settings.lastExportAt ? `Last backup ${Math.floor(staleDays)} days ago.` : "No backup yet."),
        h("button.secondary", { onclick: () => { location.hash = "settings"; } }, "Back up"),
        h("button.ghost", {
          "aria-label": "Dismiss",
          onclick: async () => { await put("settings", { key: "bannerDismissedOn", value: state.today }); refresh(); },
        }, "✕"))
    : null;

  // ---- Day chips (today and the editable past days) ----
  const chips = h("div.day-chips", editable.slice().reverse().map((k) =>
    h("button", {
      "aria-pressed": String(k === date),
      onclick: () => { state.selectedDate = k; refresh(); },
    }, k === state.today ? "Today" : k === addDays(state.today, -1) ? "Yesterday" : fmtDate(k, { weekday: "short", day: "numeric" }))
  ));

  if (!editable.includes(date)) {
    root.append(chips, h("p.locked", "This day is locked."));
    return;
  }

  // ---- Progress ring around the shower button ----
  const routine = items.filter((i) => i.active && i.cadence === "daily" && i.countsForFullRoutine);
  const doneIds = new Set(entries.map((e) => e.itemId));
  const doneCount = routine.filter((i) => doneIds.has(i.id)).length;
  const R = 104, C = 2 * Math.PI * R;
  const frac = routine.length ? doneCount / routine.length : 0;
  const ring = h("div");
  ring.innerHTML = `<svg viewBox="0 0 220 220" width="220" height="220" aria-hidden="true">
      <circle class="ring-track" cx="110" cy="110" r="${R}" fill="none" stroke-width="10"/>
      <circle class="ring-fill" cx="110" cy="110" r="${R}" fill="none" stroke-width="10" stroke-linecap="round"
        stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}"/></svg>`;

  const showerName = items.find((i) => i.id === SHOWER_ID)?.name || "Shower";
  const btn = h("button.shower-btn" + (showers.length ? ".done" : ""), {
    onclick: toggleShower,
    "aria-pressed": String(showers.length > 0),
    "aria-label": showers.length ? `${showerName} logged. Tap to undo.` : `Log ${showerName}`,
  },
    h("span.big", { "aria-hidden": "true" }, showers.length ? "✓" : "🚿"),
    h("span", showers.length ? (showers.length > 1 ? "2 showers" : "Showered") : showerName));
  const wrap = h("div.ring-wrap", ring.firstElementChild, btn);

  // ---- Shower time and second shower ----
  let timeRow = null;
  if (showers.length) {
    const t = showerTime(showers[0]);
    const val = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
    timeRow = h("div.shower-time.small.muted",
      h("label", { class: "row" }, "It was earlier",
        h("input", { type: "time", value: val, onchange: (e) => setShowerTime(e.target.value), "aria-label": "Actual shower time" })),
      showers.length < 2 ? h("button.ghost", { onclick: addSecondShower }, "+ Another shower") : null);
  }

  // ---- Today's numbers ----
  const res = result.dayResults[date];
  const kpis = h("div.kpis",
    h("div.kpi", h("b", res ? res.points : 0), h("span", isToday ? "Points today" : "Points")),
    h("div.kpi", h("b", `🔥 ${res && res.status !== "pending" ? res.streak : result.currentStreak}`), h("span", "Streak")),
    h("div.kpi", h("b", `🛡️ ${res ? res.shields : result.shields}`), h("span", "Shields")));

  // ---- Checklist ----
  const list = h("ul.checklist", items.filter((i) => i.active && i.id !== SHOWER_ID).map((item) => {
    const done = doneIds.has(item.id);
    let sub = null;
    if (item.cadence === "weekly") {
      const last = weeklyDoneOn(days, item.id, date);
      sub = last ? `Weekly · done ${last === date ? "today" : fmtDate(last, { weekday: "short" })}` : "Weekly · due";
    }
    return h("li", h("button.check" + (done ? ".done" : ""), {
      onclick: () => toggleItem(item.id),
      "aria-pressed": String(done),
    },
      h("span.box", { "aria-hidden": "true" }, done ? "✓" : ""),
      h("span.label", item.name, sub ? h("span.sub", sub) : null),
      h("span.pts", `+${item.points}`)));
  }));

  root.append(...[
    banner,
    chips,
    h("div.hero", wrap, timeRow),
    h("p.center.small.muted", `${doneCount} of ${routine.length} routine items${res?.fullRoutine ? ` · full routine +${POINTS.fullRoutine}` : ""}`),
    kpis,
    list,
  ].filter(Boolean));

  // Play the celebration after the screen is drawn.
  if (celebrate && showers.length) {
    const gained = (res ? res.points : 0) - celebrate.before;
    celebrate = null;
    btn.classList.add("pop");
    for (let i = 0; i < 8; i++) {
      wrap.append(h("span.bubble", { style: `left:${15 + Math.random() * 70}%; animation-delay:${i * 0.07}s` }));
    }
    wrap.append(h("div.float-points", `+${gained}`));
  } else {
    celebrate = null;
  }
}
