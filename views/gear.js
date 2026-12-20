// views/gear.js — your gear inventory: what's in use, spares on the shelf,
// what's running low (a shopping list), what you paid and how often you use it.
// Scan a barcode to fill in the details; scan it again later to log a restock.

import { GEAR_CATEGORIES, GEAR_SUGGESTIONS } from "../config.js";
import { put, del } from "../db.js";
import { addDays, spending, gearItems, runOutDate, gearLife, todayKey, replaceInfo, REPLACE_DEFAULTS } from "../scoring.js";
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
let adding = false;    // the add form is open
let openId = null;     // gear id whose details are open
let filter = "all";    // all | low
let query = "";        // search text
let searchTimer;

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
  const { gear, days, skinChecks, settings, items } = state.data;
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
    adding = false;
    await save(g);
  }

  async function scan() {
    const code = await scanBarcode();
    if (!code) return;
    const existing = gear.find((g) => g.upc === code);
    if (existing) {
      // Scanning something you already have logs a restock.
      restockFor = existing.id;
      openId = existing.id;
      busy = `You already have ${existing.name}. Log what you paid below.`;
      if (existing.retired) await put("gear", { ...existing, retired: false });
      return refresh();
    }
    form.upc = code;
    adding = true;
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

  // ---- Add form (folded away until you tap Add) ----
  const field = (key, attrs) => h("input", { ...attrs, value: form[key], oninput: (e) => { form[key] = e.target.value; } });
  const catIn = h("select", { "aria-label": "Category", style: "width:auto", onchange: (e) => { form.category = e.target.value; } },
    GEAR_CATEGORIES.map((c) => h("option", { value: c.id }, `${c.emoji} ${c.label}`)));
  catIn.value = form.category;
  const names = new Set(gear.map((g) => g.name.toLowerCase()));
  const suggestions = GEAR_SUGGESTIONS.filter(([n]) => !names.has(n.toLowerCase()));
  const addCard = adding || !gear.length ? h("div.card.stack",
    h("div.row", h("b.grow", "Add gear"), gear.length ? h("button.ghost", { onclick: () => { adding = false; busy = ""; redraw(); } }, "Close") : null),
    busy ? h("div.small", { role: "status" }, busy) : null,
    h("div.row", field("name", { type: "text", class: "grow", placeholder: "Name, e.g. Head & Shoulders", "aria-label": "Gear name" }), catIn),
    h("div.row",
      field("brand", { type: "text", class: "grow", placeholder: "Brand (optional)", "aria-label": "Brand" }),
      field("price", { type: "text", inputmode: "decimal", placeholder: "Price", "aria-label": "Price paid", style: "width:100px" })),
    form.upc ? h("div.small.muted", `UPC ${displayCode(form.upc)}${form.size ? ` · ${form.size}` : ""}`) : null,
    h("button.secondary", { onclick: () => add() }, "Add gear"),
    suggestions.length ? h("div.chips", suggestions.map(([n, c]) =>
      h("button.chip", { onclick: () => add(n, c) }, `+ ${cat(c).emoji} ${n}`))) : null) : null;

  // ---- Inventory numbers ----
  const active = gear.filter((g) => !g.retired);
  const retired = gear.filter((g) => g.retired);
  const spares = active.reduce((a, g) => a + (g.stock || 0), 0);
  // Run-out forecast from how long past purchases lasted (needs 2+ purchases).
  const runOut = (g) => runOutDate(g, spend.perGear[g.id]?.lasts);
  const soon = addDays(state.today, 10);
  // ✕ on the To buy list snoozes the forecast until the next purchase moves it.
  const runningOut = (g) => { const d = runOut(g); return !!d && d <= soon && !(g.snoozeTill && d <= g.snoozeTill); };
  const low = active.filter((g) => (g.low && !(g.stock > 0)) || (!(g.stock > 0) && runningOut(g)));
  const summary = h("div.inv-kpis",
    h("button.kpi", { "aria-pressed": String(filter === "all"), onclick: () => { filter = "all"; redraw(); } }, h("b", active.length), h("span", "In use")),
    h("div.kpi", h("b", spares), h("span", "Spares")),
    h("button.kpi" + (low.length ? ".warn" : ""), { "aria-pressed": String(filter === "low"), onclick: () => { filter = filter === "low" ? "all" : "low"; redraw(); } }, h("b", low.length), h("span", "Running low")),
    h("div.kpi", h("b", fmtMoney(spend.thisYear, true)), h("span", "Spent this year")));

  // ---- Shopping list: low with no spare, or used up and still usual ----
  const toBuy = [...low, ...retired.filter((g) => g.usual)];
  const shopping = toBuy.length ? h("div.card.shop",
    h("b", `🛒 To buy (${toBuy.length})`),
    h("ul.shop-list", toBuy.map((g) => h("li.row",
      h("span.grow", `${cat(g.category).emoji} ${g.name}`, h("span.small.muted", g.retired ? " · used up"
        : !g.low && runOut(g) ? ` · runs out ~${fmtDate(runOut(g), { month: "short", day: "numeric" })}` : " · low")),
      h("button.secondary", { onclick: () => { openId = g.id; restockFor = g.id; redraw(); } }, "＋ Bought"),
      h("button.ghost", { "aria-label": `Not buying ${g.name} again`, onclick: () => save(g.retired ? { ...g, usual: false } : { ...g, low: false, snoozeTill: runOut(g) }) }, "✕"))))) : null;

  // ---- Toolbar: scan, add, search ----
  const searchIn = h("input", { type: "search", placeholder: "Search gear", "aria-label": "Search gear", value: query,
    oninput: (e) => { query = e.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => { redraw(); const el = root.querySelector("input[type=search]"); el && (el.focus(), el.setSelectionRange(query.length, query.length)); }, 250); } });
  const toolbar = h("div.inv-tools",
    h("button", { onclick: scan }, "📷 Scan"),
    h("button.secondary", { onclick: () => { adding = true; redraw(); } }, "＋ Add"),
    searchIn);

  // ---- Spending (folded) ----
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
    spendCard = h("details.card.spend-fold",
      h("summary", h("b", "Spending"), h("span.small.muted", ` · ${fmtMoney(spend.thisMonth)} this month`)),
      h("div.small.muted", { style: "margin-top:8px" }, `Last month ${fmtMoney(spend.lastMonth)} · this year ${fmtMoney(spend.thisYear)} · all time ${fmtMoney(spend.allTime)}`),
      chart,
      h("p.small.muted", "By category: see Stats."));
  }

  // ---- One item: a compact row; tap to open its details ----
  const overall = skinChecks.length ? skinChecks.reduce((s, c) => s + c.rating, 0) / skinChecks.length : null;
  const stockPill = (g) => g.retired ? h("span.pill.out", "Used up")
    : g.low && !(g.stock > 0) ? h("span.pill.low", "Low")
    : runningOut(g) && !(g.stock > 0) ? h("span.pill.low", `~${fmtDate(runOut(g), { month: "short", day: "numeric" })}`)
    : g.stock > 0 ? h("span.pill", `+${g.stock} spare`)
    : null;
  const row = (g) => {
    const uses = gearUse[g.id] || 0;
    const sp = spend.perGear[g.id] || { total: 0, count: 0 };
    const open = openId === g.id;
    const head = h("button.inv-row", { "aria-expanded": String(open), onclick: () => { openId = open ? null : g.id; restockFor = null; redraw(); } },
      h("span.grow",
        h("b", g.name, g.usual && !g.retired ? h("span.usual", " ★") : null),
        h("span.small.muted.block", [g.brand, g.size, `${uses} use${uses === 1 ? "" : "s"}`, sp.count ? fmtMoney(sp.total) : null].filter(Boolean).join(" · "))),
      replaceInfo(g, state.today)?.overdue ? h("span.pill.low", "change it") : stockPill(g),
      h("span.chev", { "aria-hidden": "true" }, open ? "⌃" : "⌄"));
    if (!open) return h("li", head);

    const skin = skinWhileUsing(g.id, days, skinChecks);
    let restock = null;
    if (restockFor === g.id) {
      const priceIn = h("input", { type: "text", inputmode: "decimal", placeholder: "Price", "aria-label": "Price paid", style: "width:100px" });
      const dateIn = h("input", { type: "date", value: state.today, "aria-label": "Date bought", max: state.today });
      const spareIn = h("input", { type: "checkbox", checked: !g.retired });
      restock = h("div.restock.stack",
        h("div.row", priceIn, dateIn),
        g.retired ? null : h("label.row.small", spareIn, "Put it on the shelf as a spare"),
        h("div.row",
          h("button.grow", { onclick: async () => {
            const price = priceValue(priceIn.value);
            if (price === null) return priceIn.focus();
            restockFor = null; busy = "";
            const purchases = [...(g.purchases || []), { date: dateIn.value || state.today, price }];
            // Bought one to replace a used-up item: it's back in use. Otherwise it's a spare (or just a price log).
            if (g.retired) await save({ ...g, purchases, retired: false, low: false });
            else await save({ ...g, purchases, stock: (g.stock || 0) + (spareIn.checked ? 1 : 0), low: spareIn.checked ? false : g.low });
          } }, "Save purchase"),
          h("button.ghost", { onclick: () => { restockFor = null; busy = ""; redraw(); } }, "Cancel")));
    }
    // Used it up: remember the date, so "how long it lasted" ends here.
    const finish = async () => {
      const finished = [...(g.finished || []), todayKey()];
      if (g.stock > 0) await save({ ...g, stock: g.stock - 1, low: false, finished });
      else await save({ ...g, retired: true, low: false, finished });
    };
    const life = gearLife(g, state.data.days, state.today);
    const md = (k) => fmtDate(k, { month: "short", day: "numeric" });
    const lifeCard = life.bottles.length ? h("div.life",
      h("div.life-kpis",
        h("div", h("b", life.avgDays ? `${life.avgDays} d` : "—"), h("span", "one lasts")),
        h("div", h("b", life.avgUses ?? (life.totalUses || "—")), h("span", life.avgUses ? "uses each" : "uses so far")),
        h("div", h("b", life.perUse ? fmtMoney(life.perUse) : "—"), h("span", "per use"))),
      h("ul.life-list", [...life.bottles].reverse().map((b) => h("li.row",
        h("span.grow", `${md(b.start)} → ${b.open ? "now" : md(b.end)}`, h("span.small.muted.block",
          `${b.days} day${b.days === 1 ? "" : "s"} · ${b.uses} use${b.uses === 1 ? "" : "s"}${b.open ? " so far" : ""}`)),
        h("b", b.perUse ? `${fmtMoney(b.perUse)}/use` : b.price ? fmtMoney(b.price) : "—")))),
      h("p.small.muted", { style: "margin:4px 0 0" }, "Each purchase starts a new one. It ends at the next purchase, or when you tap Used it up."))
      : h("p.small.muted", "Add a purchase with ＋ Bought to see how long each one lasts and what it costs per use.");
    const detail = h("div.inv-detail",
      h("div.row",
        h("input.grow", { type: "text", value: g.name, "aria-label": "Gear name",
          onchange: (e) => e.target.value.trim() && save({ ...g, name: e.target.value.trim() }) }),
        (() => { const sel = h("select", { "aria-label": "Category", style: "width:auto", onchange: (e) => save({ ...g, category: e.target.value }) },
          GEAR_CATEGORIES.map((c) => h("option", { value: c.id }, `${c.emoji} ${c.label}`))); sel.value = g.category; return sel; })()),
      h("div.small.muted", { style: "margin:6px 0" },
        [g.brand, g.size, g.upc ? `UPC ${displayCode(g.upc)}` : null].filter(Boolean).join(" · "),
        gearLast[g.id] ? `${g.brand || g.size || g.upc ? " · " : ""}last used ${fmtDate(gearLast[g.id], { month: "short", day: "numeric" })}` : ""),
      sp.count ? h("div.small",
        `💵 ${fmtMoney(sp.total)} over ${sp.count} purchase${sp.count === 1 ? "" : "s"}`,
        sp.last ? ` · last ${fmtMoney(sp.last.price)}` : "",
        sp.perUse ? ` · ${fmtMoney(sp.perUse)} per use` : "",
        sp.lasts ? ` · lasts ~${sp.lasts} days` : "",
        runOut(g) && !g.retired ? ` · runs out ~${fmtDate(runOut(g), { month: "short", day: "numeric" })}` : "") : null,
      (() => {
        // Replace reminder: on by default for loofahs and sponges.
        const ri = replaceInfo(g, state.today);
        const every = g.replaceEvery ?? REPLACE_DEFAULTS[g.category] ?? 0;
        const input = h("input", { type: "number", inputmode: "numeric", min: "0", max: "365", value: String(every || ""), placeholder: "off",
          "aria-label": "Replace every how many days", onchange: (e) => save({ ...g, replaceEvery: Math.max(0, parseInt(e.target.value, 10) || 0) }) });
        return g.retired ? null : h("div.replace-set.small",
          h("span", "🔄 Replace every"), input, h("span", "days"),
          ri ? h("span.grow.muted", ri.overdue ? `· ${ri.age} days old, time for a new one` : `· next ${fmtDate(ri.due, { month: "short", day: "numeric" })}`) : h("span.grow.muted", "· off"),
          ri ? h("button.secondary", { onclick: () => save({ ...g, replacedAt: todayKey(), ...(g.stock > 0 ? { stock: g.stock - 1 } : {}) }) }, "Changed it") : null);
      })(),
      h("div.small.muted", "How long it lasts"),
      lifeCard,
      h("div.small.muted", "Used for"),
      h("div.chips", items.filter((i) => i.active).map((i) => {
        const on = gearItems(g, items).includes(i.id);
        return h("button.chip", { "aria-pressed": String(on),
          onclick: () => save({ ...g, items: on ? gearItems(g, items).filter((x) => x !== i.id) : [...gearItems(g, items), i.id] }) }, i.name);
      })),
      skin ? h("div.small", `💆 Skin ${skin.avg.toFixed(1)}/5 while using it${overall ? ` (overall ${overall.toFixed(1)})` : ""}`) : null,
      g.retired ? null : h("div.row.inv-stock",
        h("span.grow.small", "Spares on the shelf"),
        h("div.stepper",
          h("button", { "aria-label": "One less spare", onclick: () => save({ ...g, stock: Math.max(0, (g.stock || 0) - 1) }) }, "−"),
          h("b", String(g.stock || 0)),
          h("button", { "aria-label": "One more spare", onclick: () => save({ ...g, stock: (g.stock || 0) + 1, low: false }) }, "+"))),
      g.retired ? null : h("div.row.small",
        h("label.row.grow", h("input", { type: "checkbox", checked: g.usual, onchange: (e) => save({ ...g, usual: e.target.checked }) }), "Usual (picked by default)"),
        h("label.row", h("input", { type: "checkbox", checked: !!g.low, onchange: (e) => save({ ...g, low: e.target.checked }) }), "Running low")),
      sp.count ? h("details.small", h("summary", "Purchases"),
        h("ul.purchases", [...g.purchases].sort((a, b) => (a.date < b.date ? 1 : -1)).map((p) =>
          h("li.row", h("span.grow", `${fmtDate(p.date, { month: "short", day: "numeric", year: "numeric" })} · ${fmtMoney(p.price)}`),
            h("button.ghost", { "aria-label": "Delete purchase", onclick: () => save({ ...g, purchases: g.purchases.filter((x) => x !== p) }) }, "✕"))))) : null,
      restock,
      g.retired
        ? h("div.row", restockFor === g.id ? null : h("button", { onclick: () => { restockFor = g.id; redraw(); } }, "＋ Bought another"),
            h("button.secondary", { onclick: () => save({ ...g, retired: false }) }, "Back in use"),
            h("button.ghost", { onclick: async () => { if (confirm(`Delete ${g.name}? Its use and purchase history goes with it.`)) { openId = null; await del("gear", g.id); refresh(); } } }, "Delete"))
        : h("div.row",
            restockFor === g.id ? null : h("button.secondary.grow", { onclick: () => { restockFor = g.id; redraw(); } }, "＋ Bought"),
            h("button.secondary.grow", { onclick: finish }, g.stock > 0 ? "Finished one (open a spare)" : "Used it up")));
    return h("li.open", head, detail);
  };

  // ---- The list, grouped by category ----
  const q = query.trim().toLowerCase();
  const match = (g) => !q || [g.name, g.brand, cat(g.category).label].join(" ").toLowerCase().includes(q);
  const shown = (filter === "low" ? low : active).filter(match)
    .sort((a, b) => (gearUse[b.id] || 0) - (gearUse[a.id] || 0));
  const groups = GEAR_CATEGORIES.map((c) => ({ c, list: shown.filter((g) => cat(g.category).id === c.id) })).filter((x) => x.list.length);
  const groupEls = groups.map(({ c, list }) => {
    const catSpend = spend.byCategory[c.id] || 0;
    return h("section.inv-group",
      h("div.row.inv-group-head", h("b.grow", `${c.emoji} ${c.label}`),
        h("span.small.muted", `${list.length}${catSpend ? ` · ${fmtMoney(catSpend, true)} this year` : ""}`)),
      h("ul.inv-list.card", list.map(row)));
  });
  const usedUp = retired.filter(match);

  root.append(...[
    back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
    h("h1", "Gear"),
    summary,
    toolbar,
    adding ? null : busy ? h("div.small", { role: "status" }, busy) : null,
    addCard,
    shopping,
    filter === "low" ? h("p.small.muted", "Showing items running low. ", h("button.ghost", { onclick: () => { filter = "all"; redraw(); } }, "Show all")) : null,
    groupEls.length ? groupEls : h("p.muted", q ? "Nothing matches." : filter === "low" ? "Nothing is running low." : "Nothing on the shelf yet."),
    usedUp.length ? h("details.inv-group.used-up", h("summary", h("b", `Used up & retired (${usedUp.length})`)), h("ul.inv-list.card", usedUp.map(row))) : null,
    spendCard,
  ].flat().filter(Boolean));
}
