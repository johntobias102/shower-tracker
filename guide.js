// guide.js — the quick start: a short swipe-through tour of the app.
// askGuide() offers it once per app open while settings.guidePrompt is on.
// openGuide() shows it any time (Settings › Quick start guide).

import { APP_NAME } from "./config.js";
import { h, dragToClose } from "./ui.js";

const STEPS = [
  { emoji: "👋", title: `Welcome to ${APP_NAME}`, text: "Your daily routine, turned into a game. Here's how it works in seven quick cards." },
  { emoji: "🏠", title: "Home", text: "This month's calendar. Tap today to open your checklist. Each day you log opens that day's door and its reward." },
  { emoji: "✅", title: "Check things off", text: "Tick items as you do them. Items due every few days only show up when they're due. Do everything in one day for a ✨ Deep clean bonus." },
  { emoji: "🔥", title: "Streaks and shields", text: "Shower every day to grow your streak. A shield 🛡️ covers a missed day so one slip doesn't reset it. You earn one every 7 days in a row." },
  { emoji: "🧩", title: "Build", text: "Every day you log adds a piece to this month's picture. Missed days leave gaps. Log them all for the finishing touch." },
  { emoji: "🧴", title: "Gear", text: "Track what's on your shelf. Tap ＋ to add or 📷 to scan a barcode. See how long each bottle lasts, what it costs per use, and what to buy next." },
  { emoji: "🏅", title: "Stats, badges and points", text: "Stats shows your trends. Badges unlock as you go. Points buy themes and effects in the shop." },
  { emoji: "⚙️", title: "Make it yours", text: "Tap ⚙️ on Home. Under Checklist, switch items on or off and set how often each is due. This guide lives in Settings too." },
];

let asked = false; // the offer shows at most once per app open

function layer(content, close) {
  const el = h("div.sheet-layer", { onclick: (e) => { if (e.target.classList.contains("sheet-layer")) close(); } },
    h("div.sheet.guide", { role: "dialog", "aria-label": "Quick start" }, h("div.grab"), content));
  document.body.append(el);
  dragToClose(el, close);
  return el;
}

export function openGuide({ onDone } = {}) {
  let i = 0;
  let el = null;
  const close = () => { el?.remove(); el = null; onDone?.(); };
  const draw = () => {
    const s = STEPS[i];
    const last = i === STEPS.length - 1;
    const body = h("div.guide-body",
      h("div.guide-emoji", { "aria-hidden": "true" }, s.emoji),
      h("h2", s.title),
      h("p", s.text),
      h("div.guide-dots", { "aria-label": `Card ${i + 1} of ${STEPS.length}` },
        STEPS.map((_, k) => h("span", { class: k === i ? "on" : "" }))),
      h("div.guide-nav",
        i ? h("button.secondary", { onclick: () => { i--; draw(); } }, "Back") : h("button.ghost", { onclick: close }, "Skip"),
        h("button", { onclick: () => { if (last) close(); else { i++; draw(); } } }, last ? "Done" : "Next")));
    const sheet = el?.querySelector(".sheet");
    if (sheet) sheet.replaceChildren(h("div.grab"), body);
    else el = layer(body, close);
  };
  draw();
}

// The offer: Show me / Not now / Don't ask again. turnOff() saves guidePrompt = false.
export function askGuide({ turnOff }) {
  if (asked) return;
  asked = true;
  let el = null;
  const close = () => { el?.remove(); el = null; };
  el = layer(h("div.guide-body",
    h("div.guide-emoji", { "aria-hidden": "true" }, "👋"),
    h("h2", "New here?"),
    h("p", "Take the 30-second quick start to see how everything works."),
    h("div.guide-ask",
      h("button", { onclick: () => { close(); openGuide({ onDone: turnOff }); } }, "Show me"),
      h("button.secondary", { onclick: close }, "Not now"),
      h("button.ghost", { onclick: () => { close(); turnOff(); } }, "Don't ask again")),
    h("p.small.muted", "You can open it or turn this off in Settings.")), close);
}
