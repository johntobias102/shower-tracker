// app.js — startup, tab routing, recompute-on-change, midnight rollover, updates.

import { APP_NAME, BADGES } from "./config.js";
import { loadAll, put, setSetting } from "./db.js";
import { computeAll, todayKey } from "./scoring.js";
import { h, queueCard } from "./ui.js";
import * as today from "./views/today.js";
import * as stats from "./views/stats.js";
import * as badges from "./views/badges.js";
import * as skin from "./views/skin.js";
import * as settings from "./views/settings.js";

const VIEWS = { today, stats, badges, skin, settings };
const view = document.getElementById("view");
const tabbar = document.querySelector(".tabbar");

// Shared state every screen reads. Rebuilt by refresh().
export const state = {
  data: null,          // raw log from IndexedDB
  result: null,        // everything scoring.js derives
  today: todayKey(),
  selectedDate: todayKey(), // the day shown on Today (can be a past day in the edit window)
  tab: "today",
};

const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

// Reload the log, recompute, celebrate anything new, and redraw the current screen.
export async function refresh() {
  state.data = await loadAll();
  const { items, days, skinChecks, settings: s } = state.data;
  state.result = computeAll({ items, days, skinChecks, settings: s, today: state.today });
  await celebrateNew();
  render();
}

// Store first unlock dates and queue one card per new badge or level.
async function celebrateNew() {
  const { badgeDates, level } = state.result;
  const stored = state.data.badges;
  for (const b of BADGES) {
    if (badgeDates[b.id] && !stored[b.id]) {
      stored[b.id] = badgeDates[b.id];
      await put("badges", { badgeId: b.id, firstUnlockedAt: badgeDates[b.id] });
      queueCard({ emoji: b.emoji, title: b.name, text: `Badge unlocked: ${b.rule.toLowerCase()}.` });
    }
  }
  const seen = state.data.settings.lastSeenLevel || 1;
  if (level.level > seen) {
    await setSetting("lastSeenLevel", level.level);
    state.data.settings.lastSeenLevel = level.level;
    queueCard({ emoji: "⬆️", title: `Level ${level.level}: ${level.name}`, text: "Lifetime points never go down. Keep it rolling." });
  }
}

function render() {
  const s = state.data.settings;
  if (!s.installSeen && !isStandalone()) return renderFirstRun();
  tabbar.hidden = false;
  tabbar.querySelectorAll("button").forEach((b) =>
    b.setAttribute("aria-current", b.dataset.tab === state.tab ? "page" : "false"));
  view.replaceChildren();
  VIEWS[state.tab].render(view, { state, refresh, go });
}

export function go(tab) {
  if (!VIEWS[tab]) tab = "today";
  if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
  state.tab = tab;
  if (tab === "today") state.selectedDate = state.today;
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
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkDate(); });
window.addEventListener("pageshow", checkDate);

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
  navigator.serviceWorker.register("sw.js").then((reg) => {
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

  state.tab = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "today";
  await refresh();
  scheduleMidnight();
  setupServiceWorker();
}

start().catch((err) => {
  view.replaceChildren(h("div.card", h("h2", "Something went wrong"), h("p.muted", String(err))));
  console.error(err);
});
