// views/gear.js — your gear shelf: products and tools, how often you use them,
// and (once you have skin check-ins) how your skin rated while using each one.

import { GEAR_CATEGORIES, GEAR_SUGGESTIONS } from "../config.js";
import { put, del } from "../db.js";
import { addDays } from "../scoring.js";
import { h, fmtDate } from "../ui.js";

const cat = (id) => GEAR_CATEGORIES.find((c) => c.id === id) || GEAR_CATEGORIES[GEAR_CATEGORIES.length - 1];

// Average skin rating for check-ins that had this gear used in the 7 days before.
function skinWhileUsing(gearId, days, skinChecks) {
  const hits = skinChecks.filter((c) => {
    for (let i = 0; i < 7; i++) {
      const d = days[addDays(c.date, -i)];
      if (d && d.entries.some((e) => (e.gear || []).includes(gearId))) return true;
    }
    return false;
  });
  if (hits.length < 2) return null;
  return { avg: hits.reduce((s, c) => s + c.rating, 0) / hits.length, n: hits.length };
}

export function render(root, { state, refresh, back }) {
  const { gear, days, skinChecks } = state.data;
  const { gearUse, gearLast } = state.result;
  const save = async (g) => { await put("gear", g); await refresh(); };

  async function add(name, category) {
    name = name.trim();
    if (!name) return;
    // First gear items default to "usual" so they attach to every shower.
    await save({ id: `gear_${Date.now()}`, name, category, usual: true, retired: false, addedAt: new Date().toISOString(), note: "" });
  }

  const nameIn = h("input.grow", { type: "text", placeholder: "e.g. Head & Shoulders", "aria-label": "Gear name" });
  const catIn = h("select", { "aria-label": "Category", style: "width:auto" },
    GEAR_CATEGORIES.map((c) => h("option", { value: c.id }, `${c.emoji} ${c.label}`)));
  catIn.value = "hair";

  const active = gear.filter((g) => !g.retired).sort((a, b) => (gearUse[b.id] || 0) - (gearUse[a.id] || 0));
  const retired = gear.filter((g) => g.retired);
  const names = new Set(gear.map((g) => g.name.toLowerCase()));
  const suggestions = GEAR_SUGGESTIONS.filter(([n]) => !names.has(n.toLowerCase()));
  const overall = skinChecks.length ? skinChecks.reduce((s, c) => s + c.rating, 0) / skinChecks.length : null;

  const card = (g) => {
    const uses = gearUse[g.id] || 0;
    const skin = skinWhileUsing(g.id, days, skinChecks);
    return h("div.gear-item",
      h("div.row",
        h("span.gear-emoji", { "aria-hidden": "true" }, cat(g.category).emoji),
        h("input.grow", { type: "text", value: g.name, "aria-label": "Gear name",
          onchange: (e) => e.target.value.trim() && save({ ...g, name: e.target.value.trim() }) })),
      h("div.small.muted", { style: "margin:6px 0" },
        `${cat(g.category).label} · used on ${uses} shower${uses === 1 ? "" : "s"}`,
        gearLast[g.id] ? ` · last ${fmtDate(gearLast[g.id], { month: "short", day: "numeric" })}` : "",
        ` · since ${fmtDate(g.addedAt.slice(0, 10), { month: "short", day: "numeric" })}`),
      skin ? h("div.small", `💆 Skin ${skin.avg.toFixed(1)}/5 while using it${overall ? ` (overall ${overall.toFixed(1)})` : ""}`) : null,
      g.retired
        ? h("div.row", h("button.secondary", { onclick: () => save({ ...g, retired: false }) }, "Back in rotation"),
            h("button.ghost", { onclick: async () => { if (confirm(`Delete ${g.name}? Its use history goes with it.`)) { await del("gear", g.id); refresh(); } } }, "Delete"))
        : h("div.row",
            h("label.row.small.grow", h("input", { type: "checkbox", checked: g.usual, onchange: (e) => save({ ...g, usual: e.target.checked }) }), "Usual (auto-attach to showers)"),
            h("button.secondary", { onclick: () => save({ ...g, retired: true, usual: false }) }, "Retire")));
  };

  root.append(...[
    h("button.ghost.back", { onclick: back }, "‹ Back"),
    h("h1", "Gear"),
    h("p.small.muted", "The products and tools you shower with. Usual gear attaches to every new shower; tap chips on Today to adjust."),
    h("div.card.stack",
      h("div.row", nameIn, catIn),
      h("button", { onclick: () => add(nameIn.value, catIn.value) }, "Add gear"),
      suggestions.length ? h("div.chips", suggestions.map(([n, c]) =>
        h("button.chip", { onclick: () => add(n, c) }, `+ ${cat(c).emoji} ${n}`))) : null),
    h("h2", `In rotation (${active.length})`),
    active.length ? h("div.card", active.map(card)) : h("p.muted", "Nothing on the shelf yet."),
    retired.length ? h("h2", `Retired (${retired.length})`) : null,
    retired.length ? h("div.card", retired.map(card)) : null,
  ].filter(Boolean));
}
