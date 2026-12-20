// views/event.js — the event calendar: a door a day, opened by showering,
// plus a daily twist that earns a star.

import { EVENTS, POINTS, BADGES } from "../config.js";
import { h, fmtDate } from "../ui.js";

let picked = null; // the door whose details are shown

// Opening the screen starts on today's door.
export function onEnter() { picked = null; }

export function render(root, ctx) {
  const { state, back } = ctx;
  // The current or next event.
  const ev = EVENTS.find((e) => state.today <= e.days[e.days.length - 1].date) || EVENTS[EVENTS.length - 1];
  const er = state.result.events[ev.id];
  const today = state.today;
  if (!picked || !ev.days.some((d) => d.date === picked)) {
    picked = ev.days.find((d) => d.date === today)?.date || ev.days[0].date;
  }
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const started = today >= ev.start;

  const doors = ev.days.map((d, i) => {
    const r = er.days[d.date] || {};
    const future = d.date > today;
    const cls = ["door", r.door ? "open" : "", future ? "future" : "", d.date === today ? "today" : "", d.date === picked ? "picked" : ""]
      .filter(Boolean).join(".");
    return h("button." + cls, {
      "aria-label": `Day ${i + 1}${r.door ? ", opened" : ""}${r.star ? ", star earned" : ""}`,
      onclick: () => { picked = d.date; redraw(); },
    },
      h("span.num", i + 1),
      h("span.face", r.door ? d.reward : future ? "" : d.date < today ? "·" : "🚪"),
      r.star ? h("span.star", "⭐") : null);
  });

  const pd = ev.days.find((d) => d.date === picked);
  const pr = er.days[picked] || {};
  const n = ev.days.indexOf(pd) + 1;
  const status = picked > today ? "Locked until that day."
    : pr.star ? "Door open, star earned."
    : pr.door ? "Door open. Twist not done."
    : picked === today ? "Shower tonight to open it."
    : "Missed.";

  const badge = (id) => BADGES.find((b) => b.id === id);
  root.append(
    back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
    h("h1", `${ev.emoji} ${ev.name}`),
    h("p.small.muted", started
      ? `${er.doors} of ${ev.days.length} doors open · ${er.stars} ⭐`
      : `Starts ${fmtDate(ev.start, { weekday: "long", month: "long", day: "numeric" })}.`),
    h("div.level-bar", h("div", { style: `width:${(er.doors / ev.days.length) * 100}%` })),
    h("div.doors", doors),
    h("div.card",
      h("b", `Day ${n} · ${fmtDate(pd.date)}`),
      h("p", { style: "margin:6px 0" }, `Twist: ${pd.twist.text} (+${POINTS.eventStar} points and a ⭐)`),
      h("div.small.muted", status)),
    h("div.card.small",
      h("div", "Any shower opens the day's door. Do the twist too for a star."),
      ev.doorsBadge ? h("div", { style: "margin-top:6px" }, `${badge(ev.doorsBadge.id).emoji} ${badge(ev.doorsBadge.id).name}: open ${ev.doorsBadge.need} doors.`) : null,
      ev.starsBadge ? h("div", `${badge(ev.starsBadge.id).emoji} ${badge(ev.starsBadge.id).name}: every star.`) : null),
  );
}
