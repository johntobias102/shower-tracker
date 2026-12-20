// views/log.js — everything you've logged, newest first: routines, light days,
// skin check-ins and gear purchases. Tap a row to see or edit it.

import { SHOWER_ID, RINSE_ID, TAGS, MOODS, TEMPS, GEAR_CATEGORIES, eventFor } from "../config.js";
import { addDays, parseKey, showerTime, isDaily } from "../scoring.js";
import { h, fmtDate, fmtTime, fmtMoney } from "../ui.js";

let filter = "all"; // all | shower | skin | gear
let query = "";

// One row per thing logged: { date, sort, kind, emoji, title, stars, lines[], open() }.
function rows(state, go) {
  const { days, skinChecks, gear, settings, items } = state.data;
  const routine = items.filter((i) => i.active && isDaily(i) && i.countsForFullRoutine && i.id !== SHOWER_ID);
  const itemName = (id) => items.find((i) => i.id === id)?.name || id;
  const { result } = state;
  const allTags = [...TAGS, ...(settings.customTags || [])];
  const tagLabel = (id) => allTags.find((t) => t.id === id)?.label || id;
  const gearById = Object.fromEntries(gear.map((g) => [g.id, g]));
  const ce = (c) => GEAR_CATEGORIES.find((x) => x.id === c)?.emoji || "✨";
  const openDay = (k) => () => { state.selectedDate = k; go("day"); };
  const out = [];

  for (const [k, d] of Object.entries(days)) {
    const entries = d.entries || [];
    const showers = entries.filter((e) => e.itemId === SHOWER_ID);
    const ev = eventFor(k);
    const door = ev && ev.days.find((x) => x.date === k);
    const er = ev && result.events[ev.id]?.days[k];
    // The rest of the routine that day: "✓ 4 of 6 routine" (+ every-few-days extras).
    const ids = new Set(entries.map((e) => e.itemId));
    const doneR = routine.filter((i) => ids.has(i.id)).length;
    const extras = [...ids].filter((id) => id !== SHOWER_ID && id !== RINSE_ID && !routine.some((i) => i.id === id)).map(itemName);
    const routineLine = routine.length || extras.length
      ? `✓ ${doneR} of ${routine.length} routine${result.dayResults[k]?.deepClean ? " · ✨ deep clean" : result.dayResults[k]?.fullRoutine ? " · full" : ""}${extras.length ? ` · ${extras.join(", ")}` : ""}` : null;
    showers.forEach((s, i) => {
      const t = showerTime(s);
      const mood = MOODS.find((m) => m.id === s.mood);
      const facts = [s.temp ? TEMPS.find((x) => x.id === s.temp)?.label : null, s.minutes ? `${s.minutes} min` : null, ...(s.tags || []).map(tagLabel)].filter(Boolean);
      const gearLine = (s.gear || []).map((id) => gearById[id]).filter(Boolean).map((g) => ce(g.category)).join("");
      const doorLine = i === 0 && er?.door ? `${door.reward} Day ${ev.days.indexOf(door) + 1}${er.star ? " · ⭐" : ""}` : null;
      out.push({
        date: k, sort: t.toISOString(), kind: "shower", emoji: mood ? mood.emoji : "🚿",
        title: `${fmtDate(k, { weekday: "short" })} · ${fmtTime(t)}${i ? " · 2nd time" : ""}`,
        stars: s.rating || 0,
        lines: [facts.join(" · "), [gearLine, doorLine].filter(Boolean).join(" · "), i === 0 ? routineLine : null, s.note ? `“${s.note}”` : null].filter(Boolean),
        search: [facts.join(" "), (s.gear || []).map((id) => gearById[id]?.name).join(" "), s.note || "", mood?.label || ""].join(" "),
        open: openDay(k),
      });
    });
    // A day with routine items but no shower still shows up.
    if (!showers.length && !entries.some((e) => e.itemId === RINSE_ID) && ids.size) {
      out.push({ date: k, sort: k + "T19", kind: "shower", emoji: "🪥", title: `${fmtDate(k, { weekday: "short" })} · No shower`,
        lines: [routineLine].filter(Boolean), search: "routine", open: openDay(k) });
    }
    if (!showers.length && entries.some((e) => e.itemId === RINSE_ID)) {
      const counted = result.dayResults[k]?.status === "rinsed";
      out.push({ date: k, sort: k + "T20", kind: "shower", emoji: "🍃", title: `${fmtDate(k, { weekday: "short" })} · Light day`,
        lines: [counted ? "Reward unlocked, streak held" : "Didn't count (one per week)", routineLine].filter(Boolean), search: "light day", open: openDay(k) });
    }
  }
  for (const c of skinChecks) {
    out.push({ date: c.date, sort: c.date + "T12", kind: "skin", emoji: "🪞", title: `${fmtDate(c.date, { weekday: "short" })} · Skin check-in ${c.rating}/5`,
      lines: [c.note ? `“${c.note}”` : null, c.photo ? "📷 Photo" : null].filter(Boolean), search: "skin " + (c.note || ""), open: () => go("skin") });
  }
  for (const g of gear) {
    (g.purchases || []).forEach((b, i) => out.push({
      date: b.date, sort: b.date + "T10", kind: "gear", emoji: ce(g.category),
      title: `${fmtDate(b.date, { weekday: "short" })} · ${i ? "Restocked" : "Bought"} ${g.name}`,
      lines: [b.price ? fmtMoney(Number(b.price)) : null, g.brand || null].filter(Boolean).length ? [[b.price ? fmtMoney(Number(b.price)) : null, g.brand || null].filter(Boolean).join(" · ")] : [],
      search: `${g.name} ${g.brand || ""}`, open: () => go("gear"),
    }));
  }
  return out.sort((a, b) => (a.sort < b.sort ? 1 : -1));
}

// "This week", "Last week", then "December 2026".
function groupLabel(date, today) {
  const base = parseKey(today);
  const weekStart = addDays(today, -base.getDay());
  if (date >= weekStart) return "This week";
  if (date >= addDays(weekStart, -7)) return "Last week";
  return parseKey(date).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function render(root, ctx) {
  const { state, go } = ctx;
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const q = query.trim().toLowerCase();
  const list = rows(state, go)
    .filter((r) => filter === "all" || r.kind === filter)
    .filter((r) => !q || (r.title + " " + r.search + " " + r.lines.join(" ")).toLowerCase().includes(q));

  const search = h("input", { type: "text", placeholder: "Search tags, gear, notes", value: query, "aria-label": "Search the log",
    oninput: (e) => { query = e.target.value; clearTimeout(search._t); search._t = setTimeout(() => { redraw(); root.querySelector("input")?.focus(); }, 250); } });

  const items = [];
  let lastGroup = null;
  for (const r of list) {
    const g = groupLabel(r.date, state.today);
    if (g !== lastGroup) { items.push(h("li.group", g)); lastGroup = g; }
    items.push(h("li", h("button.log-row", { onclick: r.open },
      h("span.h-emoji", { "aria-hidden": "true" }, r.emoji),
      h("span.grow", h("b", r.title), r.stars ? h("span.stars-sm", " " + "★".repeat(r.stars) + "☆".repeat(5 - r.stars)) : null,
        r.lines.map((l) => h("span.small.muted.block", l))),
      h("span.muted", { "aria-hidden": "true" }, "›"))));
  }

  root.append(
    ctx.back ? h("button.ghost.back", { onclick: ctx.back }, "‹ Settings") : null,
    h("h1", "Log"),
    h("div.chips", [["all", "All"], ["shower", "🚿 Showers"], ["skin", "🪞 Skin"], ["gear", "🧴 Gear"]].map(([id, label]) =>
      h("button.chip", { "aria-pressed": String(filter === id), onclick: () => { filter = id; redraw(); } }, label))),
    h("div", { style: "margin:10px 0" }, search),
    items.length ? h("ul.history.card.log", items)
      : h("p.muted", q ? "Nothing matches." : "Nothing logged yet. Tap a day on Home to log a shower."),
  );
}
