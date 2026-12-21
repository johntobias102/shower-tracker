// ui.js — tiny DOM helpers shared by the screens, plus the celebration card queue.

import { CURRENCY } from "./config.js";

// h("div.card", { onclick }, child, "text", ...) builds an element.
export function h(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split(".");
  const el = document.createElement(name || "div");
  if (classes.length) el.className = classes.join(" ");
  if (attrs === null || typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs)) {
    children.unshift(attrs);
    attrs = {};
  }
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className += (el.className ? " " : "") + v;
    else if (k === "html") el.innerHTML = v; // only used with our own static strings
    else if (k === "value" && name !== "option") el.value = v; // a textarea ignores the value attribute
    else if (k in el && k !== "list" && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

// "Sat, Dec 19"
export const fmtDate = (key, opts = { weekday: "short", month: "short", day: "numeric" }) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
};
export const fmtTime = (date) => date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const fmtNum = (n) => n.toLocaleString();
// "$4.99", or "$5" when short is set.
export const fmtMoney = (n, short = false) =>
  n.toLocaleString(undefined, { style: "currency", currency: CURRENCY, maximumFractionDigits: short ? 0 : 2, minimumFractionDigits: short ? 0 : 2 });

// ---------- Toasts: badges and levels, one at a time, never blocking ----------
// Everything shown here is also listed in the Inbox.
const queue = [];
let showing = false;

export function queueCard(card /* { emoji, title, text, first } */) {
  if (card.first) queue.unshift(card); else queue.push(card);
  if (!showing) showNext();
}

function showNext() {
  const layer = document.getElementById("card-layer");
  const card = queue.shift();
  if (!card) { showing = false; layer.hidden = true; layer.replaceChildren(); return; }
  showing = true;
  let closed = false;
  const close = () => { if (!closed) { closed = true; clearTimeout(timer); showNext(); } };
  const timer = setTimeout(close, 2800);
  layer.replaceChildren(
    h("button.toast", { role: "status", onclick: () => { close(); card.onclick?.(); }, "aria-label": `${card.title}. ${card.text}` },
      h("span.emoji", { "aria-hidden": "true" }, card.emoji),
      h("span.grow", h("b", card.title), h("small", card.text)))
  );
  layer.hidden = false;
}

// Drag a bottom sheet down to close it. `layer` is the .sheet-layer; its first
// child is the .sheet. A drag only starts when the sheet is scrolled to the top,
// so scrolling inside a long sheet still works.
export function dragToClose(layer, onClose) {
  const sheet = layer.firstElementChild;
  let y0 = 0, t0 = 0, dy = 0, dragging = false, armed = false;
  sheet.addEventListener("touchstart", (e) => {
    armed = sheet.scrollTop <= 0 && !e.target.closest("textarea, input, select");
    y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; dragging = false;
  }, { passive: true });
  sheet.addEventListener("touchmove", (e) => {
    if (!armed) return;
    dy = e.touches[0].clientY - y0;
    if (!dragging && dy < 6) { if (dy < 0) armed = false; return; }
    dragging = true;
    e.preventDefault();
    sheet.style.transition = "none";
    sheet.style.transform = `translateY(${Math.max(0, dy)}px)`;
    layer.style.background = `rgba(8,20,60,${Math.max(0, 0.45 - dy / 800)})`;
  }, { passive: false });
  sheet.addEventListener("touchend", () => {
    if (!dragging) return;
    dragging = false;
    const fast = dy / Math.max(1, Date.now() - t0) > 0.5;
    sheet.style.transition = "transform .2s ease";
    if (dy > 110 || (fast && dy > 40)) {
      sheet.style.transform = "translateY(100%)";
      setTimeout(onClose, 180);
    } else {
      sheet.style.transform = "";
      layer.style.background = "";
    }
  });
  return layer;
}

// ---------- iOS grouped-list building blocks (Settings, Gear) ----------
// A grouped section: optional header above, rounded group, optional footer below.
export const section = (header, rows, footer) => h("section.ios-sec",
  header ? h("h3.ios-head", header) : null,
  h("div.ios-group", rows.flat().filter(Boolean)),
  footer ? h("p.ios-foot", footer) : null);

// One row. icon: [emoji, color]. A row with onclick is a button with a chevron,
// unless it's a choice (check) or an action. right: a switch or an input.
export function iosRow({ icon, label, sub, value, onclick, right, check, action, danger, dim }) {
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
export const toggle = (checked, onchange, label) =>
  h("input.switch", { type: "checkbox", role: "switch", checked, "aria-label": label, onchange: (e) => onchange(e.target.checked) });
