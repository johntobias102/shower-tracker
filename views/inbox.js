// views/inbox.js — your own events, newest first: badges, level-ups, shields,
// light days, gear running low, event countdowns and the year in review.
// Nothing is stored except what you've seen (settings.inboxSeen, item keys).

import { BADGES, eventFor } from "../config.js";
import { setSetting } from "../db.js";
import { addDays, parseKey, spending, replaceInfo } from "../scoring.js";
import { h, fmtDate } from "../ui.js";

let filter = "all"; // all | badges | streak | gear
let entered = null;  // keys that were unread when the inbox opened
export function onEnter() { entered = null; }

// Every inbox item: { date, kind, emoji, title, text, go? }.
export function inboxItems(state) {
  const { result, today } = state;
  const { badges: stored, gear } = state.data;
  const out = [];
  for (const b of BADGES) {
    const d = stored[b.id] || result.badgeDates[b.id];
    if (d) out.push({ key: "b-" + b.id, date: d, kind: "badges", emoji: b.emoji, title: `Badge: ${b.name}`, text: b.rule, go: "badges" });
  }
  // Level-ups stay for 30 days.
  for (const l of result.levelHistory.filter((x) => x.date >= addDays(today, -30))) out.push({ key: "l-" + l.level, date: l.date, kind: "badges", emoji: "⬆️", title: `Level ${l.level}: ${l.name}`, text: "Lifetime points never go down.", go: "badges" });
  for (const d of result.shieldDates || []) out.push({ key: "s-" + d, date: d, kind: "streak", emoji: "🛡️", title: "Shield earned", text: "7 shower days in a row. It covers one missed day." });
  for (const d of (result.deepDates || []).slice(-10)) out.push({ key: "d-" + d, date: d, kind: "streak", emoji: "✨", title: "Deep clean", text: "Shower and every item in one day." });
  for (const d of result.rinseDates || []) out.push({ key: "r-" + d, date: d, kind: "streak", emoji: "🍃", title: "A light day held your streak", text: "One counts every 7 days." });

  // Gear that usually runs out about now (from the gap between your purchases).
  const sp = spending(gear, result.gearUse, result.totalShowers, today);
  for (const g of gear.filter((x) => !x.retired)) {
    const p = sp.perGear[g.id];
    if (!p || !p.lasts || !p.last) continue;
    const due = addDays(p.last.date, p.lasts);
    const left = Math.round((parseKey(due) - parseKey(today)) / 864e5);
    if (left <= 7) out.push({ key: `g-${g.id}-${p.last.date}`, date: left > 0 ? today : due > today ? today : due, kind: "gear", emoji: "🧴",
      title: `${g.name} is probably running low`, text: `One usually lasts you about ${p.lasts} days. Last bought ${fmtDate(p.last.date, { month: "short", day: "numeric" })}.`, go: "gear" });
  }

  // Loofahs (and anything with a replace reminder) past their swap date.
  for (const g of gear) {
    const ri = replaceInfo(g, today);
    if (ri?.overdue) out.push({ key: `rp-${g.id}-${ri.due}`, date: ri.due, kind: "gear", emoji: "🔄", title: `Time to change your ${g.name}`,
      text: `${ri.age} days old. Swap it every ${ri.every} days. Tap Changed it on the Gear tab.`, go: "gear" });
  }

  // Next month's calendar, in the last 12 days of this one.
  const ev = eventFor(today);
  if (ev) {
    const last = ev.days[ev.days.length - 1].date;
    const next = eventFor(addDays(last, 1));
    const left = Math.round((parseKey(last) - parseKey(today)) / 864e5) + 1;
    if (next && left <= 12) out.push({ key: "t-" + next.id, date: today, kind: "streak", emoji: next.emoji, title: `${next.name} starts in ${left} day${left === 1 ? "" : "s"}`,
      text: next.doorsBadge ? `Log ${next.doorsBadge.need} days for the badge.` : "New rewards, new twists." });
  }

  // Year in review, Dec 15 – Jan 15.
  const md = today.slice(5);
  if (md >= "12-15" || md <= "01-15") {
    const year = Number(today.slice(0, 4)) - (md <= "01-15" ? 1 : 0);
    out.push({ key: "w-" + year, date: `${year}-12-15` > today ? today : `${year}-12-15`, kind: "all", emoji: "🎁", title: `Your ${year}, wrapped`,
      text: "Showers, streaks, deep cleans, gear. Tap to see and share.",
      run: (st, go) => { st.wrappedYear = year; go("wrapped"); } });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// Unread: not in the seen list. Before 1.10 only a date was kept, so anything
// on or before that date counts as seen.
const isUnread = (x, s) => !(s.inboxSeen || []).includes(x.key) && !(s.inboxReadAt && !s.inboxSeen && x.date <= s.inboxReadAt);
export const unreadCount = (state) => inboxItems(state).filter((x) => isUnread(x, state.data.settings)).length;

export function render(root, ctx) {
  const { state, go, back } = ctx;
  const s = state.data.settings;
  const all = inboxItems(state);
  const shown = all.filter((x) => filter === "all" || x.kind === filter);
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  // Rows new on this visit keep their dot until you leave or tap Mark all read.
  if (!entered) entered = all.filter((x) => isUnread(x, s)).map((x) => x.key);
  const markAll = () => { const keys = all.map((x) => x.key); setSetting("inboxSeen", keys); s.inboxSeen = keys; entered = []; redraw(); };
  // Opening the inbox marks everything read.
  if (all.some((x) => isUnread(x, s))) { const keys = all.map((x) => x.key); setSetting("inboxSeen", keys); s.inboxSeen = keys; }

  root.append(...[
    back ? h("button.ghost.back", { onclick: back }, "‹ Back") : null,
    h("div.row", h("h1.grow", "Inbox"), entered.length ? h("button.ghost", { onclick: markAll }, "Mark all read") : null),
    h("div.chips", [["all", "All"], ["badges", "Badges"], ["streak", "Streak"], ["gear", "Gear"]].map(([id, label]) =>
      h("button.chip", { "aria-pressed": String(filter === id), onclick: () => { filter = id; redraw(); } }, label))),
    shown.length
      ? h("ul.history.card.inbox", shown.map((x) => h("li",
          h("button.inbox-row" + (entered.includes(x.key) ? ".unread" : ""), {
            onclick: () => (x.run ? x.run(state, go) : x.go ? go(x.go) : null),
          },
            h("span.h-emoji", { "aria-hidden": "true" }, x.emoji),
            h("span.grow", h("b", x.title), h("span.small.muted.block", x.text)),
            h("span.small.muted", x.date === state.today ? "Today" : fmtDate(x.date, { month: "short", day: "numeric" }))))))
      : h("p.muted", "Nothing here yet. Badges, shields and level-ups show up here."),
  ].filter(Boolean));
}
