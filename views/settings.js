// views/settings.js — iPhone-style settings: a main list with pages for the
// checklist (and each item), appearance, rules, reminder, backup and about.

import { APP_NAME, POINTS, SHOWER_ID, SHOP } from "../config.js";
import { put, setSetting, resetAll } from "../db.js";
import { exportBackup, validateBackup, importBackup } from "../backup.js";
import { h, fmtDate } from "../ui.js";
import { itemSlot, itemEvery, everyLabel, itemStreak } from "../scoring.js";

let page = "main";        // main | checklist | item | look | rules | reminder | backup | about
let itemId = null;        // the item open on the item page
let pendingImport = null; // { obj, summary } after a file is picked
let message = "";         // one-line status after export, import or reset
let updateMsg = "";       // result of "Check for updates"
let customOpen = false;   // the custom frequency field is showing

// Opening Settings from elsewhere starts on the main list.
export function onEnter() { page = "main"; itemId = null; customOpen = false; }

const fmt12 = (hhmm) => {
  const [hh, mm] = hhmm.split(":").map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};
const SLOT_LABEL = { am: "Morning", pm: "Night", any: "Anytime" };
const FREQS = [1, 2, 3, 4, 7, 14, 30];
const freqName = (n) => (n === 30 ? "Monthly" : everyLabel(n));

// ---------- Building blocks ----------
// A grouped section: optional header above, rounded group, optional footer below.
const section = (header, rows, footer) => h("section.ios-sec",
  header ? h("h3.ios-head", header) : null,
  h("div.ios-group", rows.flat().filter(Boolean)),
  footer ? h("p.ios-foot", footer) : null);

// One row. icon: [emoji, color]. A row with onclick is a button with a chevron,
// unless it's a choice (check) or an action. right: a switch or an input.
function row({ icon, label, sub, value, onclick, right, check, action, danger, dim }) {
  const kids = [
    icon ? h("span.ios-icon", { style: `background:${icon[1]}`, "aria-hidden": "true" }, icon[0]) : null,
    h("span.ios-label", label, sub ? h("span.ios-sub", sub) : null),
    value != null ? h("span.ios-value", value) : null,
    right || null,
    check ? h("span.ios-check", { "aria-hidden": "true" }, "✓") : null,
    onclick && !action && check === undefined ? h("span.ios-chev", { "aria-hidden": "true" }, "›") : null,
  ];
  const cls = (onclick ? "button" : "div") + ".ios-row" + (action ? ".ios-action" : "") + (danger ? ".ios-danger" : "") + (dim ? ".ios-dim" : "");
  return h(cls, onclick ? { onclick, ...(check !== undefined ? { "aria-pressed": String(!!check) } : {}) } : {}, kids);
}
const toggle = (checked, onchange, label) =>
  h("input.switch", { type: "checkbox", role: "switch", checked, "aria-label": label, onchange: (e) => onchange(e.target.checked) });

export function render(root, ctx) {
  const { state, refresh } = ctx;
  const { items, settings } = state.data;
  const saveSetting = async (key, value) => { await setSetting(key, value); await refresh(); };
  const saveItem = async (item) => { await put("items", item); await refresh(); };
  const open = (p, id = null) => { page = p; itemId = id; customOpen = false; window.scrollTo(0, 0); refresh(); };

  const nav = (label, to) => h("button.ghost.back", { onclick: to }, "‹ " + label);
  const banner = message ? h("div.banner", h("span.grow", message),
    h("button.ghost", { "aria-label": "Dismiss", onclick: () => { message = ""; refresh(); } }, "✕")) : null;

  const ordered = [...items].sort((a, b) => a.order - b.order);
  const item = page === "item" ? items.find((i) => i.id === itemId) : null;
  if (page === "item" && !item) page = "checklist";

  // ---------- Main list ----------
  function main() {
    const active = items.filter((i) => i.active).length;
    const backupOld = !settings.lastExportAt || (Date.now() - new Date(settings.lastExportAt)) / 864e5 > 30;
    return [
      ctx.back ? nav("Back", ctx.back) : null,
      h("h1.ios-title", "Settings"),
      banner,
      section(null, [
        row({ icon: ["✅", "#34c759"], label: "Checklist", value: `${active} items`, onclick: () => open("checklist") }),
        row({ icon: ["📜", "#ff9500"], label: "Log", onclick: () => ctx.go("log") }),
      ]),
      section("Display", [
        row({ icon: ["🎨", "#5856d6"], label: "Appearance", value: { auto: "Auto", light: "Light", dark: "Dark" }[settings.theme || "auto"] || SHOP.find((i) => i.id === "theme_" + settings.theme)?.name.replace(" theme", ""), onclick: () => open("look") }),
        row({ icon: ["🎁", "#ff2d55"], label: "Show upcoming rewards", right: toggle(!!settings.showUpcoming, (v) => saveSetting("showUpcoming", v), "Show upcoming rewards") }),
      ], "Off keeps future calendar rewards a surprise."),
      section("Routine", [
        row({ icon: ["⏱️", "#007aff"], label: "Rules", onclick: () => open("rules") }),
        row({ icon: ["⏰", "#ff3b30"], label: "Daily reminder", value: fmt12(settings.reminderTime), onclick: () => open("reminder") }),
      ]),
      section("Data", [
        row({ icon: ["☁️", backupOld ? "#ff9500" : "#30b0c7"], label: "Backup", sub: backupOld ? "Over 30 days old. Export a fresh one." : null,
          value: settings.lastExportAt ? fmtDate(settings.lastExportAt.slice(0, 10)) : "Never", onclick: () => open("backup") }),
        row({ icon: ["🔍", "#8e8e93"], label: "Product lookup", right: toggle(!!settings.productLookup, (v) => saveSetting("productLookup", v), "Product lookup for scanned barcodes") }),
      ], "Product lookup sends only a scanned barcode number to Open Beauty Facts to fill in the name and brand. Nothing else leaves this phone."),
      section(null, [row({ icon: ["ℹ️", "#8e8e93"], label: "About", onclick: () => open("about") })]),
      section(null, [row({ label: "Reset all data", action: true, danger: true, onclick: doReset })]),
    ];
  }

  // ---------- Checklist ----------
  function checklist() {
    const shower = ordered.find((i) => i.id === SHOWER_ID);
    const rest = ordered.filter((i) => i.id !== SHOWER_ID);
    const meta = (i) => {
      if (!i.active) return "Hidden";
      const n = itemEvery(i);
      return n === 1 ? `Daily · ${SLOT_LABEL[itemSlot(i)]}` : freqName(n);
    };
    const newName = h("input.ios-input", { type: "text", placeholder: "New item, e.g. Floss", "aria-label": "New item name",
      onkeydown: (e) => { if (e.key === "Enter") addItem(); } });
    async function addItem() {
      const name = newName.value.trim();
      if (!name) return;
      const order = Math.max(...items.map((i) => i.order)) + 1;
      await saveItem({ id: `custom_${Date.now()}`, name, points: POINTS.newItem, every: 1,
        countsForFullRoutine: true, order, active: true, builtIn: false });
    }
    return [
      nav("Settings", () => open("main")),
      h("h1.ios-title", "Checklist"),
      banner,
      shower ? section(null, [row({ icon: ["🚿", "#007aff"], label: shower.name, sub: "Daily · keeps the streak", value: `+${shower.points}`, onclick: () => open("item", shower.id) })]) : null,
      section("Items", rest.map((i) => row({ label: i.name, sub: meta(i), value: `+${i.points}`, dim: !i.active, onclick: () => open("item", i.id) }))),
      section("Add an item", [h("div.ios-row", newName, h("button.ios-btn", { onclick: addItem }, "Add"))],
        "Daily items count toward the full routine bonus. Items due every few days add their points when you do them."),
    ];
  }

  // ---------- One item ----------
  function itemPage() {
    const isShower = item.id === SHOWER_ID;
    const n = itemEvery(item);
    const movable = ordered.filter((i) => i.id !== SHOWER_ID);
    const idx = movable.indexOf(item);
    async function move(dir) {
      const other = movable[idx + dir];
      if (!other) return;
      await put("items", { ...item, order: other.order });
      await put("items", { ...other, order: item.order });
      await refresh();
    }
    const setEvery = (v) => { const { cadence, ...rest } = item; customOpen = false; saveItem({ ...rest, every: v }); };
    const custom = !FREQS.includes(n);
    const customInput = h("input.ios-input.ios-num", { type: "number", inputmode: "numeric", min: "1", max: "365",
      value: String(n), "aria-label": "Every how many days",
      onchange: (e) => setEvery(Math.min(365, Math.max(1, parseInt(e.target.value, 10) || 1))) });

    return [
      nav("Checklist", () => open("checklist")),
      h("h1.ios-title", item.name),
      banner,
      section(null, [
        h("label.ios-row", h("span.ios-label", "Name"),
          h("input.ios-input.ios-right", { type: "text", value: item.name, "aria-label": "Item name",
            // Keep the slot: it's guessed from the name until it's set.
            onchange: (e) => e.target.value.trim() && saveItem({ ...item, slot: itemSlot(item), name: e.target.value.trim() }) })),
        h("label.ios-row", h("span.ios-label", "Points"),
          h("input.ios-input.ios-num", { type: "number", inputmode: "numeric", min: "0", value: String(item.points), "aria-label": "Points",
            onchange: (e) => saveItem({ ...item, points: Math.max(0, parseInt(e.target.value, 10) || 0) }) })),
      ], isShower ? "Built in. The shower keeps your streak, so it's daily and can't be hidden." : null),
      (() => {
        const st = itemStreak(state.data.days, item, state.today);
        return section("Streak", [
          row({ label: "Current", value: `${st.current} ${st.unit === "days" ? "days" : "on time in a row"}` }),
          row({ label: "Best", value: `${st.best} ${st.unit === "days" ? "days" : "on time in a row"}` }),
        ], n === 1 ? null : `On time means no more than ${n} days apart.`);
      })(),
      isShower ? null : [
        section("How often", [
          FREQS.map((f) => row({ label: freqName(f), check: n === f && !customOpen, onclick: () => setEvery(f) })),
          row({ label: "Custom", value: custom ? `Every ${n} days` : null, check: custom || customOpen,
            onclick: () => { customOpen = true; refresh(); } }),
          custom || customOpen ? h("label.ios-row", h("span.ios-label", "Every"), customInput, h("span.ios-value", "days")) : null,
        ], n === 1 ? "Daily items can count toward the full routine." : `Due again ${n} days after you last did it.`),
        n === 1 ? section("When", [
          ...[["am", "🌅 Morning"], ["pm", "🌙 Night"], ["any", "Anytime"]].map(([v, label]) =>
            row({ label, check: itemSlot(item) === v, onclick: () => saveItem({ ...item, slot: v }) })),
          row({ label: "Counts toward full routine", right: toggle(!!item.countsForFullRoutine, (v) => saveItem({ ...item, countsForFullRoutine: v }), "Counts toward full routine") }),
        ]) : null,
        section("Order", [
          row({ label: "Move up", action: true, onclick: idx > 0 ? () => move(-1) : null, dim: idx <= 0 }),
          row({ label: "Move down", action: true, onclick: idx < movable.length - 1 ? () => move(1) : null, dim: idx >= movable.length - 1 }),
        ]),
        section(null, [row({ label: item.active ? "Hide item" : "Show item", action: true, danger: item.active,
          onclick: () => saveItem({ ...item, active: !item.active }) })],
          item.active ? "Hidden items leave the checklist. Their history stays." : null),
      ],
    ];
  }

  // ---------- Appearance ----------
  function look() {
    const t = settings.theme || "auto";
    return [
      nav("Settings", () => open("main")),
      h("h1.ios-title", "Appearance"),
      section(null, [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([v, label]) =>
        row({ label, check: t === v, onclick: () => saveSetting("theme", v) })),
        "Light is bright blue, Dark is deep blue. Auto follows your phone."),
      section("From the shop", [
        ...SHOP.filter((i) => i.kind === "theme" && (settings.shopBought || []).includes(i.id)).map((i) =>
          row({ label: `${i.emoji} ${i.name.replace(" theme", "")}`, check: t === i.id.replace("theme_", ""), onclick: () => saveSetting("theme", i.id.replace("theme_", "")) })),
        row({ label: "🛍️ Points shop", onclick: () => ctx.go("shop") }),
      ], "Unlock more themes with points. Spending never lowers your level."),
    ];
  }

  // ---------- Rules ----------
  const timeRow = (label, key) => h("label.ios-row", h("span.ios-label", label),
    h("input.ios-input.ios-time", { type: "time", value: settings[key], onchange: (e) => e.target.value && saveSetting(key, e.target.value) }));
  const numRow = (label, key, min, max) => h("label.ios-row", h("span.ios-label", label),
    h("input.ios-input.ios-num", { type: "number", inputmode: "numeric", min: String(min), max: String(max), value: String(settings[key]),
      onchange: (e) => saveSetting(key, Math.min(max, Math.max(min, parseInt(e.target.value, 10) || min))) }));
  function rules() {
    return [
      nav("Settings", () => open("main")),
      h("h1.ios-title", "Rules"),
      section("Morning bonus", [timeRow("Starts", "morningStart"), timeRow("Ends", "morningEnd")]),
      section("Streak", [timeRow("At-risk alert from", "riskTime"), numRow("Max shields", "maxShields", 1, 10)]),
      section("Editing", [numRow("Editable past days", "editWindowDays", 0, 7)],
        "Every change recomputes all points, streaks, shields and badges from your log."),
    ];
  }

  // ---------- Reminder ----------
  function reminder() {
    return [
      nav("Settings", () => open("main")),
      h("h1.ios-title", "Daily reminder"),
      section(null, [timeRow("Reminder", "reminderTime"), timeRow("Last call", "lastCallTime")]),
      section("Set it up once in Shortcuts", [h("div.ios-row.ios-text",
        h("ol.steps",
          h("li", "Open Shortcuts, go to Automation, tap New Automation."),
          h("li", `Choose Time of Day, set ${fmt12(settings.reminderTime)}, repeat Daily, choose Run Immediately.`),
          h("li", "Add the action Show Notification with text like “Routine time. Keep the streak alive.”"),
          h("li", `Optional: a second automation at ${fmt12(settings.lastCallTime)}: “Last call. Your day ends at midnight.”`)))],
        "Shortcuts can't see this app's data, so the reminder fires every day, done or not. Don't add an Open URL step: links open in Safari, which has separate storage from the home screen app."),
    ];
  }

  // ---------- Backup ----------
  function backup() {
    const fileInput = h("input", {
      type: "file", accept: "application/json,.json", hidden: true,
      onchange: async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        let obj;
        try { obj = JSON.parse(await file.text()); } catch { obj = null; }
        const check = validateBackup(obj);
        if (!check.ok) { message = check.error; pendingImport = null; }
        else { pendingImport = { obj, summary: check.summary }; message = ""; }
        refresh();
      },
    });
    async function doExport() {
      try {
        const ok = await exportBackup(settings.includePhotosInBackup);
        message = ok ? "Backup exported." : "";
      } catch (err) { message = "Export failed: " + err.message; }
      refresh();
    }
    async function doImport(mode) {
      if (mode === "replace" && !confirm("Replace all data on this phone with the backup?")) return;
      try {
        await importBackup(pendingImport.obj, mode);
        message = mode === "replace" ? "Backup restored." : "Backup merged.";
      } catch (err) { message = "Import failed: " + err.message; }
      pendingImport = null;
      refresh();
    }
    const s = pendingImport?.summary;
    return [
      nav("Settings", () => open("main")),
      h("h1.ios-title", "Backup"),
      banner,
      section(null, [
        row({ label: "Last export", value: settings.lastExportAt ? new Date(settings.lastExportAt).toLocaleDateString() : "Never" }),
        row({ label: "Include skin photos", right: toggle(!!settings.includePhotosInBackup, (v) => saveSetting("includePhotosInBackup", v), "Include skin photos") }),
      ], "iOS can clear website data, so export now and then and keep the file in Files or iCloud."),
      section(null, [
        row({ label: "Export backup", action: true, onclick: doExport }),
        row({ label: "Import backup", action: true, onclick: () => fileInput.click() }),
      ]),
      fileInput,
      s ? section("Backup found", [
        h("div.ios-row.ios-text", h("span.ios-label",
          `Exported ${s.exportedAt ? new Date(s.exportedAt).toLocaleString() : "at an unknown time"}`,
          h("span.ios-sub", `${s.days} days (${s.firstDay ? fmtDate(s.firstDay) + " – " + fmtDate(s.lastDay) : "none"}), ${s.showers} showers, ${s.items} checklist items, ${s.skinChecks} skin check-ins (${s.photos} photos), ${s.gear} gear, ${s.badges} badges.`))),
        row({ label: "Replace all", action: true, danger: true, onclick: () => doImport("replace") }),
        row({ label: "Merge", action: true, onclick: () => doImport("merge") }),
        row({ label: "Cancel", action: true, onclick: () => { pendingImport = null; refresh(); } }),
      ], "Merge keeps the newer entry for each day.") : null,
    ];
  }

  // ---------- About ----------
  async function checkUpdate() {
    const reg = state.swReg || (await navigator.serviceWorker?.getRegistration());
    if (!reg) { updateMsg = "Updates need the installed app (HTTPS)."; return refresh(); }
    updateMsg = "Checking…"; refresh();
    try { await reg.update(); } catch { updateMsg = "Couldn't reach the server. Try again online."; return refresh(); }
    const waiting = reg.waiting || (await new Promise((res) => {
      const w = reg.installing;
      if (!w) return res(null);
      w.addEventListener("statechange", () => { if (w.state === "installed") res(w); else if (w.state === "redundant") res(null); });
    }));
    if (waiting) { updateMsg = "Update found. Reloading…"; refresh(); waiting.postMessage("SKIP_WAITING"); }
    else { updateMsg = "You're on the latest version."; refresh(); }
  }
  function about() {
    return [
      nav("Settings", () => open("main")),
      h("h1.ios-title", "About"),
      section(null, [
        row({ label: "Name", value: APP_NAME }),
        h("div.ios-row", h("span.ios-label", "Version"), h("span.ios-value", { id: "app-version" }, "…")),
        row({ label: "Check for updates", action: true, onclick: checkUpdate }),
      ], updateMsg || null),
      section(null, [h("a.ios-row", { href: "tests.html" }, h("span.ios-label", "Scoring tests"), h("span.ios-chev", "›"))],
        "Your data stays on this phone, in the app's own storage."),
    ];
  }

  async function doReset() {
    if (!confirm("Delete every routine, check-in, photo and badge on this phone?")) return;
    if (!confirm("Really reset? This can't be undone without a backup.")) return;
    await resetAll();
    await setSetting("installSeen", true);
    await setSetting("firstRunAt", new Date().toISOString());
    message = "All data reset.";
    state.selectedDate = state.today;
    page = "main";
    refresh();
  }

  const pages = { main, checklist, item: itemPage, look, rules, reminder, backup, about };
  root.append(...pages[page]().flat().filter(Boolean));

  // The active version, from the offline cache name, e.g. "1.8.0".
  if (page === "about" && window.caches) caches.keys().then((keys) => {
    const v = keys.filter((k) => k.startsWith("shower-tracker-")).sort().pop();
    const el = document.getElementById("app-version");
    if (el) el.textContent = v ? v.replace("shower-tracker-", "") : "not installed";
  });
}
