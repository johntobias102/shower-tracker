// views/build.js — the Build tab: this month's scene, assembled one piece per
// shower day, plus a gallery of past months. Missed days leave gaps; logging
// every day adds the finishing touch. Pictures are drawn by scenes.js.

import { eventFor } from "../config.js";
import { parseKey, dateKey } from "../scoring.js";
import { sceneFor, drawScene, spotAt } from "../scenes.js";
import { shareCanvas } from "../share.js";
import { editableDays } from "./today.js";
import { h, fmtDate } from "../ui.js";

let offset = 0;     // 0 = this month, -1 = last month, ...
let picked = null;  // date of the tapped piece

const SIZE = 1080; // canvas pixels; shown at the screen's width

// Per-day states for one month's scene, plus counts.
function monthState(state, first) {
  const { result, today } = state;
  const ev = eventFor(first);
  const er = (ev && result.events[ev.id]) || { doors: 0, stars: 0, days: {} };
  const editable = editableDays(state);
  const firstLogged = Object.keys(result.dayResults).sort()[0] || today;
  const states = [], stars = [], gold = [];
  let done = 0, gaps = 0;
  (ev ? ev.days : []).forEach((d) => {
    const r = er.days[d.date] || {};
    const st = result.dayResults[d.date]?.status;
    let s;
    if (r.door) s = st === "rinsed" ? "dim" : "done";
    else if (st === "shielded") s = "dim";
    else if (d.date > today) s = "future";
    else if (editable.includes(d.date)) s = "open";
    else if (d.date < firstLogged) s = "blank"; // before you started: no gap
    else s = "gap";
    if (s === "done" || s === "dim") done++;
    if (s === "gap") gaps++;
    states.push(s); stars.push(!!r.star); gold.push(!!result.dayResults[d.date]?.deepClean);
  });
  const m = parseKey(first).getMonth() + 1;
  return { ev, er, m, states, stars, gold, done, gaps, total: states.length, full: ev && er.doors === states.length };
}

export function render(root, ctx) {
  const { state, go } = ctx;
  const { today } = state;
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const peek = !!state.data.settings.showUpcoming;
  const base = parseKey(today);
  const first = dateKey(new Date(base.getFullYear(), base.getMonth() + offset, 1, 12));
  const ms = monthState(state, first);
  const scene = sceneFor(ms.m);
  const monthName = parseKey(first).toLocaleDateString(undefined, { month: "long", year: "numeric" });

  // ---- The scene ----
  const canvas = h("canvas.scene", { width: SIZE, height: SIZE, role: "img",
    "aria-label": `${scene.name}: ${ms.done} of ${ms.total} pieces placed${ms.gaps ? `, ${ms.gaps} gaps` : ""}` });
  drawScene(canvas, ms.m, { states: ms.states, stars: ms.stars, gold: ms.gold, full: ms.full, peek, size: SIZE });
  canvas.addEventListener("click", (e) => {
    const box = canvas.getBoundingClientRect();
    const i = spotAt(ms.m, ms.total, ((e.clientX - box.left) / box.width) * SIZE, ((e.clientY - box.top) / box.height) * SIZE, SIZE);
    picked = i >= 0 ? ms.ev.days[i].date : null;
    redraw();
  });

  // ---- What the tapped piece is ----
  let info = null;
  const pi = picked && ms.ev ? ms.ev.days.findIndex((d) => d.date === picked) : -1;
  if (pi >= 0) {
    const d = ms.ev.days[pi], st = ms.states[pi];
    const text = {
      done: `${d.reward} placed${ms.gold[pi] ? " · 🌟 deep clean" : ""}${ms.stars[pi] ? " · ✨ twist done" : ""}`,
      dim: `${d.reward} placed faded (${state.result.dayResults[d.date]?.status === "rinsed" ? "light day" : "shield"})`,
      gap: "Missed. This spot stays empty.",
      open: `${d.reward} goes here when you log this day's shower.`,
      future: peek ? `${d.reward} goes here.` : "A surprise piece goes here.",
      blank: "Before you started.",
    }[st];
    info = h("div.card.row.scene-info",
      h("span.grow", h("b", fmtDate(d.date, { weekday: "short", month: "short", day: "numeric" })), h("span.small.muted.block", text)),
      st === "open" ? h("button", { onclick: () => { picked = null; state.selectedDate = d.date; go("day"); } }, "🚿 Log") : null);
  }

  // ---- Share as an image ----
  async function share() {
    const W = 1080, H = 1350;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#38bdf8"); g.addColorStop(1, "#1d4ed8");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const pic = document.createElement("canvas"); pic.width = 960; pic.height = 960;
    drawScene(pic, ms.m, { states: ms.states, stars: ms.stars, gold: ms.gold, full: ms.full, peek: false, size: 960 });
    x.save(); x.beginPath(); x.roundRect ? x.roundRect(60, 200, 960, 960, 40) : x.rect(60, 200, 960, 960); x.clip(); x.drawImage(pic, 60, 200); x.restore();
    x.fillStyle = "#fff"; x.textAlign = "center";
    x.font = '700 64px -apple-system, system-ui, sans-serif'; x.fillText(`${scene.name}`, W / 2, 110);
    x.font = '500 40px -apple-system, system-ui, sans-serif'; x.globalAlpha = 0.85; x.fillText(monthName, W / 2, 168); x.globalAlpha = 1;
    x.font = '600 46px -apple-system, system-ui, sans-serif';
    x.fillText(`${ms.done} of ${ms.total} pieces${ms.full ? " · complete ⭐" : ""}${ms.gaps ? ` · ${ms.gaps} gaps` : ""}`, W / 2, 1250);
    await shareCanvas(c, `${scene.name.toLowerCase().replace(/\W+/g, "-")}-${first.slice(0, 7)}.png`);
  }

  // ---- Gallery: earlier months with pieces ----
  const firstLogged = Object.keys(state.result.dayResults).sort()[0];
  const gallery = [];
  if (firstLogged) {
    for (let o = 0; ; o--) {
      if (o === offset) continue;
      const f = dateKey(new Date(base.getFullYear(), base.getMonth() + o, 1, 12));
      if (f.slice(0, 7) < firstLogged.slice(0, 7)) break;
      const g = monthState(state, f);
      const mini = h("canvas.scene", { width: 360, height: 360 });
      drawScene(mini, g.m, { states: g.states, stars: g.stars, gold: g.gold, full: g.full, size: 360 });
      gallery.push(h("button.gal-item", { onclick: () => { offset = o; picked = null; redraw(); window.scrollTo(0, 0); } },
        mini,
        h("b", parseKey(f).toLocaleDateString(undefined, { month: "short", year: "numeric" })),
        h("span.small.muted", `${sceneFor(g.m).name} · ${g.done}/${g.total}${g.full ? " ⭐" : ""}`)));
    }
  }

  const left = ms.total - ms.done - ms.gaps - ms.states.filter((s) => s === "blank").length;
  root.append(...[
    h("div.top-row",
      h("button.icon-btn", { "aria-label": "Previous month", onclick: () => { offset--; picked = null; redraw(); } }, "‹"),
      h("div.month-title", h("b", `${ms.ev ? ms.ev.emoji : ""} ${scene.name}`), h("span.small.muted", monthName)),
      h("button.icon-btn", { "aria-label": "Next month", disabled: offset >= 12, onclick: () => { offset++; picked = null; redraw(); } }, "›")),
    h("div.scene-wrap", canvas),
    h("div.card.scene-stats",
      h("div.row",
        h("b.grow", `🧩 ${ms.done} of ${ms.total} pieces`),
        ms.gaps ? h("span.small", `⭕ ${ms.gaps} gap${ms.gaps === 1 ? "" : "s"}`) : null,
        h("span.small", `✨ ${ms.er.stars}`)),
      h("div.level-bar.thin", h("div", { style: `width:${ms.total ? (ms.done / ms.total) * 100 : 0}%` })),
      h("p.small.muted", { style: "margin:6px 0 0" }, (() => {
        const over = ms.ev && ms.ev.days[ms.ev.days.length - 1].date < today;
        const missedOne = ms.states.some((st) => st === "gap" || st === "blank") || ms.states.some((st, i) => st === "dim" && state.result.dayResults[ms.ev.days[i].date]?.status === "shielded");
        const pcs = (n) => `${n} piece${n === 1 ? "" : "s"}`;
        if (ms.full) return `Complete. ${scene.topper.e} added on top.`;
        if (over) return `Finished with ${pcs(ms.done)} of ${ms.total}.`;
        if (missedOne) return `${pcs(left)} still to place. A day was missed, so no finishing ${scene.topper.e} this month.`;
        return `Log every day to add the finishing ${scene.topper.e}. ${left} to go.`;
      })())),
    info,
    h("button.secondary", { style: "width:100%", onclick: share }, "📤 Share this picture"),
    gallery.length ? h("h2", "Gallery") : null,
    gallery.length ? h("div.gallery", gallery) : null,
    h("p.small.muted.center", "Each shower places that day's piece. Missed days leave a gap; shields and light days place a faded one; ✨ marks a done twist."),
  ].filter(Boolean));
}
