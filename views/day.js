// views/day.js — one day, opened by tapping it on the calendar.
// Shower is the first checklist row (it keeps the streak); logging it opens its details sheet.
// Locked days show a read-only summary.

import { SHOWER_ID, RINSE_ID, RINSE_EVERY, POINTS, TAGS, TAG_GROUPS, MOODS, TEMPS, GEAR_CATEGORIES, GEAR_SUGGESTIONS, eventFor } from "../config.js";
import { put, setSetting } from "../db.js";
import { addDays, showerTime, gearItems, itemSlot, isDaily, dueInfo, everyLabel, replaceInfo } from "../scoring.js";
import { editableDays } from "./today.js";
import { openPage as openSettingsPage } from "./settings.js";
import { h, fmtDate, fmtTime as fmtTimeShort, dragToClose, queueCard } from "../ui.js";

let celebrate = null; // set when a shower was just logged; played after the next render
const pendingGear = {}; // date -> gear ids picked before the shower is logged
let sheetFor = null;    // date whose "How was it?" sheet is open
let addingTag = false;  // the custom tag input is showing
let showTags = false;   // the tag section of the shower sheet is unfolded
let gearFor = null;     // item id whose gear picker is open
let undo = null;        // { date, entries, text, at } for the 4-second Undo bar
let undoTimer = null;
// Every tap in the shower sheet saves and redraws the screen. Remember that the
// sheet was already open so it doesn't replay its opening animation, and keep
// its scroll position and any note still being typed.
let sheetShown = null;  // date whose sheet was on screen at the last render
let sheetScroll = 0;
let noteDraft = null;   // { date, text } typed but not saved yet
let tick = null;        // the shower timer's 1-second clock

// Shower timer: settings.showerTimer = { date, startedAt } while one runs, so it
// survives closing the app. After an hour it asks "Still going?".
export const TIMER_STALE_MS = 60 * 60e3;
export const fmtElapsed = (ms) => {
  const t = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(t / 60), sec = String(t % 60).padStart(2, "0");
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};
// Keep an element showing the time since startedAt, once a second, while it's on screen.
export function liveClock(el, startedAt) {
  clearInterval(tick);
  const start = new Date(startedAt).getTime();
  el.textContent = fmtElapsed(Date.now() - start);
  const id = setInterval(() => {
    // Stop once the screen that showed it is gone.
    if (!el.isConnected) { clearInterval(id); if (tick === id) tick = null; return; }
    el.textContent = fmtElapsed(Date.now() - start);
  }, 1000);
  tick = id;
}

// Open the log sheet for a day (used by the calendar's door sheet too).
export function openSheet(date) { sheetFor = date; }

// What a door's twist needs, as a button: { label, run(ctx) } or null.
export function twistAction(twist, date, { go, state }) {
  if (twist.type === "skin") return { label: "📷 Do it now", run: () => go("skin") };
  if (["tag", "rated", "gearCount"].includes(twist.type)) return { label: "✍️ Do it now", run: () => { state.selectedDate = date; sheetFor = date; go("day"); } };
  return null;
}

export function render(root, { state, refresh, go, back }) {
  const { items, days, settings, gear } = state.data;
  const { result } = state;
  const date = state.selectedDate;
  const editable = editableDays(state);
  const isToday = date === state.today;
  const entries = days[date]?.entries || [];
  const showers = entries.filter((e) => e.itemId === SHOWER_ID);
  const dayRes = result.dayResults[date] || { points: 0 };
  const redraw = () => { root.replaceChildren(); render(root, { state, refresh, go, back }); };

  // Save a changed entry list, then recompute everything.
  async function save(newEntries) {
    const wasDeep = !!result.dayResults[date]?.deepClean;
    await put("days", { ...(days[date] || {}), date, entries: newEntries, note: days[date]?.note || "" });
    await refresh();
    if (!wasDeep && state.result.dayResults[date]?.deepClean)
      queueCard({ emoji: "✨", title: "Deep clean!", text: `Shower and every item done. +${POINTS.deepClean} bonus.`, first: true });
  }
  const newEntry = (itemId) => {
    const e = { itemId, loggedAt: new Date().toISOString(), location: null };
    // A new entry starts with the usual gear for that item attached.
    const usual = gear.filter((g) => g.usual && !g.retired && gearItems(g, items).includes(itemId)).map((g) => g.id);
    if (itemId === SHOWER_ID) e.gear = pendingGear[date] || usual;
    else if (usual.length) e.gear = usual;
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
      armUndo("Removed the shower");
      return save(entries.filter((e) => e !== last));
    }
    return logShower(newEntry(SHOWER_ID));
  }
  // ---- Shower timer ----
  const timer = settings.showerTimer?.date === date ? settings.showerTimer : null;
  async function startTimer() {
    await setSetting("showerTimer", { date, startedAt: new Date().toISOString() });
    await refresh();
  }
  async function cancelTimer() {
    await setSetting("showerTimer", null);
    await refresh();
  }
  // End: log the shower at the start time with its real length. forgot: log it
  // without a length (set it in the sheet).
  async function endTimer(forgot = false) {
    if (!timer) return;
    const ms = Date.now() - new Date(timer.startedAt).getTime();
    const e = newEntry(SHOWER_ID);
    e.actualTime = timer.startedAt;
    if (!forgot) { e.minutes = Math.max(1, Math.round(ms / 60000)); e.timedSecs = Math.round(ms / 1000); e.timed = true; }
    await setSetting("showerTimer", null);
    await logShower(e);
  }
  async function logShower(entry) {
    const before = dayRes.points;
    celebrate = { before };
    state.justOpened = date; // the calendar plays the door-opening animation
    const rinse = entries.find((e) => e.itemId === RINSE_ID); // a real shower replaces a quick rinse
    await save([...entries.filter((e) => e !== rinse), entry]);
    setTimeout(() => { if (state.tab === "day" && state.selectedDate === date && !sheetFor) { sheetFor = date; redraw(); } }, 700);
  }
  async function addSecondShower() {
    await save([...entries, newEntry(SHOWER_ID)]);
  }
  // Remember the entries before a tap so the Undo bar can put them back.
  function armUndo(text) {
    undo = { date, entries, text, at: Date.now() };
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => { undo = null; if (state.tab === "day") redraw(); }, 4000);
  }
  async function toggleItem(id) {
    const has = entries.some((e) => e.itemId === id);
    armUndo(`${has ? "Unchecked" : "Checked"} ${items.find((i) => i.id === id)?.name || "item"}`);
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
    // A note still being typed rides along with any other change in the sheet,
    // so a tap that blurs the note box can't save over it.
    const draft = noteDraft?.date === date ? { note: noteDraft.text.trim() } : {};
    await save(entries.map((e) => (e === first ? fn({ ...e, ...draft }) : e)));
  }
  const toggleIn = (arr = [], v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  // ---- Header: back to the calendar, the date, and this door's twist ----
  const ev = eventFor(date);
  const evDay = ev && ev.days.find((d) => d.date === date);
  const evRes = (ev && result.events[ev.id]?.days[date]) || {};
  const header = h("div",
    h("button.ghost.back", { onclick: back }, "‹ Calendar"),
    h("h1", { style: "margin-bottom:4px" }, isToday ? "Today" : fmtDate(date, { weekday: "long", month: "long", day: "numeric" })),
    isToday ? h("p.small.muted", { style: "margin:0 0 8px" }, fmtDate(date, { weekday: "long", month: "long", day: "numeric" })) : null);
  const twistCard = evDay ? h("div.twist" + (evRes.star ? ".done" : ""),
    h("span.ev-emoji", { "aria-hidden": "true" }, evRes.door ? evDay.reward : "🎁"),
    h("span.grow", h("b", `Day ${ev.days.indexOf(evDay) + 1} · ${ev.name}`),
      h("span.sub", `Twist: ${evDay.twist.text}`)),
    h("span.small", evRes.star ? "⭐ done" : `+${POINTS.eventStar} ⭐`)) : null;
  const act = evDay && !evRes.star && editable.includes(date) ? twistAction(evDay.twist, date, { go, state }) : null;
  if (act && twistCard) {
    twistCard.append(h("button.secondary.twist-do", { onclick: () => {
      if (act.label.startsWith("✍️") && !showers.length) return; // log the shower first
      act.run();
    } }, showers.length || !act.label.startsWith("✍️") ? act.label : "Log the routine first"));
  }

  if (!editable.includes(date)) {
    // Read-only summary of a locked day.
    const res0 = result.dayResults[date];
    const done = items.filter((i) => entries.some((e) => e.itemId === i.id));
    const first = showers[0];
    root.append(...[header, twistCard,
      h("div.card",
        h("p.small.muted", { style: "margin-top:0" }, date > state.today ? "This day hasn't come yet." : `Past the edit window (${settings.editWindowDays} days), so this day is locked. You can change the window in Settings → Rules.`),
        res0 ? h("p", `${res0.points} points${res0.status === "shielded" ? " · 🛡️ shield used" : res0.status === "rinsed" ? " · 🍃 light day" : res0.status === "missed" ? " · missed" : ""}`) : null,
        done.length ? h("ul.summary", done.map((i) => h("li", `✓ ${i.name}${i.id === SHOWER_ID && first ? ` at ${fmtTimeShort(showerTime(first))}` : ""}`))) : h("p.muted", "Nothing logged."),
        first && first.rating ? h("p", "★".repeat(first.rating) + "☆".repeat(5 - first.rating)) : null,
        first && (first.tags || []).length ? h("div.chips", first.tags.map((t) => h("span.chip", [...TAGS, ...(settings.customTags || [])].find((x) => x.id === t)?.label || t))) : null),
    ].filter(Boolean));
    return;
  }

  const routine = items.filter((i) => i.active && isDaily(i) && i.countsForFullRoutine);
  const doneIds = new Set(entries.map((e) => e.itemId));
  const doneCount = routine.filter((i) => doneIds.has(i.id)).length;
  const showerItem = items.find((i) => i.id === SHOWER_ID) || { name: "Shower", points: POINTS.shower || 50 };

  // ---- Shower: a checklist row. Tap to log it; once logged, tap for its details.
  // ▶ Timer starts a timed shower; while it runs the row shows the clock and tapping it ends it.
  const running = !showers.length && timer;
  const stale = running && Date.now() - new Date(timer.startedAt).getTime() > TIMER_STALE_MS;
  let showerBtn;
  if (running) {
    const clock = h("b.timer-clock", "0:00");
    liveClock(clock, timer.startedAt);
    showerBtn = h("button.check.shower-check.running", { onclick: () => endTimer(), "aria-label": "End the shower timer and log it" },
      h("span.box", { "aria-hidden": "true" }, "■"),
      h("span.label", `🚿 ${showerItem.name} `, clock,
        h("span.sub", stale ? `Still going? Started ${fmtTimeShort(new Date(timer.startedAt))}.` : `Started ${fmtTimeShort(new Date(timer.startedAt))} · tap to end`)),
      h("span.pts", "End"));
  } else {
    showerBtn = h("button.check.shower-check" + (showers.length ? ".done" : ""), {
      onclick: () => { if (showers.length) { sheetFor = date; redraw(); } else toggleShower(); },
      "aria-label": showers.length ? `${showerItem.name} logged. Tap for details.` : `Log ${showerItem.name}`,
    },
      h("span.box", { "aria-hidden": "true" }, showers.length ? "✓" : ""),
      h("span.label", `🚿 ${showerItem.name}`,
        h("span.sub", showers.length
          ? `${fmtTimeShort(showerTime(showers[0]))}${showers[0].minutes ? ` · ${showers[0].minutes} min` : ""}${showers.length > 1 ? " · twice" : ""} · tap for details`
          : isToday ? "Keeps your streak · ▶ times it" : "Keeps your streak")),
      h("span.pts", `+${showerItem.points}`));
  }
  const showerLi = h("li.check-li.shower-li" + (running ? ".timer-li" : ""), showerBtn,
    running
      ? h("div.timer-actions",
          stale ? h("button.secondary", { onclick: () => endTimer(true) }, "Forgot to stop · log without length") : null,
          h("button.ghost", { "aria-label": "Cancel the timer", onclick: cancelTimer }, "Cancel timer"))
      : [!showers.length && isToday ? h("button.timer-btn", { "aria-label": "Start the shower timer", onclick: startTimer }, "▶") : null,
         h("button.gear-btn", { "aria-label": "Shower gear", "aria-expanded": String(gearFor === SHOWER_ID),
           onclick: () => { gearFor = gearFor === SHOWER_ID ? null : SHOWER_ID; redraw(); } }, "🧴")]);

  // ---- Light day: a weekly pass for days you can't shower ----
  const rinseEntry = entries.find((e) => e.itemId === RINSE_ID);
  const rinseOk = rinseAllowed(result, date);
  let rinseRow = null;
  const lateEnough = !isToday || new Date().getHours() >= 18;
  if (!showers.length && !timer && (lateEnough || rinseEntry)) {
    rinseRow = rinseEntry
      ? h("div.rinse-row.small", h("span.grow", dayRes.status === "rinsed" ? "🍃 Light day logged. Reward unlocked, streak held." : "🍃 Light day logged, but one already counted this week."),
          h("button.ghost", { onclick: () => save(entries.filter((e) => e !== rinseEntry)) }, "Undo"))
      : h("div.rinse-row.small",
          h("span.grow.muted", rinseOk ? "Can't shower today? A light day unlocks the reward and holds your streak (no points)." : "Light day used this week."),
          rinseOk ? h("button.ghost", { onclick: () => save([...entries, { itemId: RINSE_ID, loggedAt: new Date().toISOString() }]) }, "🍃 Light day") : null);
  }

  // ---- Today's numbers ----
  const res = result.dayResults[date];
  const kpis = h("div.kpis",
    h("div.kpi", h("b", res ? res.points : 0), h("span", isToday ? "Points today" : "Points")),
    h("div.kpi", h("b", `🔥 ${res && res.status !== "pending" ? res.streak : result.currentStreak}`), h("span", "Streak")),
    h("div.kpi", h("b", `🛡️ ${res ? res.shields : result.shields}`), h("span", "Shields")));

  // ---- "How was it?": a summary on the page, and the full sheet ----
  let after = null, sheet = null;
  if (showers.length) {
    const f = showers[0];
    const allTags = [...TAGS, ...(settings.customTags || [])];
    const tagLabel = (id) => allTags.find((t) => t.id === id)?.label || id;
    const mood = MOODS.find((m) => m.id === f.mood);
    const bits = [f.rating ? "★".repeat(f.rating) : null, f.temp ? TEMPS.find((t) => t.id === f.temp)?.label : null,
      f.minutes ? `${f.minutes} min` : null, ...(f.tags || []).map(tagLabel)].filter(Boolean);
    after = h("button.card.after-sum", { onclick: () => { sheetFor = date; redraw(); } },
      h("span.ev-emoji", { "aria-hidden": "true" }, mood ? mood.emoji : "📝"),
      h("span.grow", h("b", bits.length || f.note ? "Shower details" : "How was the shower?"),
        h("span.sub", bits.length ? bits.join(" · ") : "Mood, stars, water, length, tags, a note"),
        f.note ? h("span.sub", `“${f.note}”`) : null),
      h("span", { "aria-hidden": "true" }, "›"));

    if (sheetFor === date) {
      const close = () => { sheetFor = null; addingTag = false; redraw(); };
      const t0 = showerTime(f);
      const timeVal = `${String(t0.getHours()).padStart(2, "0")}:${String(t0.getMinutes()).padStart(2, "0")}`;
      const set = (patch) => updateFirstShower((e) => ({ ...e, ...patch }));
      const tagChip = (t) => h("button.chip", {
        "aria-pressed": String((f.tags || []).includes(t.id)),
        onclick: () => updateFirstShower((e) => ({ ...e, tags: toggleIn(e.tags, t.id) })),
      }, t.label);
      const note = h("textarea", { placeholder: "Add a note…", "aria-label": "Note",
        value: noteDraft?.date === date ? noteDraft.text : f.note || "",
        oninput: (e) => { noteDraft = { date, text: e.target.value }; },
        onchange: () => set({}) });
      const tagInput = h("input", { type: "text", placeholder: "New tag, e.g. 🧖 Face mask", "aria-label": "New tag" });
      const addTag = async () => {
        const label = tagInput.value.trim();
        if (!label) return;
        const t = { id: "c_" + Date.now(), label };
        await setSetting("customTags", [...(settings.customTags || []), t]);
        addingTag = false;
        await updateFirstShower((e) => ({ ...e, tags: [...(e.tags || []), t.id] }));
      };
      const used = f.gear || [];
      const shelfAll = gear.filter((g) => (!g.retired && gearItems(g, items).includes(SHOWER_ID)) || used.includes(g.id));
      const ce = (c) => GEAR_CATEGORIES.find((x) => x.id === c)?.emoji || "✨";
      // Tapping outside, dragging down, or Done all close it and keep a typed note.
      const dismiss = () => { if (note.value.trim() !== (f.note || "")) set({ note: note.value.trim() }); close(); };
      sheet = h("div.sheet-layer", { onclick: (e) => { if (e.target.classList.contains("sheet-layer")) dismiss(); } },
        h("div.sheet", { role: "dialog", "aria-label": "How was the shower?" },
          h("div.grab"),
          h("div.row", h("h2.grow", { style: "margin:0" }, "🚿 How was the shower?"),
            h("button.ghost", { onclick: dismiss }, "Done")),
          h("div.moods", MOODS.map((m) => h("button", {
            "aria-label": m.label, "aria-pressed": String(f.mood === m.id),
            onclick: () => set({ mood: f.mood === m.id ? null : m.id }),
          }, m.emoji))),
          h("div.rate", [1, 2, 3, 4, 5].map((n) => h("button", {
            "aria-label": `${n} star${n > 1 ? "s" : ""}`, "aria-pressed": String((f.rating || 0) >= n),
            onclick: () => set({ rating: f.rating === n ? 0 : n }),
          }, (f.rating || 0) >= n ? "★" : "☆"))),
          h("div.sheet-two",
            h("div", h("div.lbl", "Water"),
              h("div.seg", TEMPS.map((t) => h("button", { "aria-pressed": String(f.temp === t.id), onclick: () => set({ temp: f.temp === t.id ? null : t.id }) }, t.label)))),
            h("div", h("div.lbl", "Length"),
              h("div.stepper",
                h("button", { "aria-label": "Shorter", onclick: () => set({ minutes: Math.max(0, (f.minutes || 10) - 1) || null }) }, "−"),
                h("b", f.minutes ? `${f.minutes} min` : "—"),
                h("button", { "aria-label": "Longer", onclick: () => set({ minutes: Math.min(120, (f.minutes || 9) + 1) }) }, "+")))),
          h("button.fold-btn", { "aria-expanded": String(showTags), onclick: () => { showTags = !showTags; redraw(); } },
            h("span.grow", "Tags", (f.tags || []).length ? h("span.muted", ` · ${(f.tags || []).map(tagLabel).join(", ")}`) : null),
            h("span", { "aria-hidden": "true" }, showTags ? "⌃" : "⌄")),
          showTags ? [
            ...TAG_GROUPS.flatMap((g) => [h("div.lbl", g.label), h("div.chips", g.tags.map((id) => TAGS.find((t) => t.id === id)).filter(Boolean).map(tagChip))]),
            h("div.lbl", "Yours"),
            h("div.chips", (settings.customTags || []).map(tagChip),
              addingTag ? null : h("button.chip.idea", { onclick: () => { addingTag = true; redraw(); } }, "+ Custom")),
            addingTag ? h("div.row", { style: "margin-top:6px" }, tagInput, h("button", { onclick: addTag }, "Add")) : null,
          ] : null,
          h("div.lbl", "Gear"),
          h("div.chips", shelfAll.map((g) => h("button.chip", {
            "aria-pressed": String(used.includes(g.id)),
            onclick: () => updateFirstShower((e) => ({ ...e, gear: toggleIn(e.gear, g.id) })),
          }, `${ce(g.category)} ${g.name}`)), h("button.chip.idea", { onclick: () => { sheetFor = null; go("gear"); } }, shelfAll.length ? "Manage" : "+ Add gear")),
          h("div.lbl", "Note"), note,
          h("div.lbl", "Time"),
          h("div.shower-time.small",
            h("input", { type: "time", value: timeVal, onchange: (e) => setShowerTime(e.target.value), "aria-label": "Shower time" }),
            showers.length < 2 ? h("button.ghost", { onclick: addSecondShower }, "+ Showered again") : h("span.muted", "Logged twice")),
          h("button", { style: "width:100%;margin-top:12px", onclick: async () => {
            if (note.value.trim() !== (f.note || "")) await set({ note: note.value.trim() });
            close();
          } }, "Save"),
          h("button.ghost.danger-text", { style: "width:100%;margin-top:6px", onclick: async () => {
            if (!confirm("Remove this shower?")) return;
            sheetFor = null; addingTag = false;
            await save(entries.filter((e) => e !== showers[showers.length - 1]));
          } }, showers.length > 1 ? "Remove the second shower" : "Remove shower")));
      dragToClose(sheet, dismiss);
      const panel = sheet.firstElementChild;
      if (sheetShown === date) {
        sheet.classList.add("still");
        requestAnimationFrame(() => { panel.scrollTop = sheetScroll; });
      } else sheetScroll = 0;
      panel.addEventListener("scroll", () => { sheetScroll = panel.scrollTop; }, { passive: true });
    }
  }
  sheetShown = sheet ? date : null;
  if (!sheet) noteDraft = null;

  // ---- Gear: what you use in the shower. Pick before or after logging it. ----
  const first0 = showers[0];
  const picked = first0 ? (first0.gear || [])
    : (pendingGear[date] ||= gear.filter((g) => g.usual && !g.retired).map((g) => g.id));
  const shelf = gear.filter((g) => (!g.retired && gearItems(g, items).includes(SHOWER_ID)) || picked.includes(g.id));
  const catEmoji = (c) => GEAR_CATEGORIES.find((x) => x.id === c)?.emoji || "✨";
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
  const showerCats = ["hair", "body", "sponge"];
  const ideas = GEAR_SUGGESTIONS.filter(([n, c]) => showerCats.includes(c) && !have.has(n.toLowerCase())).slice(0, shelf.length < 4 ? 4 - shelf.length : 0);
  const gearCard = gearFor !== SHOWER_ID ? null : h("div.card.gear-pick",
    h("div.row", h("b.grow", first0 ? `Shower gear · ${picked.length}` : "Shower gear"),
      h("button.ghost", { onclick: () => go("gear") }, shelf.length ? "Manage" : "Scan or add")),
    shelf.length ? null
      : h("p.small.muted", { style: "margin:4px 0" }, "Tap what you use. It's saved to your shelf and picked by default next time."),
    h("div.chips",
      shelf.map((g) => h("button.chip", {
        "aria-pressed": String(picked.includes(g.id)),
        onclick: () => toggleGear(g.id),
      }, `${catEmoji(g.category)} ${g.name}`)),
      ideas.map(([n, c]) => h("button.chip.idea", { onclick: () => quickAdd(n, c) }, `+ ${n}`))),
    !first0 && shelf.length ? h("p.small.muted", { style: "margin:6px 0 0" }, "Your usual gear is picked. It's saved when you log the shower.") : null);

  // ---- Checklist, grouped by when you do it ----
  const gearName = (id) => gear.find((g) => g.id === id)?.name;
  const lateIds = new Set();
  const itemRow = (item) => {
    const entry = entries.find((e) => e.itemId === item.id);
    const done = !!entry;
    const options = gear.filter((g) => !g.retired && gearItems(g, items).includes(item.id));
    const usedIds = done ? entry.gear || [] : options.filter((g) => g.usual).map((g) => g.id);
    const bits = [];
    if (!isDaily(item)) {
      const d = dueInfo(days, item, date);
      const late = d.due && d.next && d.next < date ? Math.round((new Date(date) - new Date(d.next)) / 864e5) : 0;
      const when = d.last === date ? "done today" : late ? `${late} day${late === 1 ? "" : "s"} late` : d.due ? "due" : `next ${d.next === addDays(date, 1) ? "tomorrow" : fmtDate(d.next, { weekday: "short" })}`;
      bits.push(`${everyLabel(d.every)} · ${when}`);
      if (late) lateIds.add(item.id);
    }
    if (usedIds.length) bits.push(usedIds.map(gearName).filter(Boolean).join(", "));
    const li = h("li.check-li",
      h("button.check" + (done ? ".done" : ""), { onclick: () => toggleItem(item.id), "aria-pressed": String(done) },
        h("span.box", { "aria-hidden": "true" }, done ? "✓" : ""),
        h("span.label", item.name, bits.length ? h("span.sub" + (lateIds.has(item.id) && !done ? ".late" : ""), bits.join(" · ")) : null),
        h("span.pts", `+${item.points}`)),
      options.length ? h("button.gear-btn", { "aria-label": `Gear for ${item.name}`, "aria-expanded": String(gearFor === item.id),
        onclick: () => { gearFor = gearFor === item.id ? null : item.id; redraw(); } }, "🧴") : null);
    if (gearFor !== item.id) return li;
    // Pick which gear this entry used. Before it's checked, this changes the usual set.
    const toggle = async (g) => {
      if (done) return save(entries.map((e) => (e === entry ? { ...e, gear: toggleIn(e.gear, g.id) } : e)));
      await put("gear", { ...g, usual: !g.usual });
      await refresh();
    };
    return [li, h("li.item-gear",
      h("div.small.muted", done ? "Used this time:" : "Usual gear (attached when you check it):"),
      h("div.chips", options.map((g) => h("button.chip", { "aria-pressed": String(usedIds.includes(g.id)), onclick: () => toggle(g) },
        `${GEAR_CATEGORIES.find((c) => c.id === g.category)?.emoji || "✨"} ${g.name}`))))];
  };
  const others = items.filter((i) => i.active && i.id !== SHOWER_ID);
  const slots = [
    ["🌅 Morning", others.filter((i) => isDaily(i) && itemSlot(i) === "am")],
    ["🌙 Night", others.filter((i) => isDaily(i) && itemSlot(i) === "pm")],
    ["Anytime", others.filter((i) => isDaily(i) && itemSlot(i) === "any")],
    ["🔁 Due", others.filter((i) => !isDaily(i) && (doneIds.has(i.id) || dueInfo(days, i, date).due))],
  ].filter(([, l]) => l.length);
  const list = slots.map(([label, l]) => [
    h("div.slot-head.small", label),
    h("ul.checklist", l.flatMap((i) => [itemRow(i)].flat())),
  ]);
  // Every-few-days items that aren't due: folded away, still tappable.
  const notDue = others.filter((i) => !isDaily(i) && !doneIds.has(i.id) && !dueInfo(days, i, date).due);
  if (notDue.length) list.push(h("details.fold.not-due",
    h("summary.slot-head.small", `Not due yet · ${notDue.length}`),
    h("ul.checklist", notDue.flatMap((i) => [itemRow(i)].flat()))));

  // ---- Progress: every item today, with the full routine and deep clean on the way ----
  const deepAll = items.filter((i) => i.active);
  const deepDone = deepAll.filter((i) => doneIds.has(i.id)).length;
  const deepLeft = deepAll.filter((i) => !doneIds.has(i.id));
  const routineLeft = routine.length - doneCount;
  const progress = h("div.progress-card" + (res?.deepClean ? ".deep" : ""),
    h("div.row", h("h2.grow", "Routine"), h("b", `${deepDone} of ${deepAll.length}`)),
    h("div.prog-bar", h("div", { style: `width:${deepAll.length ? (deepDone / deepAll.length) * 100 : 0}%` }),
      h("span.prog-mark", { "aria-hidden": "true" }, "✨")),
    h("div.prog-lines.small",
      h("span", res?.fullRoutine ? `✓ Full routine +${POINTS.fullRoutine}` : `Full routine: ${routineLeft} daily left`),
      h("span", res?.deepClean ? `✨ Deep clean +${POINTS.deepClean}` : `✨ Deep clean: ${deepLeft.length} left`)),
    res?.deepClean ? h("p.small.deep-note", "Shower and every item done. That's a deep clean.")
      : deepLeft.length && deepLeft.length <= 3 ? h("p.small.muted.deep-note", `For a deep clean: ${deepLeft.map((i) => (i.id === SHOWER_ID ? "Shower" : i.name)).join(", ")}`) : null);

  // ---- Skin check-in: a photo and a 1–5 rating, about once a week ----
  let skinRow = null;
  if (isToday) {
    const lastSkin = [...state.data.skinChecks].filter((c) => c.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    const skinToday = lastSkin?.date === date;
    const skinSub = skinToday ? "Done today" : lastSkin ? `Last ${fmtDate(lastSkin.date, { weekday: "short" })} · about once a week` : "Photo and a rating, about once a week";
    skinRow = [h("div.slot-head.small", "📷 Skin"), h("ul.checklist", h("li.check-li",
      h("button.check" + (skinToday ? ".done" : ""), { onclick: () => go("skin") },
        h("span.box", { "aria-hidden": "true" }, skinToday ? "✓" : "📷"),
        h("span.label", "Skin check-in", h("span.sub", skinSub)),
        h("span.pts", { "aria-hidden": "true" }, "›"))))];
  }

  root.append(...[
    header,
    twistCard,
    kpis,
    h("p.small.muted.streak-note", "🚿 The shower keeps your streak. Everything else adds points."),
    h("ul.checklist", showerLi),
    ...(isToday ? gear.map((g) => ({ g, ri: replaceInfo(g, date) })).filter((x) => x.ri?.overdue).map(({ g, ri }) =>
      h("div.replace-row.small",
        h("span", { "aria-hidden": "true" }, "🔄"),
        h("span.grow", h("b", `Time to change your ${g.name}`), h("span.block.muted", `${ri.age} days old. Swap it every ${ri.every} days.${g.stock > 0 ? " You have a spare." : ""}`)),
        h("button.secondary", { onclick: async () => { await put("gear", { ...g, replacedAt: date, ...(g.stock > 0 ? { stock: g.stock - 1 } : {}) }); await refresh(); } }, "Changed it"))) : []),
    gearCard,
    after,
    rinseRow,
    progress,
    ...list.flat(),
    ...(skinRow || []),
    h("button.ghost.edit-list", { onclick: () => { openSettingsPage("checklist"); go("settings"); } }, "✏️ Turn items on or off"),
    sheet,
    undo && undo.date === date && Date.now() - undo.at < 4000 ? h("div.undo-bar", { role: "status" },
      h("span.grow", undo.text),
      h("button.ghost", { onclick: async () => { const back = undo.entries; undo = null; clearTimeout(undoTimer); await save(back); } }, "Undo")) : null,
  ].filter(Boolean));

  // Home's "🚿 Log" button: log the shower as soon as this screen opens.
  if (state.autoLog === date) {
    state.autoLog = null;
    if (!showers.length) { toggleShower(); return; }
  }
  // Home's "■ End" button: end the running timer as soon as this screen opens.
  if (state.autoEnd === date) {
    state.autoEnd = null;
    if (timer) { endTimer(); return; }
  }

  // Play the celebration after the screen is drawn.
  if (celebrate && showers.length) {
    const gained = (res ? res.points : 0) - celebrate.before;
    celebrate = null;
    showerBtn.classList.add("pop");
    const confetti = settings.fx?.fx_confetti && (settings.shopBought || []).includes("fx_confetti");
    for (let i = 0; i < (confetti ? 16 : 8); i++) {
      showerLi.append(confetti
        ? h("span.confetti", { style: `left:${5 + Math.random() * 90}%; animation-delay:${i * 0.04}s; background:hsl(${Math.random() * 360},90%,60%)` })
        : h("span.bubble", { style: `left:${15 + Math.random() * 70}%; animation-delay:${i * 0.07}s` }));
    }
    showerLi.append(h("div.float-points", `+${gained}`));
  } else {
    celebrate = null;
  }
}

// May a quick rinse count on this date? None counted in the RINSE_EVERY days before it.
export function rinseAllowed(result, date) {
  return !(result.rinseDates || []).some((d) => d < date && d > addDaysLocal(date, -RINSE_EVERY));
}
const addDaysLocal = (k, n) => addDays(k, n);
