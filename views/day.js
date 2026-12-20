// views/day.js — one day, opened by tapping its door on the calendar.
// Tap Shower, tap extras, optionally rate and tag. Locked days show a read-only summary.

import { SHOWER_ID, POINTS, TAGS, GEAR_CATEGORIES, GEAR_SUGGESTIONS, eventFor } from "../config.js";
import { put } from "../db.js";
import { addDays, showerTime, weeklyDoneOn } from "../scoring.js";
import { editableDays } from "./today.js";
import { h, fmtDate, fmtTime as fmtTimeShort } from "../ui.js";

let celebrate = null; // set when a shower was just logged; played after the next render
const pendingGear = {}; // date -> gear ids picked before the shower is logged

export function render(root, { state, refresh, go, back }) {
  const { items, days, settings, gear } = state.data;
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
    // A new shower starts with your usual gear attached.
    if (itemId === SHOWER_ID) e.gear = pendingGear[date] || gear.filter((g) => g.usual && !g.retired).map((g) => g.id);
    // Seconds from opening the app to logging tonight's shower (Speed Logger badge).
    if (itemId === SHOWER_ID && isToday) e.secsToLog = Math.round((Date.now() - state.openedAt) / 1000);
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
    state.justOpened = date; // the calendar plays the door-opening animation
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

  // Change the first shower entry (rating, tags, gear live there).
  async function updateFirstShower(fn) {
    const first = showers[0];
    if (!first) return;
    await save(entries.map((e) => (e === first ? fn({ ...e }) : e)));
  }
  const toggleIn = (arr = [], v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  // ---- Header: back to the calendar, the date, and this door's twist ----
  const ev = eventFor(date);
  const evDay = ev && ev.days.find((d) => d.date === date);
  const evRes = (ev && result.events[ev.id]?.days[date]) || {};
  const header = h("div",
    h("button.ghost.back", { onclick: back }, "‹ Calendar"),
    h("h1", { style: "margin-bottom:4px" }, isToday ? "Tonight" : fmtDate(date, { weekday: "long", month: "long", day: "numeric" })),
    isToday ? h("p.small.muted", { style: "margin:0 0 8px" }, fmtDate(date, { weekday: "long", month: "long", day: "numeric" })) : null);
  const twistCard = evDay ? h("div.twist" + (evRes.star ? ".done" : ""),
    h("span.ev-emoji", { "aria-hidden": "true" }, evRes.door ? evDay.reward : "🚪"),
    h("span.grow", h("b", `Door ${ev.days.indexOf(evDay) + 1} · ${ev.name}`),
      h("span.sub", `Twist: ${evDay.twist.text}`)),
    h("span.small", evRes.star ? "⭐ done" : `+${POINTS.eventStar} ⭐`)) : null;

  if (!editable.includes(date)) {
    // Read-only summary of a locked day.
    const res0 = result.dayResults[date];
    const done = items.filter((i) => entries.some((e) => e.itemId === i.id));
    const first = showers[0];
    root.append(...[header, twistCard,
      h("div.card",
        h("p.small.muted", { style: "margin-top:0" }, date > state.today ? "This door hasn't opened yet." : "Past the edit window, so this day is locked."),
        res0 ? h("p", `${res0.points} points${res0.status === "shielded" ? " · 🛡️ shield used" : res0.status === "missed" ? " · missed" : ""}`) : null,
        done.length ? h("ul.summary", done.map((i) => h("li", `✓ ${i.name}${i.id === SHOWER_ID && first ? ` at ${fmtTimeShort(showerTime(first))}` : ""}`))) : h("p.muted", "Nothing logged."),
        first && first.rating ? h("p", "★".repeat(first.rating) + "☆".repeat(5 - first.rating)) : null,
        first && (first.tags || []).length ? h("div.chips", first.tags.map((t) => h("span.chip", TAGS.find((x) => x.id === t)?.label || t))) : null),
    ].filter(Boolean));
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

  // ---- After the shower: optional rating and tags ----
  let after = null;
  if (showers.length) {
    const first = showers[0];
    after = h("div.card.after",
      h("b", "How was it?"), h("span.small.muted", " optional"),
      h("div.rate", [1, 2, 3, 4, 5].map((n) => h("button", {
        "aria-label": `${n} star${n > 1 ? "s" : ""}`,
        "aria-pressed": String((first.rating || 0) >= n),
        onclick: () => updateFirstShower((e) => ({ ...e, rating: e.rating === n ? 0 : n })),
      }, (first.rating || 0) >= n ? "★" : "☆"))),
      h("div.chips", TAGS.map((t) => h("button.chip", {
        "aria-pressed": String((first.tags || []).includes(t.id)),
        onclick: () => updateFirstShower((e) => ({ ...e, tags: toggleIn(e.tags, t.id) })),
      }, t.label))));
  }

  // ---- Gear: what you're using tonight. Pick before or after tapping Shower. ----
  const first0 = showers[0];
  const picked = first0 ? (first0.gear || [])
    : (pendingGear[date] ||= gear.filter((g) => g.usual && !g.retired).map((g) => g.id));
  const shelf = gear.filter((g) => !g.retired || picked.includes(g.id));
  const catEmoji = (c) => GEAR_CATEGORIES.find((x) => x.id === c)?.emoji || "✨";
  const redraw = () => { root.replaceChildren(); render(root, { state, refresh, go, back }); };
  const toggleGear = (id) => {
    if (first0) return updateFirstShower((e) => ({ ...e, gear: toggleIn(e.gear, id) }));
    pendingGear[date] = toggleIn(pendingGear[date], id);
    redraw();
  };
  async function quickAdd(name, category) {
    const g = { id: `gear_${Date.now()}`, name, category, brand: "", upc: "", size: "", usual: true, retired: false,
      addedAt: new Date().toISOString(), note: "", purchases: [] };
    await put("gear", g);
    if (first0) await save(entries.map((e) => (e === first0 ? { ...e, gear: [...(e.gear || []), g.id] } : e)));
    else { pendingGear[date] = [...(pendingGear[date] || []), g.id]; await refresh(); }
  }
  const have = new Set(gear.filter((g) => !g.retired).map((g) => g.name.toLowerCase()));
  const ideas = GEAR_SUGGESTIONS.filter(([n]) => !have.has(n.toLowerCase())).slice(0, shelf.length < 5 ? 8 - shelf.length : 0);
  const gearCard = h("div.card.gear-pick",
    h("div.row", h("b.grow", first0 ? `Gear used · ${picked.length}` : "Gear for tonight"),
      h("button.ghost", { onclick: () => go("gear") }, shelf.length ? "Manage" : "Scan or add")),
    shelf.length ? null
      : h("p.small.muted", { style: "margin:4px 0" }, "Tap what you use. It's saved to your shelf and picked by default next time."),
    h("div.chips",
      shelf.map((g) => h("button.chip", {
        "aria-pressed": String(picked.includes(g.id)),
        onclick: () => toggleGear(g.id),
      }, `${catEmoji(g.category)} ${g.name}`)),
      ideas.map(([n, c]) => h("button.chip.idea", { onclick: () => quickAdd(n, c) }, `+ ${n}`))),
    !first0 && shelf.length ? h("p.small.muted", { style: "margin:6px 0 0" }, "Your usual gear is picked. Tap Shower to log it.") : null);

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
    header,
    twistCard,
    h("div.hero", wrap, timeRow),
    gearCard,
    h("p.center.small.muted", `${doneCount} of ${routine.length} routine items${res?.fullRoutine ? ` · full routine +${POINTS.fullRoutine}` : ""}`),
    kpis,
    list,
    after,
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
