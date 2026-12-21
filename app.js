// app.js — startup, tab routing, recompute-on-change, midnight rollover, updates.

import { APP_NAME, BADGES, DEFAULT_ITEMS } from "./config.js";
import { loadAll, put, setSetting } from "./db.js";
import { computeAll, todayKey, gearItems } from "./scoring.js";
import { h, queueCard } from "./ui.js";
import { askGuide } from "./guide.js";
import * as today from "./views/today.js";
import * as build from "./views/build.js";
import * as stats from "./views/stats.js";
import * as badges from "./views/badges.js";
import * as skin from "./views/skin.js";
import * as settings from "./views/settings.js";
import * as gear from "./views/gear.js";
import * as day from "./views/day.js";
import * as log from "./views/log.js";
import * as inbox from "./views/inbox.js";
import * as wrapped from "./views/wrapped.js";
import * as shop from "./views/shop.js";

const VIEWS = { today, build, log, stats, badges, skin, settings, gear, day, inbox, wrapped, shop };
const TABS = ["today", "build", "stats", "gear", "badges"]; // the rest open from these, with a Back button
const view = document.getElementById("view");
const tabbar = document.querySelector(".tabbar");

// Shared state every screen reads. Rebuilt by refresh().
export const state = {
  data: null,          // raw log from IndexedDB
  result: null,        // everything scoring.js derives
  today: todayKey(),
  selectedDate: todayKey(), // the day open in the day screen
  tab: "today",
  lastTab: "today",    // where Back goes from settings and day
  stack: [],           // screens opened from other non-tab screens, for Back
  openedAt: Date.now(), // when the app was last opened (for Speed Logger)
};

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

// Reload the log, recompute, celebrate anything new, and redraw the current screen.
export async function refresh() {
  state.data = await loadAll();
  const { items, days, skinChecks, settings: s, gear: g } = state.data;
  state.result = computeAll({ items, days, skinChecks, settings: s, gear: g, today: state.today });
  await celebrateNew();
  render();
}

// Store first unlock dates and queue one card per new badge or level.
async function celebrateNew() {
  const { badgeDates, level } = state.result;
  const stored = state.data.badges;
  const fresh = [];
  for (const b of BADGES) {
    if (badgeDates[b.id] && !stored[b.id]) {
      stored[b.id] = badgeDates[b.id];
      await put("badges", { badgeId: b.id, firstUnlockedAt: badgeDates[b.id] });
      fresh.push(b);
    }
  }
  // One or two new badges get their own card; more (after an import or an
  // update with new badges) get one summary card that opens the Badges tab.
  if (fresh.length > 2) {
    queueCard({ emoji: "🏅", title: `${fresh.length} new badges`, text: `${fresh.slice(0, 4).map((b) => b.emoji).join(" ")}… Tap to see them.`, onclick: () => go("badges") });
  } else {
    for (const b of fresh) queueCard({ emoji: b.emoji, title: b.name, text: `Badge unlocked: ${b.rule.toLowerCase()}.` });
  }
  const seen = state.data.settings.lastSeenLevel || 1;
  if (level.level > seen) {
    await setSetting("lastSeenLevel", level.level);
    state.data.settings.lastSeenLevel = level.level;
    queueCard({ emoji: "⬆️", title: `Level ${level.level}: ${level.name}`, text: "Lifetime points never go down. Keep it rolling." });
  }
}

// Light / Dark / Auto, or a theme from the shop. Mirrored in localStorage so
// index.html can apply it before paint.
const THEMES = ["light", "dark", "sunset", "mint", "grape", "midnight"];
// Top color of each theme's page gradient (styles.css --page).
const THEME_TOP = { light: "#38bdf8", dark: "#0c4a6e", sunset: "#fdba74", mint: "#5eead4", grape: "#a78bfa", midnight: "#1e1b4b" };

function applyTheme(theme, s = state.data.settings) {
  const root = document.documentElement;
  // A shop theme only applies if it was bought (a restored backup might not have it).
  const owned = ["light", "dark"].includes(theme) || (s.shopBought || []).includes("theme_" + theme);
  if (THEMES.includes(theme) && owned) root.dataset.theme = theme;
  else delete root.dataset.theme;
  root.classList.toggle("fx-gold", !!s.fx?.fx_gold && (s.shopBought || []).includes("fx_gold"));
  try { localStorage.setItem("theme", root.dataset.theme || "auto"); } catch {}
  // Browser bar color: the top of the page gradient, so nothing shows a seam.
  const applied = root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const top = THEME_TOP[applied] || THEME_TOP.light;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = top; });
}

function render() {
  applyTheme(state.data.settings.theme);
  const s = state.data.settings;
  if (!s.installSeen && !isStandalone()) return renderFirstRun();
  tabbar.hidden = false;
  const current = TABS.includes(state.tab) ? state.tab : state.lastTab;
  tabbar.querySelectorAll("button").forEach((b) =>
    b.setAttribute("aria-current", b.dataset.tab === current ? "page" : "false"));
  view.replaceChildren();
  // Screens outside the tab bar get a Back button.
  const back = TABS.includes(state.tab) ? null : () => go(state.stack.pop() || state.lastTab, { back: true });
  VIEWS[state.tab].render(view, { state, refresh, go, back });
  // Quick start offer: on Home, once per app open, until it's turned off.
  if (state.tab === "today" && s.guidePrompt !== false && !document.querySelector(".sheet-layer")) {
    askGuide({ turnOff: async () => { await setSetting("guidePrompt", false); await refresh(); } });
  }
}

export function go(tab, { back = false } = {}) {
  if (!VIEWS[tab]) tab = "today";
  if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
  if (TABS.includes(tab)) state.stack = [];
  else if (TABS.includes(state.tab)) { state.lastTab = state.tab; state.stack = []; }
  else if (!back && tab !== state.tab) state.stack.push(state.tab);
  state.tab = tab;
  VIEWS[tab].onEnter?.(); // let a screen reset its own state when opened
  window.scrollTo(0, 0);
  render();
}

// First run in Safari: home screen apps have their own storage, so install first.
function renderFirstRun() {
  tabbar.hidden = true;
  view.replaceChildren(
    h("div.firstrun",
      h("img", { src: "icons/apple-touch-icon.png", alt: "" }),
      h("h1", APP_NAME),
      h("p", "Install it to your home screen first, then only open it from the icon. The home screen app keeps its own data, separate from Safari."),
      h("ol",
        h("li", "Tap the Share button in Safari."),
        h("li", "Tap Add to Home Screen, then Add."),
        h("li", "Close Safari and open the new icon.")),
      h("button.secondary", {
        onclick: async () => { await setSetting("installSeen", true); refresh(); },
      }, "Use it in Safari anyway"))
  );
}

// ---------- New day: recheck the date when the app comes back, and at midnight ----------
function checkDate() {
  const now = todayKey();
  if (now !== state.today) {
    const wasOnToday = state.selectedDate === state.today;
    state.today = now;
    if (wasOnToday) state.selectedDate = now;
    refresh();
  }
  scheduleMidnight();
}
let midnightTimer;
function scheduleMidnight() {
  clearTimeout(midnightTimer);
  const n = new Date();
  const next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 2);
  midnightTimer = setTimeout(checkDate, next - n);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { state.openedAt = Date.now(); checkDate(); } });

// Keep the "streak at risk" countdown fresh while Today is open.
setInterval(() => {
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if (state.result && state.tab === "today" && !document.hidden && !typing) render();
}, 60000);
window.addEventListener("pageshow", checkDate);
// Auto mode: follow the phone when it switches between light and dark.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (state.data) applyTheme(state.data.settings.theme); });

// ---------- Service worker and the "Update ready" bar ----------
function setupServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const bar = document.getElementById("update-bar");
  // Only an app that was already running an older version gets the update bar.
  const hadController = !!navigator.serviceWorker.controller;
  const showUpdate = (worker) => {
    bar.hidden = false;
    bar.onclick = () => worker.postMessage("SKIP_WAITING");
  };
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    state.swReg = reg;
    if (reg.waiting && hadController) showUpdate(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w.addEventListener("statechange", () => {
        if (w.state === "installed" && hadController) showUpdate(w);
      });
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloading) { reloading = true; location.reload(); }
  });
}

// ---------- Startup ----------
async function start() {
  document.title = APP_NAME;
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = APP_NAME;
  window.addEventListener("hashchange", () => go(location.hash.slice(1)));
  tabbar.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (b) go(b.dataset.tab);
  });

  const s = (await loadAll()).settings;
  if (!s.firstRunAt) {
    // First launch: ask iOS not to evict our data, and remember when we started.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    await setSetting("firstRunAt", new Date().toISOString());
  }
  if (isStandalone() && !s.installSeen) await setSetting("installSeen", true);
  // One time: gear is now per item. Past showers carried every usual item
  // (toothpaste too); move non-shower gear to that day's matching entries.
  if (!s.gearMoved) {
    const all = await loadAll();
    for (const d of Object.values(all.days)) {
      let changed = false;
      const entries = d.entries.map((e) => ({ ...e }));
      for (const e of entries.filter((x) => x.itemId === "shower")) {
        const keep = [];
        for (const id of e.gear || []) {
          const g = all.gear.find((x) => x.id === id);
          const forItems = g ? gearItems(g, all.items) : ["shower"];
          if (forItems.includes("shower")) { keep.push(id); continue; }
          changed = true;
          for (const t of entries.filter((x) => forItems.includes(x.itemId)))
            t.gear = [...new Set([...(t.gear || []), id])];
        }
        e.gear = keep;
      }
      if (changed) await put("days", { ...d, entries });
    }
    await setSetting("gearMoved", true);
  }
  // One time: loofahs and sponges get their own category (they showed a razor).
  if (!s.spongeCategory) {
    for (const g of (await loadAll()).gear || [])
      if (g.category === "tools" && /loofa|sponge|pouf|puff|scrubber/i.test(g.name)) await put("gear", { ...g, category: "sponge" });
    await setSetting("spongeCategory", true);
  }
  // One time: the app moved from showers to routines. Rename the built-in item
  // if it still has its old default name (a name you chose is kept).
  if (!s.routineRenamed) {
    const main = (await loadAll()).items.find((i) => i.id === "shower");
    if (main && main.name === "Shower") await put("items", { ...main, name: "Routine" });
    await setSetting("routineRenamed", true);
  }
  // One time: Shower is a checklist item again. Undo the rename above.
  if (!s.showerItemBack) {
    const main = (await loadAll()).items.find((i) => i.id === "shower");
    if (main && main.name === "Routine") await put("items", { ...main, name: "Shower" });
    await setSetting("showerItemBack", true);
  }
  // One time (1.8): items get a frequency in days instead of daily/weekly.
  // Ears go to every other day and shaving to every 4 days.
  if (!s.everySet) {
    for (const i of (await loadAll()).items) {
      if (i.every) continue;
      const { cadence, ...rest } = i;
      const every = i.id === "ears" ? 2 : i.id === "shave" ? 4 : cadence === "weekly" ? 7 : 1;
      await put("items", { ...rest, every });
    }
    await setSetting("everySet", true);
  }
  // One time (1.9): add Landscaping to existing checklists, at the end.
  if (!s.groomAdded) {
    const all = (await loadAll()).items;
    if (!all.some((i) => i.id === "groom")) {
      const def = DEFAULT_ITEMS.find((i) => i.id === "groom");
      await put("items", { ...def, order: Math.max(...all.map((i) => i.order)) + 1 });
    }
    await setSetting("groomAdded", true);
  }
  // One time (1.11): add nose hair trimming (on) and the extra items (off) to existing checklists.
  if (!s.extrasAdded) {
    const all = (await loadAll()).items;
    let order = Math.max(...all.map((i) => i.order));
    const added = ["nose", "floss", "deodorant", "moisturize", "sunscreen", "hair", "exfoliate", "nails", "brows"];
    for (const def of DEFAULT_ITEMS.filter((d) => added.includes(d.id))) {
      if (!all.some((i) => i.id === def.id)) await put("items", { ...def, order: ++order });
    }
    await setSetting("extrasAdded", true);
  }
  // One time: the editable window's default went from 2 past days to 3.
  if (!s.editWindowBumped) {
    if (s.editWindowDays === 2) await setSetting("editWindowDays", 3);
    await setSetting("editWindowBumped", true);
  }

  state.tab = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "today";
  await refresh();
  scheduleMidnight();
  setupServiceWorker();
}

start().catch((err) => {
  view.replaceChildren(h("div.card", h("h2", "Something went wrong"), h("p.muted", String(err))));
  console.error(err);
});
