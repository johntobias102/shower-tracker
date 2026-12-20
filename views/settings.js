// views/settings.js — checklist editing, windows, reminder guide, backup, reset.

import { APP_NAME, POINTS, SHOWER_ID } from "../config.js";
import { put, setSetting, resetAll } from "../db.js";
import { exportBackup, validateBackup, importBackup } from "../backup.js";
import { h, fmtDate } from "../ui.js";
import { itemSlot } from "../scoring.js";

let pendingImport = null; // { obj, summary } after a file is picked
let message = "";         // one-line status after export or import
let updateMsg = "";       // result of "Check for updates"
let editingItem = null;   // checklist item open for editing

const fmt12 = (hhmm) => {
  const [hh, mm] = hhmm.split(":").map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

export function render(root, ctx) {
  const { state, refresh } = ctx;
  const { items, settings } = state.data;
  const saveSetting = async (key, value) => { await setSetting(key, value); await refresh(); };
  const saveItem = async (item) => { await put("items", item); await refresh(); };

  // ---------- Checklist ----------
  const ordered = [...items].sort((a, b) => a.order - b.order);
  const movable = ordered.filter((i) => i.id !== SHOWER_ID);
  async function move(item, dir) {
    const idx = movable.indexOf(item);
    const other = movable[idx + dir];
    if (!other) return;
    await put("items", { ...item, order: other.order });
    await put("items", { ...other, order: item.order });
    await refresh();
  }
  // One line per item; tap it to edit name, points, cadence, order and visibility.
  const rows = ordered.map((item) => {
    const isShower = item.id === SHOWER_ID;
    const idx = movable.indexOf(item);
    const open = editingItem === item.id;
    const meta = [isShower ? "Drives the streak" : item.cadence === "daily" ? ({ am: "Morning", pm: "Night", any: "Daily" })[itemSlot(item)] : "Weekly",
      !isShower && item.cadence === "daily" && item.countsForFullRoutine ? "full routine" : null,
      `+${item.points}`, item.active ? null : "hidden"].filter(Boolean).join(" · ");
    const head = h("button.item-head", { "aria-expanded": String(open), onclick: () => { editingItem = open ? null : item.id; ctx.refresh(); } },
      h("span.grow", h("span.name-l", item.name), h("span.small.muted.block", meta)), h("span.muted", open ? "▴" : "▾"));
    if (!open) return h("div.item-row" + (item.active ? "" : ".hidden-item"), head);
    const cadence = h("select", {
      "aria-label": "Cadence",
      onchange: (e) => saveItem({ ...item, cadence: e.target.value, countsForFullRoutine: e.target.value === "daily" && item.countsForFullRoutine }),
    }, h("option", { value: "daily" }, "Daily"), h("option", { value: "weekly" }, "Weekly"));
    cadence.value = item.cadence;
    const slot = h("select", { "aria-label": "When", style: "width:auto", onchange: (e) => saveItem({ ...item, slot: e.target.value }) },
      h("option", { value: "am" }, "🌅 Morning"), h("option", { value: "pm" }, "🌙 Night"), h("option", { value: "any" }, "Anytime"));
    slot.value = itemSlot(item);
    return h("div.item-row.editing" + (item.active ? "" : ".hidden-item"),
      head,
      h("div.row",
        h("input.grow.name", { type: "text", value: item.name, "aria-label": "Item name",
          onchange: (e) => e.target.value.trim() && saveItem({ ...item, name: e.target.value.trim() }) }),
        h("input.num", { type: "number", inputmode: "numeric", min: "0", value: String(item.points), "aria-label": "Points",
          onchange: (e) => saveItem({ ...item, points: Math.max(0, parseInt(e.target.value, 10) || 0) }) })),
      isShower
        ? h("div.small.muted", { style: "margin-top:6px" }, "Built in. Drives the streak. Can't be hidden.")
        : [h("div.row",
            cadence,
            item.cadence === "daily" ? slot : null,
            item.cadence === "daily"
              ? h("label.row.small", h("input", { type: "checkbox", checked: item.countsForFullRoutine,
                  onchange: (e) => saveItem({ ...item, countsForFullRoutine: e.target.checked }) }), "Full routine")
              : h("span.small.muted", "Once in 7 days")),
          h("div.row",
            h("button.icon-btn", { "aria-label": "Move up", disabled: idx <= 0, onclick: () => move(item, -1) }, "↑"),
            h("button.icon-btn", { "aria-label": "Move down", disabled: idx >= movable.length - 1, onclick: () => move(item, 1) }, "↓"),
            h("span.grow"),
            h("button.secondary", { onclick: () => saveItem({ ...item, active: !item.active }) }, item.active ? "Hide" : "Show"))]);
  });
  const newName = h("input.grow", { type: "text", placeholder: "New item, e.g. Floss", "aria-label": "New item name" });
  async function addItem() {
    const name = newName.value.trim();
    if (!name) return;
    const order = Math.max(...items.map((i) => i.order)) + 1;
    await saveItem({ id: `custom_${Date.now()}`, name, points: POINTS.newItem, cadence: "daily",
      countsForFullRoutine: true, order, active: true, builtIn: false });
  }

  // ---------- Backup ----------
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
  let importCard = null;
  if (pendingImport) {
    const s = pendingImport.summary;
    importCard = h("div.card.stack",
      h("b", "Backup found"),
      h("div.small", `Exported ${s.exportedAt ? new Date(s.exportedAt).toLocaleString() : "unknown"}`),
      h("div.small.muted", `${s.days} days (${s.firstDay ? fmtDate(s.firstDay) + " – " + fmtDate(s.lastDay) : "none"}), ${s.showers} routines, ${s.items} checklist items, ${s.skinChecks} skin check-ins (${s.photos} photos), ${s.gear} gear, ${s.badges} badges.`),
      h("div.row",
        h("button.danger.grow", { onclick: () => doImport("replace") }, "Replace all"),
        h("button.grow", { onclick: () => doImport("merge") }, "Merge")),
      h("div.small.muted", "Merge keeps the newer entry for each day."),
      h("button.ghost", { onclick: () => { pendingImport = null; refresh(); } }, "Cancel"));
  }

  // Ask GitHub Pages for a newer version right now.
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

  async function doReset() {
    if (!confirm("Delete every routine, check-in, photo and badge on this phone?")) return;
    if (!confirm("Really reset? This can't be undone without a backup.")) return;
    await resetAll();
    await setSetting("installSeen", true);
    await setSetting("firstRunAt", new Date().toISOString());
    message = "All data reset.";
    state.selectedDate = state.today;
    refresh();
  }

  const timeField = (label, key) => h("label.toggle", h("span", label),
    h("input", { type: "time", value: settings[key], style: "width:auto", onchange: (e) => e.target.value && saveSetting(key, e.target.value) }));
  const numField = (label, key, min, max) => h("label.toggle", h("span", label),
    h("input", { type: "number", inputmode: "numeric", min: String(min), max: String(max), value: String(settings[key]), style: "width:80px",
      onchange: (e) => saveSetting(key, Math.min(max, Math.max(min, parseInt(e.target.value, 10) || min))) }));

  root.append(...[
    ctx.back ? h("button.ghost.back", { onclick: ctx.back }, "‹ Back") : null,
    h("h1", "Settings"),
    message ? h("div.banner", h("span.grow", message), h("button.ghost", { "aria-label": "Dismiss", onclick: () => { message = ""; refresh(); } }, "✕")) : null,

    h("h2", "Look"),
    h("div.card",
      h("div.seg", { role: "group", "aria-label": "Theme" }, [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([v, label]) =>
        h("button", { "aria-pressed": String((settings.theme || "auto") === v), onclick: () => saveSetting("theme", v) }, label))),
      h("p.small.muted", { style: "margin:6px 0 0" }, "Light is bright blue, Dark is deep blue. Auto follows your phone."),
      h("label.row.small", { style: "margin-top:10px" },
        h("input", { type: "checkbox", checked: !!settings.showUpcoming, onchange: (e) => saveSetting("showUpcoming", e.target.checked) }),
        "Show upcoming rewards on the calendar (off keeps them a surprise)")),

    h("h2", "Checklist"),
    h("div.card", rows, h("div.row", { style: "margin-top:10px" }, newName, h("button", { onclick: addItem }, "Add"))),

    h("h2", "Rules"),
    h("div.card",
      timeField("Morning bonus starts", "morningStart"),
      timeField("Morning bonus ends", "morningEnd"),
      timeField("Streak-at-risk alert from", "riskTime"),
      numField("Editable past days", "editWindowDays", 0, 7),
      numField("Max shields", "maxShields", 1, 10),
      h("p.small.muted", "Every change recomputes all points, streaks, shields and badges from your log.")),

    h("h2", "Daily reminder"),
    h("div.card",
      timeField("Reminder time", "reminderTime"),
      timeField("Last call", "lastCallTime"),
      h("p.small", "Set it up once in the Shortcuts app:"),
      h("ol.steps",
        h("li", "Open Shortcuts, go to Automation, tap New Automation."),
        h("li", `Choose Time of Day, set ${fmt12(settings.reminderTime)}, repeat Daily, choose Run Immediately.`),
        h("li", "Add the action Show Notification with text like “Routine time. Keep the streak alive.”"),
        h("li", `Optional: a second automation at ${fmt12(settings.lastCallTime)}: “Last call. Your day ends at midnight.”`)),
      h("p.small.muted", "Shortcuts can't see this app's data, so the reminder fires every day, done or not. Don't add an Open URL step: links open in Safari, which has separate storage from the home screen app.")),

    h("h2", "Backup"),
    h("div.card.stack",
      h("div.small.muted", settings.lastExportAt ? `Last export: ${new Date(settings.lastExportAt).toLocaleDateString()}` : "Never exported. iOS can clear website data, so export now and then."),
      h("label.toggle", h("span", "Include skin photos"),
        h("input", { type: "checkbox", checked: settings.includePhotosInBackup, onchange: (e) => saveSetting("includePhotosInBackup", e.target.checked) })),
      h("button", { onclick: doExport }, "Export backup"),
      fileInput,
      h("button.secondary", { onclick: () => fileInput.click() }, "Import backup")),
    importCard,

    h("h2", "Privacy"),
    h("div.card",
      h("label.toggle", h("span", "Product lookup for scanned barcodes"),
        h("input", { type: "checkbox", checked: settings.productLookup, onchange: (e) => saveSetting("productLookup", e.target.checked) })),
      h("p.small.muted", "When on, scanning a barcode sends only that number to Open Beauty Facts (a free product database) to fill in the name and brand. Nothing else ever leaves this phone.")),

    h("h2", "Danger zone"),
    h("div.card", h("button.danger", { style: "width:100%", onclick: doReset }, "Reset all data")),

    h("div.card.stack",
      h("div.row", h("span.grow.small", "App version"), h("b.small", { id: "app-version" }, "…")),
      h("button.secondary", { onclick: checkUpdate }, "Check for updates"),
      updateMsg ? h("div.small.muted", updateMsg) : null),
    h("p.small.muted.center", `${APP_NAME} · data stays on this phone · `, h("a", { href: "tests.html" }, "scoring tests")),
  ].filter(Boolean));

  // Show the active version from the offline cache name, e.g. "1.4.1".
  if (window.caches) caches.keys().then((keys) => {
    const v = keys.filter((k) => k.startsWith("shower-tracker-")).sort().pop();
    const el = document.getElementById("app-version");
    if (el) el.textContent = v ? v.replace("shower-tracker-", "") : "not installed";
  });
}
