// views/badges.js — level progress, the three closest badges ("Next up"),
// earned badges (with ×N repeats), locked badges, and a dated history.

import { BADGES, REPEATABLE } from "../config.js";
import { h, fmtDate, fmtNum } from "../ui.js";

let openLocked = null; // id of the locked badge whose rule is showing

export function render(root, ctx) {
  const { state } = ctx;
  const { level, totalPoints, badgeDates, badgeCounts, levelHistory, progress } = state.result;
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

  // Next up: locked badges with the most progress, as a share of what's needed.
  const nextUp = locked.filter((b) => progress[b.id] && progress[b.id][0] > 0)
    .sort((a, b) => progress[b.id][0] / progress[b.id][1] - progress[a.id][0] / progress[a.id][1])
    .slice(0, 3);
  const nextRow = (b) => {
    const [have, need] = progress[b.id];
    return h("li.next",
      h("span.h-emoji", { "aria-hidden": "true" }, b.emoji),
      h("span.grow",
        h("b", b.name), " ", h("span.tier." + b.tier, b.tier),
        h("span.small.muted.block", `${b.rule} · ${need - have} to go`),
        h("div.level-bar.thin", h("div", { style: `width:${(have / need) * 100}%` }))));
  };
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const lockedIcon = (b) => h("button.lock-ico", {
    "aria-label": `${b.name}: ${b.rule}`, "aria-pressed": String(openLocked === b.id),
    onclick: () => { openLocked = openLocked === b.id ? null : b.id; redraw(); },
  }, b.emoji);
  const shown = locked.find((b) => b.id === openLocked);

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
    nextUp.length ? h("h2", "Next up") : null,
    nextUp.length ? h("ul.history.card", nextUp.map(nextRow)) : null,
    h("h2", `Earned (${earned.length})`),
    earned.length ? h("div.badge-grid", earned.map((b) => tile(b, true))) : h("p.muted", "Log a routine to earn your first badge."),
    h("h2", `Locked (${locked.length})`),
    h("div.card",
      h("div.lock-row", locked.map(lockedIcon)),
      shown ? h("p.small", { style: "margin:8px 0 0" }, h("b", `${shown.emoji} ${shown.name}`), " ", h("span.tier." + shown.tier, shown.tier),
        h("span.block.muted", shown.rule + (progress[shown.id] ? ` · ${progress[shown.id][0]} of ${progress[shown.id][1]}` : "")))
        : h("p.small.muted", { style: "margin:8px 0 0" }, "Tap a badge to see how to earn it.")),
    history.length ? h("h2", "History") : null,
    history.length ? h("ul.history.card", history.map((x) =>
      h("li", h("span.h-emoji", { "aria-hidden": "true" }, x.emoji), h("span.grow", x.text),
        h("span.small.muted", fmtDate(x.date, { month: "short", day: "numeric" }))))) : null,
  ].filter(Boolean));
}
