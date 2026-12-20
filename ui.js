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

export function queueCard(card /* { emoji, title, text } */) {
  queue.push(card);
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
    h("button.toast", { role: "status", onclick: close, "aria-label": `${card.title}. ${card.text}` },
      h("span.emoji", { "aria-hidden": "true" }, card.emoji),
      h("span.grow", h("b", card.title), h("small", card.text)))
  );
  layer.hidden = false;
}
