// views/gear.js — your gear inventory: what's in use, spares on the shelf,
// what's running low (a shopping list), what you paid and how often you use it.
// Scan a barcode to fill in the details; scan it again later to log a restock.

import { GEAR_CATEGORIES, GEAR_SUGGESTIONS } from "../config.js";
import { put, del } from "../db.js";
import { addDays, spending, gearItems, runOutDate, gearLife, todayKey, replaceInfo, REPLACE_DEFAULTS } from "../scoring.js";
import { scanBarcode } from "../scanner.js";
import { lookupBarcode } from "../lookup.js";
import { displayCode } from "../barcode.js";
import { h, fmtDate, fmtMoney, section, iosRow, toggle } from "../ui.js";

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


const md = (k) => fmtDate(k, { month: "short", day: "numeric" });
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
// Leave a sub-page: back to the top of the list.
const toTop = () => window.scrollTo(0, 0);

export function render(root, ctx) {
  const { state, refresh, back } = ctx;
  const { gear, days, skinChecks, settings, items } = state.data;
  const { gearUse, gearLast, totalShowers } = state.result;
  const spend = spending(gear, gearUse, totalShowers, state.today);
  const save = async (g) => { await put("gear", g); await refresh(); };
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const openGear = (id) => { openId = id; restockFor = null; busy = ""; adding = false; toTop(); redraw(); };
  const openAdd = () => { adding = true; openId = null; toTop(); redraw(); };
  const closeAll = () => { adding = false; openId = null; restockFor = null; busy = ""; toTop(); redraw(); };

  async function add(name = form.name, category = form.category) {
    name = name.trim();
    if (!name) {
      busy = "Type a name first.";
      redraw();
      root.querySelector("input[aria-label='Gear name']")?.focus();
      return;
    }
    const price = priceValue(form.price);
    const g = {
      id: `gear_${Date.now()}`, name, category, brand: form.brand.trim(), upc: form.upc, size: form.size,
      usual: true, retired: false, addedAt: new Date().toISOString(), note: "",
      purchases: price !== null ? [{ date: state.today, price }] : [],
    };
    resetForm();
    adding = false;
    busy = `Added ${name}.`;
    toTop();
    await save(g);
  }

  async function scan() {
    const code = await scanBarcode();
    if (!code) return;
    const existing = gear.find((g) => g.upc === code);
    if (existing) {
      // Scanning something you already have logs a restock.
      adding = false;
      restockFor = existing.id;
      openId = existing.id;
      busy = `You already have ${existing.name}. Log what you paid.`;
      toTop();
      if (existing.retired) await put("gear", { ...existing, retired: false });
      return refresh();
    }
    form.upc = code;
    adding = true;
    openId = null;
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
        busy = `Found it${p.brand ? `: ${p.brand}` : ""}. Check the details, then tap Save.`;
      } else {
        busy = `${displayCode(code)} isn't in Open Beauty Facts yet. Type the name.`;
      }
    } catch {
      busy = "Couldn't reach the product database (offline?). Type the name.";
    }
    redraw();
  }

  const status = busy ? h("div.banner", { role: "status" }, h("span.grow", busy),
    h("button.ghost", { "aria-label": "Dismiss", onclick: () => { busy = ""; redraw(); } }, "✕")) : null;
  const catSelect = (value, onchange) => {
    const sel = h("select.ios-input.ios-select", { "aria-label": "Category", onchange: (e) => onchange(e.target.value) },
      GEAR_CATEGORIES.map((c) => h("option", { value: c.id }, `${c.emoji} ${c.label}`)));
    sel.value = value;
    return sel;
  };

  // ---- Inventory numbers (the list and the detail page both use these) ----
  const active = gear.filter((g) => !g.retired);
  const retired = gear.filter((g) => g.retired);
  // Run-out forecast from how long past purchases lasted (needs 2+ purchases).
  const runOut = (g) => runOutDate(g, spend.perGear[g.id]?.lasts);
  const soon = addDays(state.today, 10);
  // ✕ on the To buy list snoozes the forecast until the next purchase moves it.
  const runningOut = (g) => { const d = runOut(g); return !!d && d <= soon && !(g.snoozeTill && d <= g.snoozeTill); };
  const low = active.filter((g) => (g.low && !(g.stock > 0)) || (!(g.stock > 0) && runningOut(g)));

  if (adding) return root.append(...addPage().filter(Boolean));
  const current = openId && gear.find((g) => g.id === openId);
  if (current) return root.append(...detailPage(current).flat().filter(Boolean));
  openId = null;
  root.append(...listPage().flat().filter(Boolean));

  // ================= New gear =================
  function addPage() {
    const field = (key, attrs) => h("input.ios-input", { ...attrs, value: form[key],
      oninput: (e) => {
        form[key] = e.target.value;
        if (busy === "Type a name first." && key === "name") { busy = ""; root.querySelector(".banner")?.remove(); }
      },
      onkeydown: (e) => { if (e.key === "Enter") { e.target.blur(); add(); } } });
    const saveBtn = h("button.nav-save", { onclick: () => add() }, "Save");
    const names = new Set(gear.map((g) => g.name.toLowerCase()));
    const suggestions = GEAR_SUGGESTIONS.filter(([n]) => !names.has(n.toLowerCase()));
    return [
      h("div.nav-bar",
        h("button.ghost", { onclick: () => { resetForm(); closeAll(); } }, "Cancel"),
        h("b", "New gear"),
        saveBtn),
      status,
      section(null, [
        h("label.ios-row", h("span.ios-label", "Name"),
          field("name", { type: "text", placeholder: "Head & Shoulders", "aria-label": "Gear name", enterkeyhint: "done", autocapitalize: "words" })),
        h("label.ios-row", h("span.ios-label", "Category"), catSelect(form.category, (v) => { form.category = v; })),
        h("label.ios-row", h("span.ios-label", "Brand"),
          field("brand", { type: "text", placeholder: "Optional", "aria-label": "Brand", enterkeyhint: "done" })),
        h("label.ios-row", h("span.ios-label", "Price"),
          field("price", { type: "text", inputmode: "decimal", placeholder: "Optional", "aria-label": "Price paid", enterkeyhint: "done" })),
      ], form.upc ? `UPC ${displayCode(form.upc)}${form.size ? ` · ${form.size}` : ""}` : "A price starts its cost-per-use tracking. You can add it later."),
      h("button.wide-btn", { onclick: () => add() }, "Save gear"),
      section(null, [iosRow({ icon: ["📷", "#5856d6"], label: "Scan a barcode instead", onclick: scan })]),
      suggestions.length ? section("Quick add", [h("div.ios-text", h("div.chips", suggestions.map(([n, c]) =>
        h("button.chip", { onclick: () => add(n, c) }, `${cat(c).emoji} ${n}`))))], "Tap one to add it with no price.") : null,
    ];
  }

  // ================= One item =================
  function detailPage(g) {
    const uses = gearUse[g.id] || 0;
    const sp = spend.perGear[g.id] || { total: 0, count: 0 };
    const ri = replaceInfo(g, state.today);
    const life = gearLife(g, days, state.today);
    const skin = skinWhileUsing(g.id, days, skinChecks);
    const overall = skinChecks.length ? skinChecks.reduce((s, c) => s + c.rating, 0) / skinChecks.length : null;

    // Used it up: remember the date, so "how long it lasted" ends here.
    const finish = async () => {
      const finished = [...(g.finished || []), todayKey()];
      busy = g.stock > 0 ? "Opened a spare." : `${g.name} is used up. It's on your To buy list.`;
      if (g.stock > 0) await save({ ...g, stock: g.stock - 1, low: false, finished });
      else await save({ ...g, retired: true, low: false, finished });
    };

    // Log a purchase
    let restock = null;
    if (restockFor === g.id) {
      const priceIn = h("input.ios-input", { type: "text", inputmode: "decimal", placeholder: "$0.00", "aria-label": "Price paid" });
      const dateIn = h("input.ios-input.ios-time", { type: "date", value: state.today, "aria-label": "Date bought", max: state.today });
      let spare = !g.retired;
      const savePurchase = async () => {
        const price = priceValue(priceIn.value);
        if (price === null) return priceIn.focus();
        restockFor = null; busy = "Purchase saved.";
        const purchases = [...(g.purchases || []), { date: dateIn.value || state.today, price }];
        // Bought one to replace a used-up item: it's back in use. Otherwise it's a spare (or just a price log).
        if (g.retired) await save({ ...g, purchases, retired: false, low: false });
        else await save({ ...g, purchases, stock: (g.stock || 0) + (spare ? 1 : 0), low: spare ? false : g.low });
      };
      restock = section("Log a purchase", [
        h("label.ios-row", h("span.ios-label", "Price"), priceIn),
        h("label.ios-row", h("span.ios-label", "Date"), dateIn),
        g.retired ? null : iosRow({ label: "Put it on the shelf as a spare", right: toggle(spare, (v) => { spare = v; }, "Spare") }),
        iosRow({ label: "Save purchase", action: true, onclick: savePurchase }),
        iosRow({ label: "Cancel", action: true, dim: true, onclick: () => { restockFor = null; redraw(); } }),
      ]);
    }

    const lifeBlock = life.bottles.length ? section("How long it lasts", [
      h("div.ios-text", h("div.life-kpis",
        h("div", h("b", life.avgDays ? `${life.avgDays} d` : "—"), h("span", "one lasts")),
        h("div", h("b", life.avgUses ?? (life.totalUses || "—")), h("span", life.avgUses ? "uses each" : "uses so far")),
        h("div", h("b", life.perUse ? fmtMoney(life.perUse) : "—"), h("span", "per use")))),
      [...life.bottles].reverse().map((b) => iosRow({
        label: `${md(b.start)} → ${b.open ? "now" : md(b.end)}`,
        sub: `${plural(b.days, "day")} · ${plural(b.uses, "use")}${b.open ? " so far" : ""}`,
        value: b.perUse ? `${fmtMoney(b.perUse)}/use` : b.price ? fmtMoney(b.price) : "—" })),
    ], "Each purchase starts a new one. It ends at the next purchase, or when you tap Used it up.")
      : section("How long it lasts", [h("div.ios-text.muted", "Log a purchase with ＋ Bought to see how long each one lasts and what it costs per use.")]);

    const every = g.replaceEvery ?? REPLACE_DEFAULTS[g.category] ?? 0;
    const everyIn = h("input.ios-input.ios-num", { type: "number", inputmode: "numeric", min: "0", max: "365", value: String(every || ""), placeholder: "Off",
      "aria-label": "Replace every how many days", onchange: (e) => save({ ...g, replaceEvery: Math.max(0, parseInt(e.target.value, 10) || 0) }) });

    const textRow = (label, key, attrs = {}) => h("label.ios-row", h("span.ios-label", label),
      h("input.ios-input", { type: "text", value: g[key] || "", "aria-label": label, placeholder: "None", ...attrs,
        onchange: (e) => { const v = e.target.value.trim(); if (key === "name" && !v) return; save({ ...g, [key]: v }); } }));

    const meta = [cat(g.category).emoji + " " + cat(g.category).label, g.brand, g.size].filter(Boolean).join(" · ");
    const pill = g.retired ? h("span.pill.out", "Used up")
      : ri?.overdue ? h("span.pill.low", "Time to change it")
      : low.includes(g) ? h("span.pill.low", g.low ? "Running low" : `Runs out ~${md(runOut(g))}`) : null;

    return [
      h("button.ghost.back", { onclick: closeAll }, "‹ Gear"),
      h("h1.ios-title.gear-title", g.name, g.usual && !g.retired ? h("span.usual", " ★") : null),
      h("p.gear-meta", meta, pill ? " " : null, pill),
      status,
      h("div.gear-stats",
        h("div", h("b", uses), h("span", uses === 1 ? "use" : "uses")),
        h("div", h("b", sp.count ? fmtMoney(sp.total) : "—"), h("span", "spent")),
        h("div", h("b", sp.perUse ? fmtMoney(sp.perUse) : "—"), h("span", "per use")),
        h("div", h("b", gearLast[g.id] ? md(gearLast[g.id]) : "—"), h("span", "last used"))),
      restockFor === g.id ? restock : h("div.gear-actions",
        h("button", { onclick: () => { restockFor = g.id; redraw(); } }, g.retired ? "＋ Bought another" : "＋ Bought"),
        g.retired ? h("button.secondary", { onclick: () => { busy = ""; save({ ...g, retired: false }); } }, "Back in use")
          : h("button.secondary", { onclick: finish }, g.stock > 0 ? "Open a spare" : "Used it up")),
      g.retired ? null : section("Stock", [
        iosRow({ label: "Spares on the shelf", right: h("div.stepper",
          h("button", { "aria-label": "One less spare", onclick: () => save({ ...g, stock: Math.max(0, (g.stock || 0) - 1) }) }, "−"),
          h("b", String(g.stock || 0)),
          h("button", { "aria-label": "One more spare", onclick: () => save({ ...g, stock: (g.stock || 0) + 1, low: false }) }, "+")) }),
        iosRow({ label: "Running low", sub: "Puts it on the To buy list", right: toggle(!!g.low, (v) => save({ ...g, low: v }), "Running low") }),
        iosRow({ label: "Usual", sub: "Picked by default when you log", right: toggle(!!g.usual, (v) => save({ ...g, usual: v }), "Usual") }),
      ], runOut(g) ? `At your pace it runs out around ${md(runOut(g))}.` : null),
      lifeBlock,
      g.retired ? null : section("Replace reminder", [
        h("label.ios-row", h("span.ios-label", "Replace every", h("span.ios-sub",
          ri ? (ri.overdue ? `${ri.age} days old, time for a new one` : `Next one ${md(ri.due)}`) : "Off")), everyIn, h("span.ios-value", "days")),
        ri ? iosRow({ label: "Changed it today", action: true, onclick: () => { busy = "Reminder reset."; save({ ...g, replacedAt: todayKey(), ...(g.stock > 0 ? { stock: g.stock - 1 } : {}) }); } }) : null,
      ], "For things you swap out on a schedule, like a loofah. Shows on Home when it's due."),
      section("Used for", [h("div.ios-text", h("div.chips", items.filter((i) => i.active).map((i) => {
        const on = gearItems(g, items).includes(i.id);
        return h("button.chip", { "aria-pressed": String(on),
          onclick: () => save({ ...g, items: on ? gearItems(g, items).filter((x) => x !== i.id) : [...gearItems(g, items), i.id] }) }, i.name);
      })))], skin ? `💆 Skin ${skin.avg.toFixed(1)}/5 while using it${overall ? ` (overall ${overall.toFixed(1)})` : ""}.` : null),
      sp.count ? section(`Purchases (${sp.count})`, [...g.purchases].sort((a, b) => (a.date < b.date ? 1 : -1)).map((p) =>
        iosRow({ label: fmtDate(p.date, { month: "short", day: "numeric", year: "numeric" }), value: fmtMoney(p.price),
          right: h("button.ghost.x-btn", { "aria-label": "Delete purchase", onclick: () => save({ ...g, purchases: g.purchases.filter((x) => x !== p) }) }, "✕") })),
        sp.lasts ? `One usually lasts about ${sp.lasts} days.` : null) : null,
      section("Details", [
        textRow("Name", "name"),
        h("label.ios-row", h("span.ios-label", "Category"), catSelect(g.category, (v) => save({ ...g, category: v }))),
        textRow("Brand", "brand"),
        textRow("Size", "size"),
        g.upc ? iosRow({ label: "Barcode", value: displayCode(g.upc) }) : null,
      ]),
      section(null, [
        g.retired ? null : iosRow({ label: "Retire without using it up", action: true, onclick: () => { busy = ""; save({ ...g, retired: true, usual: false, low: false }); } }),
        iosRow({ label: "Delete", action: true, danger: true, onclick: async () => {
          if (!confirm(`Delete ${g.name}? Its use and purchase history goes with it.`)) return;
          openId = null; busy = `Deleted ${g.name}.`; toTop(); await del("gear", g.id); refresh();
        } }),
      ]),
    ];
  }

  // ================= The list =================
  function listPage() {
    const spares = active.reduce((a, g) => a + (g.stock || 0), 0);
    const header = h("div.gear-head",
      h("h1.grow", "Gear"),
      h("button.icon-btn.round", { "aria-label": "Scan a barcode", onclick: scan }, "📷"),
      h("button.icon-btn.round.add-btn", { "aria-label": "Add gear", onclick: openAdd }, "＋"));

    if (!gear.length) {
      return [
        back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
        header,
        status,
        h("div.card.stack.gear-empty",
          h("div.big-emoji", "🧴"),
          h("b", "Track what's on your shelf"),
          h("p.small.muted", "See how long each bottle lasts, what it costs per use, and what to buy next."),
          h("button", { onclick: openAdd }, "＋ Add your first item"),
          h("button.secondary", { onclick: scan }, "📷 Scan a barcode")),
      ];
    }

    const summary = h("div.inv-kpis",
      h("button.kpi", { "aria-pressed": String(filter === "all"), onclick: () => { filter = "all"; redraw(); } }, h("b", active.length), h("span", "In use")),
      h("div.kpi", h("b", spares), h("span", "Spares")),
      h("button.kpi" + (low.length ? ".warn" : ""), { "aria-pressed": String(filter === "low"), onclick: () => { filter = filter === "low" ? "all" : "low"; redraw(); } }, h("b", low.length), h("span", "Running low")),
      h("div.kpi", h("b", fmtMoney(spend.thisYear, true)), h("span", "This year")));

    // Shopping list: low with no spare, or used up and still usual.
    const toBuy = [...low, ...retired.filter((g) => g.usual)];
    const shopping = toBuy.length ? h("div.card.shop",
      h("b", `🛒 To buy (${toBuy.length})`),
      h("ul.shop-list", toBuy.map((g) => h("li.row",
        h("span.grow", `${cat(g.category).emoji} ${g.name}`, h("span.small.muted", g.retired ? " · used up"
          : !g.low && runOut(g) ? ` · runs out ~${md(runOut(g))}` : " · low")),
        h("button.secondary", { onclick: () => { openId = g.id; restockFor = g.id; busy = ""; toTop(); redraw(); } }, "＋ Bought"),
        h("button.ghost", { "aria-label": `Not buying ${g.name} again`, onclick: () => save(g.retired ? { ...g, usual: false } : { ...g, low: false, snoozeTill: runOut(g) }) }, "✕"))))) : null;

    const searchIn = h("input.gear-search", { type: "search", placeholder: "🔍 Search", "aria-label": "Search gear", value: query,
      oninput: (e) => { query = e.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => { redraw(); const el = root.querySelector("input[type=search]"); el && (el.focus(), el.setSelectionRange(query.length, query.length)); }, 250); } });

    // One row per item; tap to open its page.
    const stockPill = (g) => g.retired ? h("span.pill.out", "Used up")
      : replaceInfo(g, state.today)?.overdue ? h("span.pill.low", "Change it")
      : g.low && !(g.stock > 0) ? h("span.pill.low", "Low")
      : runningOut(g) && !(g.stock > 0) ? h("span.pill.low", `~${md(runOut(g))}`)
      : g.stock > 0 ? h("span.pill", `+${g.stock} spare`)
      : null;
    const gearRow = (g) => {
      const uses = gearUse[g.id] || 0;
      const sp = spend.perGear[g.id] || {};
      return h("li", h("button.inv-row", { onclick: () => openGear(g.id) },
        h("span.grow",
          h("b", g.name, g.usual && !g.retired ? h("span.usual", " ★") : null),
          h("span.small.muted.block", [g.brand, plural(uses, "use"), sp.perUse ? `${fmtMoney(sp.perUse)}/use` : null].filter(Boolean).join(" · "))),
        stockPill(g),
        h("span.chev", { "aria-hidden": "true" }, "›")));
    };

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
        h("ul.inv-list.card", list.map(gearRow)));
    });
    const usedUp = retired.filter(match);

    // Spending (folded)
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

    return [
      back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
      header,
      status,
      summary,
      searchIn,
      shopping,
      filter === "low" ? h("p.small.muted", "Showing items running low. ", h("button.ghost", { onclick: () => { filter = "all"; redraw(); } }, "Show all")) : null,
      groupEls.length ? groupEls : h("p.muted", q ? "Nothing matches." : filter === "low" ? "Nothing is running low." : "Everything is used up."),
      usedUp.length ? h("details.inv-group.used-up", h("summary", h("b", `Used up & retired (${usedUp.length})`)), h("ul.inv-list.card", usedUp.map(gearRow))) : null,
      spendCard,
    ];
  }
}
