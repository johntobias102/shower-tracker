// views/gear.js — your gear shelf: products and tools, what you paid,
// how often you use them, and how your skin rated while using each one.
// Scan a barcode to fill in the details; scan it again later to log a restock.

import { GEAR_CATEGORIES, GEAR_SUGGESTIONS } from "../config.js";
import { put, del } from "../db.js";
import { addDays, spending } from "../scoring.js";
import { scanBarcode } from "../scanner.js";
import { lookupBarcode } from "../lookup.js";
import { displayCode } from "../barcode.js";
import { h, fmtDate, fmtMoney } from "../ui.js";

const cat = (id) => GEAR_CATEGORIES.find((c) => c.id === id) || GEAR_CATEGORIES[GEAR_CATEGORIES.length - 1];

// The add form survives re-renders.
const form = { name: "", brand: "", category: "hair", price: "", upc: "", size: "" };
const resetForm = () => Object.assign(form, { name: "", brand: "", price: "", upc: "", size: "" });
let restockFor = null; // gear id with the "bought again" form open
let busy = "";         // status line while scanning or looking up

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

const priceValue = (text) => {
  const n = parseFloat(String(text).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

export function render(root, ctx) {
  const { state, refresh, back } = ctx;
  const { gear, days, skinChecks, settings } = state.data;
  const { gearUse, gearLast, totalShowers } = state.result;
  const spend = spending(gear, gearUse, totalShowers, state.today);
  const save = async (g) => { await put("gear", g); await refresh(); };
  const redraw = () => { root.replaceChildren(); render(root, ctx); };

  async function add(name = form.name, category = form.category) {
    name = name.trim();
    if (!name) { busy = "Give it a name first."; return redraw(); }
    const price = priceValue(form.price);
    const g = {
      id: `gear_${Date.now()}`, name, category, brand: form.brand.trim(), upc: form.upc, size: form.size,
      usual: true, retired: false, addedAt: new Date().toISOString(), note: "",
      purchases: price !== null ? [{ date: state.today, price }] : [],
    };
    resetForm();
    busy = "";
    await save(g);
  }

  async function scan() {
    const code = await scanBarcode();
    if (!code) return;
    const existing = gear.find((g) => g.upc === code);
    if (existing) {
      // Scanning something you already have logs a restock.
      restockFor = existing.id;
      busy = `You already have ${existing.name}. Log what you paid below.`;
      if (existing.retired) await put("gear", { ...existing, retired: false });
      return refresh();
    }
    form.upc = code;
    if (!settings.productLookup) {
      busy = `Scanned ${displayCode(code)}. Type the name.`;
      return redraw();
    }
    busy = `Looking up ${displayCode(code)}…`;
    redraw();
    try {
      const p = await lookupBarcode(code);
      if (p) {
        Object.assign(form, { name: p.name, brand: p.brand, size: p.size, category: p.category });
        busy = `Found it${p.brand ? `: ${p.brand}` : ""}. Add a price if you like, then tap Add gear.`;
      } else {
        busy = `${displayCode(code)} isn't in Open Beauty Facts yet. Type the name.`;
      }
    } catch {
      busy = "Couldn't reach the product database (offline?). Type the name.";
    }
    redraw();
  }

  // ---- Add form ----
  const field = (key, attrs) => h("input", { ...attrs, value: form[key], oninput: (e) => { form[key] = e.target.value; } });
  const catIn = h("select", { "aria-label": "Category", style: "width:auto", onchange: (e) => { form.category = e.target.value; } },
    GEAR_CATEGORIES.map((c) => h("option", { value: c.id }, `${c.emoji} ${c.label}`)));
  catIn.value = form.category;
  const names = new Set(gear.map((g) => g.name.toLowerCase()));
  const suggestions = GEAR_SUGGESTIONS.filter(([n]) => !names.has(n.toLowerCase()));
  const addCard = h("div.card.stack",
    h("button", { onclick: scan }, "📷 Scan barcode"),
    busy ? h("div.small", { role: "status" }, busy) : null,
    h("div.row", field("name", { type: "text", class: "grow", placeholder: "Name, e.g. Head & Shoulders", "aria-label": "Gear name" }), catIn),
    h("div.row",
      field("brand", { type: "text", class: "grow", placeholder: "Brand (optional)", "aria-label": "Brand" }),
      field("price", { type: "text", inputmode: "decimal", placeholder: "Price", "aria-label": "Price paid", style: "width:100px" })),
    form.upc ? h("div.small.muted", `UPC ${displayCode(form.upc)}${form.size ? ` · ${form.size}` : ""}`) : null,
    h("button.secondary", { onclick: () => add() }, "Add gear"),
    suggestions.length ? h("div.chips", suggestions.map(([n, c]) =>
      h("button.chip", { onclick: () => add(n, c) }, `+ ${cat(c).emoji} ${n}`))) : null);

  // ---- Spending summary ----
  let spendCard = null;
  if (spend.allTime > 0) {
    const max = Math.max(1, ...spend.months.map((m) => m.total));
    const W = 320, H = 110, bw = W / spend.months.length;
    const bars = spend.months.map((m, i) => {
      const bh = (m.total / max) * (H - 34);
      const x = i * bw + 8, y = H - 18 - bh;
      const label = new Date(m.month + "-15T12:00").toLocaleDateString(undefined, { month: "short" });
      return `<rect class="bar" x="${x}" y="${y}" width="${bw - 16}" height="${bh}" rx="4"></rect>
        <text x="${x + (bw - 16) / 2}" y="${H - 4}" text-anchor="middle">${label}</text>
        <text x="${x + (bw - 16) / 2}" y="${y - 4}" text-anchor="middle">${m.total ? fmtMoney(m.total, true) : ""}</text>`;
    }).join("");
    const chart = h("div");
    chart.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Gear spending by month">${bars}</svg>`;
    const cats = Object.entries(spend.byCategory).sort((a, b) => b[1] - a[1]);
    spendCard = h("div.card",
      h("b", "Spending"),
      h("div.kpis", { style: "margin:8px 0" },
        h("div.kpi", h("b", fmtMoney(spend.thisMonth)), h("span", "This month")),
        h("div.kpi", h("b", fmtMoney(spend.thisYear)), h("span", "This year")),
        h("div.kpi", h("b", spend.perShower ? fmtMoney(spend.perShower) : "—"), h("span", "Per shower"))),
      h("div.small.muted", `Last month ${fmtMoney(spend.lastMonth)} · all time ${fmtMoney(spend.allTime)}`),
      chart,
      cats.length ? h("div.chips", cats.map(([c, v]) => h("span.chip", `${cat(c).emoji} ${cat(c).label} ${fmtMoney(v)}`))) : null);
  }

  // ---- One gear item ----
  const overall = skinChecks.length ? skinChecks.reduce((s, c) => s + c.rating, 0) / skinChecks.length : null;
  const card = (g) => {
    const uses = gearUse[g.id] || 0;
    const sp = spend.perGear[g.id] || { total: 0, count: 0 };
    const skin = skinWhileUsing(g.id, days, skinChecks);
    let restock = null;
    if (restockFor === g.id) {
      const priceIn = h("input", { type: "text", inputmode: "decimal", placeholder: "Price", "aria-label": "Price paid", style: "width:100px" });
      const dateIn = h("input", { type: "date", value: state.today, "aria-label": "Date bought", max: state.today });
      restock = h("div.restock.stack",
        h("div.row", priceIn, dateIn),
        h("div.row",
          h("button.grow", { onclick: async () => {
            const price = priceValue(priceIn.value);
            if (price === null) return priceIn.focus();
            restockFor = null; busy = "";
            await save({ ...g, purchases: [...(g.purchases || []), { date: dateIn.value || state.today, price }] });
          } }, "Save purchase"),
          h("button.ghost", { onclick: () => { restockFor = null; busy = ""; redraw(); } }, "Cancel")));
    }
    return h("div.gear-item",
      h("div.row",
        h("span.gear-emoji", { "aria-hidden": "true" }, cat(g.category).emoji),
        h("input.grow", { type: "text", value: g.name, "aria-label": "Gear name",
          onchange: (e) => e.target.value.trim() && save({ ...g, name: e.target.value.trim() }) })),
      h("div.small.muted", { style: "margin:6px 0" },
        [g.brand, cat(g.category).label, g.size].filter(Boolean).join(" · "),
        ` · used on ${uses} shower${uses === 1 ? "" : "s"}`,
        gearLast[g.id] ? ` · last ${fmtDate(gearLast[g.id], { month: "short", day: "numeric" })}` : "",
        g.upc ? ` · UPC ${displayCode(g.upc)}` : ""),
      sp.count ? h("div.small",
        `💵 ${fmtMoney(sp.total)} over ${sp.count} purchase${sp.count === 1 ? "" : "s"}`,
        sp.last ? ` · last ${fmtMoney(sp.last.price)}` : "",
        sp.perUse ? ` · ${fmtMoney(sp.perUse)} per shower` : "",
        sp.lasts ? ` · lasts ~${sp.lasts} days` : "") : null,
      skin ? h("div.small", `💆 Skin ${skin.avg.toFixed(1)}/5 while using it${overall ? ` (overall ${overall.toFixed(1)})` : ""}`) : null,
      sp.count ? h("details.small", h("summary", "Purchases"),
        h("ul.purchases", [...g.purchases].sort((a, b) => (a.date < b.date ? 1 : -1)).map((p) =>
          h("li.row", h("span.grow", `${fmtDate(p.date, { month: "short", day: "numeric", year: "numeric" })} · ${fmtMoney(p.price)}`),
            h("button.ghost", { "aria-label": "Delete purchase", onclick: () => save({ ...g, purchases: g.purchases.filter((x) => x !== p) }) }, "✕"))))) : null,
      restock,
      g.retired
        ? h("div.row", h("button.secondary", { onclick: () => save({ ...g, retired: false }) }, "Back in rotation"),
            h("button.ghost", { onclick: async () => { if (confirm(`Delete ${g.name}? Its use and purchase history goes with it.`)) { await del("gear", g.id); refresh(); } } }, "Delete"))
        : h("div.row",
            h("label.row.small.grow", h("input", { type: "checkbox", checked: g.usual, onchange: (e) => save({ ...g, usual: e.target.checked }) }), "Usual"),
            restockFor === g.id ? null : h("button.secondary", { onclick: () => { restockFor = g.id; redraw(); } }, "＋ Bought"),
            h("button.secondary", { onclick: () => save({ ...g, retired: true, usual: false }) }, "Retire")));
  };

  const active = gear.filter((g) => !g.retired).sort((a, b) => (gearUse[b.id] || 0) - (gearUse[a.id] || 0));
  const retired = gear.filter((g) => g.retired);

  root.append(...[
    back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
    h("h1", "Gear"),
    h("p.small.muted", "Products and tools you shower with. Usual gear attaches to every new shower. Scan a barcode to fill in details, or scan it again later to log a restock."),
    addCard,
    spendCard,
    h("h2", `In rotation (${active.length})`),
    active.length ? h("div.card", active.map(card)) : h("p.muted", "Nothing on the shelf yet."),
    retired.length ? h("h2", `Retired (${retired.length})`) : null,
    retired.length ? h("div.card", retired.map(card)) : null,
  ].filter(Boolean));
}
