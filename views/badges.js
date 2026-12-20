// views/badges.js — level progress, earned badges (with ×N repeats), locked badges,
// and a history of every badge and level-up with its date.

import { BADGES, REPEATABLE } from "../config.js";
import { h, fmtDate, fmtNum } from "../ui.js";

export function render(root, { state }) {
  const { level, totalPoints, badgeDates, badgeCounts, levelHistory } = state.result;
  const stored = state.data.badges; // first unlock dates, kept even if an edit removes the day
  const pct = Math.min(100, ((totalPoints - level.min) / (level.next - level.min)) * 100);
  const dateOf = (b) => stored[b.id] || badgeDates[b.id];

  const earned = BADGES.filter(dateOf);
  const locked = BADGES.filter((b) => !dateOf(b));

  const tile = (b, isEarned) => {
    const times = REPEATABLE.includes(b.id) ? badgeCounts[b.id] || 0 : 0;
    return h("div.badge" + (isEarned ? "" : ".locked"),
      h("div.emoji", { "aria-hidden": "true" }, b.emoji),
      h("b", b.name, times > 1 ? h("span.times", ` ×${times}`) : null),
      h("span.tier." + b.tier, b.tier),
      h("span", isEarned ? fmtDate(dateOf(b), { month: "short", day: "numeric", year: "numeric" }) : b.rule));
  };

  // History: badges and level-ups, newest first.
  const history = [
    ...earned.map((b) => ({ date: dateOf(b), emoji: b.emoji, text: `Earned ${b.name}` })),
    ...levelHistory.map((l) => ({ date: l.date, emoji: "⬆️", text: `Reached level ${l.level}: ${l.name}` })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1));

  root.append(...[
    h("h1", "Badges"),
    h("div.card",
      h("div.muted.small", `Level ${level.level}`),
      h("h2", { style: "margin-top:2px" }, level.name),
      h("div.level-bar", { role: "progressbar", "aria-valuenow": Math.round(pct), "aria-valuemin": 0, "aria-valuemax": 100 },
        h("div", { style: `width:${pct}%` })),
      h("div.small.muted", `${fmtNum(totalPoints)} points · ${fmtNum(level.next - totalPoints)} to level ${level.level + 1}`)),
    h("h2", `Earned (${earned.length})`),
    earned.length ? h("div.badge-grid", earned.map((b) => tile(b, true))) : h("p.muted", "Log a shower to earn your first badge."),
    h("h2", `Locked (${locked.length})`),
    h("div.badge-grid", locked.map((b) => tile(b, false))),
    history.length ? h("h2", "History") : null,
    history.length ? h("ul.history.card", history.map((x) =>
      h("li", h("span.h-emoji", { "aria-hidden": "true" }, x.emoji), h("span.grow", x.text),
        h("span.small.muted", fmtDate(x.date, { month: "short", day: "numeric" }))))) : null,
  ].filter(Boolean));
}
