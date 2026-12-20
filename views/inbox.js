// views/inbox.js — your own events, newest first: badges, level-ups, shields,
// quick rinses, gear running low, event countdowns and the year in review.
// Nothing is stored except when you last looked (settings.inboxReadAt).

import { BADGES, eventFor } from "../config.js";
import { setSetting } from "../db.js";
import { addDays, parseKey, spending } from "../scoring.js";
import { h, fmtDate } from "../ui.js";

let filter = "all"; // all | badges | streak | gear

// Every inbox item: { date, kind, emoji, title, text, go? }.
export function inboxItems(state) {
  const { result, today } = state;
  const { badges: stored, gear } = state.data;
  const out = [];
  for (const b of BADGES) {
    const d = stored[b.id] || result.badgeDates[b.id];
    if (d) out.push({ date: d, kind: "badges", emoji: b.emoji, title: `Badge: ${b.name}`, text: b.rule, go: "badges" });
  }
  for (const l of result.levelHistory) out.push({ date: l.date, kind: "badges", emoji: "⬆️", title: `Level ${l.level}: ${l.name}`, text: "Lifetime points never go down.", go: "badges" });
  for (const d of result.shieldDates || []) out.push({ date: d, kind: "streak", emoji: "🛡️", title: "Shield earned", text: "7 shower days in a row. It covers one missed night." });
  for (const d of result.rinseDates || []) out.push({ date: d, kind: "streak", emoji: "💧", title: "Quick rinse held your streak", text: "One counts every 7 days." });

  // Gear that usually runs out about now (from the gap between your purchases).
  const sp = spending(gear, result.gearUse, result.totalShowers, today);
  for (const g of gear.filter((x) => !x.retired)) {
    const p = sp.perGear[g.id];
    if (!p || !p.lasts || !p.last) continue;
    const due = addDays(p.last.date, p.lasts);
    const left = Math.round((parseKey(due) - parseKey(today)) / 864e5);
    if (left <= 7) out.push({ date: left > 0 ? today : due > today ? today : due, kind: "gear", emoji: "🧴",
      title: `${g.name} is probably running low`, text: `One usually lasts you about ${p.lasts} days. Last bought ${fmtDate(p.last.date, { month: "short", day: "numeric" })}.`, go: "gear" });
  }

  // Next month's calendar, in the last 12 days of this one.
  const ev = eventFor(today);
  if (ev) {
    const last = ev.days[ev.days.length - 1].date;
    const next = eventFor(addDays(last, 1));
    const left = Math.round((parseKey(last) - parseKey(today)) / 864e5) + 1;
    if (next && left <= 12) out.push({ date: today, kind: "streak", emoji: next.emoji, title: `${next.name} starts in ${left} day${left === 1 ? "" : "s"}`,
      text: next.doorsBadge ? `Open ${next.doorsBadge.need} doors for the badge.` : "New doors, new twists." });
  }

  // Year in review, Dec 26 – Jan 7.
  const md = today.slice(5);
  if (md >= "12-26" || md <= "01-07") {
    const year = Number(today.slice(0, 4)) - (md <= "01-07" ? 1 : 0);
    out.push({ date: `${year}-12-26` > today ? today : `${year}-12-26`, kind: "all", emoji: "🗓️", title: `Your ${year} in review is ready`,
      text: "Showers, best streak, favorite gear. Tap to see and share.",
      run: (st, go) => { st.statsJump = { range: "year", offset: md <= "01-07" ? -1 : 0 }; go("stats"); } });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export const unreadCount = (state) => {
  const seen = state.data.settings.inboxReadAt;
  return inboxItems(state).filter((x) => !seen || x.date > seen).length;
};

export function render(root, ctx) {
  const { state, go, back } = ctx;
  const seen = state.data.settings.inboxReadAt;
  const all = inboxItems(state);
  const shown = all.filter((x) => filter === "all" || x.kind === filter);
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  // Opening the inbox marks everything read (without redrawing).
  if (seen !== state.today) { setSetting("inboxReadAt", state.today); state.data.settings.inboxReadAt = state.today; }

  root.append(...[
    back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
    h("h1", "Inbox"),
    h("div.chips", [["all", "All"], ["badges", "Badges"], ["streak", "Streak"], ["gear", "Gear"]].map(([id, label]) =>
      h("button.chip", { "aria-pressed": String(filter === id), onclick: () => { filter = id; redraw(); } }, label))),
    shown.length
      ? h("ul.history.card.inbox", shown.map((x) => h("li",
          h("button.inbox-row" + (!seen || x.date > seen ? ".unread" : ""), {
            onclick: () => (x.run ? x.run(state, go) : x.go ? go(x.go) : null),
          },
            h("span.h-emoji", { "aria-hidden": "true" }, x.emoji),
            h("span.grow", h("b", x.title), h("span.small.muted.block", x.text)),
            h("span.small.muted", x.date === state.today ? "Today" : fmtDate(x.date, { month: "short", day: "numeric" }))))))
      : h("p.muted", "Nothing here yet. Badges, shields and level-ups show up here."),
  ].filter(Boolean));
}
