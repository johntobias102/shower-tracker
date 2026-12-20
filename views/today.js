// views/today.js — the nightly logging screen. Tap Shower, tap extras, close the app.

import { SHOWER_ID, POINTS, SHIELDS, TAGS, EVENTS, GEAR_CATEGORIES } from "../config.js";
import { put } from "../db.js";
import { addDays, showerTime, weeklyDoneOn, parseKey } from "../scoring.js";
import { h, fmtDate } from "../ui.js";

let celebrate = null; // set when a shower was just logged; played after the next render

// Days the user may still edit: today plus editWindowDays before it.
export function editableDays(state) {
  const n = state.data.settings.editWindowDays;
  return Array.from({ length: n + 1 }, (_, i) => addDays(state.today, -n + i));
}

export function render(root, { state, refresh, go }) {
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
    if (itemId === SHOWER_ID) e.gear = gear.filter((g) => g.usual && !g.retired).map((g) => g.id);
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
  const chips = h("div.top-row",
    h("div.day-chips", editable.slice().reverse().map((k) =>
      h("button", {
        "aria-pressed": String(k === date),
        onclick: () => { state.selectedDate = k; refresh(); },
      }, k === state.today ? "Today" : k === addDays(state.today, -1) ? "Yesterday" : fmtDate(k, { weekday: "short", day: "numeric" }))
    )),
    h("button.icon-btn.settings-btn", { "aria-label": "Settings", onclick: () => go("settings") }, "⚙️"));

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
  // ---- Streak at risk: today, no shower yet, past riskTime ----
  const now = new Date();
  const [rh, rm] = settings.riskTime.split(":").map(Number);
  const atRisk = isToday && !showers.length && result.currentStreak > 0 && now.getHours() * 60 + now.getMinutes() >= rh * 60 + rm;
  let riskCard = null;
  if (atRisk) {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const mins = Math.max(0, Math.ceil((midnight - now) / 60000));
    const left = `${Math.floor(mins / 60)}h ${mins % 60}m`;
    const shieldUsedYesterday = result.dayResults[addDays(date, -1)]?.status === "shielded";
    const cover = shieldUsedYesterday
      ? "Your shield already covered yesterday. Miss tonight and the streak resets."
      : result.shields > 0
        ? `A shield would cover a miss (${result.shields} held), but the streak won't grow.`
        : "No shields left. Miss tonight and it resets to 0.";
    riskCard = h("div.risk", { role: "alert" },
      h("b", `⏰ ${left} left to save your ${result.currentStreak}-day streak`),
      h("div.small", cover));
  }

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
  const wrap = h("div.ring-wrap" + (atRisk ? ".at-risk" : ""), ring.firstElementChild, btn);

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

  // ---- Progress to the next shield ----
  const shieldsNow = res ? res.shields : result.shields;
  const run = isToday ? result.realRun : null;
  const shieldLine = run === null ? null
    : shieldsNow >= settings.maxShields
      ? h("p.center.small.muted", `🛡️ Shields full (${shieldsNow}/${settings.maxShields})`)
      : h("div.shield-progress",
          h("div.small.muted", `🛡️ ${run % SHIELDS.earnEvery} of ${SHIELDS.earnEvery} shower days to your next shield`),
          h("div.dots", Array.from({ length: SHIELDS.earnEvery }, (_, i) => h("span" + (i < run % SHIELDS.earnEvery ? ".on" : "")))));

  // ---- Event card (during an event, or a teaser before it starts) ----
  let eventCard = null;
  for (const ev of EVENTS) {
    const last = ev.days[ev.days.length - 1].date;
    const teaserFrom = addDays(ev.start, -ev.teaserDays);
    if (state.today < teaserFrom || state.today > last) continue;
    const er = result.events[ev.id];
    const todayDay = ev.days.find((d) => d.date === date);
    const open = () => go("event");
    if (todayDay) {
      const dr = er.days[date] || {};
      const n = ev.days.indexOf(todayDay) + 1;
      eventCard = h("button.event-card", { onclick: open },
        h("span.ev-emoji", { "aria-hidden": "true" }, dr.door ? todayDay.reward : "🚪"),
        h("span.grow",
          h("b", `${ev.name} · Day ${n}`),
          h("span.sub", `Twist: ${todayDay.twist.text} ${dr.star ? "⭐ done" : `(+${POINTS.eventStar})`}`)),
        h("span.small.muted", `${er.doors}/${ev.days.length}`));
    } else if (state.today < ev.start) {
      const daysLeft = Math.round((parseKey(ev.start) - parseKey(state.today)) / 864e5);
      eventCard = h("button.event-card", { onclick: open },
        h("span.ev-emoji", { "aria-hidden": "true" }, ev.emoji),
        h("span.grow", h("b", ev.name), h("span.sub", `Starts in ${daysLeft} day${daysLeft === 1 ? "" : "s"}. A door a day, opened by your shower.`)));
    }
  }

  // ---- Year in review: Dec 26 – Jan 7 ----
  let reviewCard = null;
  const md = state.today.slice(5);
  if (isToday && (md >= "12-26" || md <= "01-07")) {
    const inJan = md <= "01-07";
    const year = Number(state.today.slice(0, 4)) - (inJan ? 1 : 0);
    reviewCard = h("button.event-card", {
      onclick: () => { state.statsJump = { range: "year", offset: inJan ? -1 : 0 }; go("stats"); },
    }, h("span.ev-emoji", { "aria-hidden": "true" }, "🗓️"),
      h("span.grow", h("b", `Your ${year} in review`), h("span.sub", "Showers, best streak, usual time, favorite gear. Tap to see and share.")));
  }

  // ---- After the shower: optional rating, tags and gear ----
  let after = null;
  if (showers.length) {
    const first = showers[0];
    const usedGear = first.gear || [];
    const shelf = gear.filter((g) => !g.retired || usedGear.includes(g.id));
    const catEmoji = (c) => GEAR_CATEGORIES.find((x) => x.id === c)?.emoji || "✨";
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
      }, t.label))),
      h("div.row", { style: "margin-top:12px" }, h("b.grow", "Gear used"),
        h("button.ghost", { onclick: () => go("gear") }, shelf.length ? "Manage" : "+ Add gear")),
      shelf.length
        ? h("div.chips", shelf.map((g) => h("button.chip", {
            "aria-pressed": String(usedGear.includes(g.id)),
            onclick: () => updateFirstShower((e) => ({ ...e, gear: toggleIn(e.gear, g.id) })),
          }, `${catEmoji(g.category)} ${g.name}`)))
        : h("p.small.muted", "Track the shampoo, body wash and tools you use. Mark your usual gear and it attaches to every shower."));
  }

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
    riskCard,
    h("div.hero", wrap, timeRow),
    h("p.center.small.muted", `${doneCount} of ${routine.length} routine items${res?.fullRoutine ? ` · full routine +${POINTS.fullRoutine}` : ""}`),
    kpis,
    shieldLine,
    eventCard,
    reviewCard,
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
