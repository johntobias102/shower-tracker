// views/badges.js — level progress, earned badges with dates, locked badges with their rule.

import { BADGES } from "../config.js";
import { h, fmtDate, fmtNum } from "../ui.js";

export function render(root, { state }) {
  const { level, totalPoints, badgeDates } = state.result;
  const stored = state.data.badges; // first unlock dates, kept even if an edit removes the day
  const pct = Math.min(100, ((totalPoints - level.min) / (level.next - level.min)) * 100);

  const earned = BADGES.filter((b) => stored[b.id] || badgeDates[b.id]);
  const locked = BADGES.filter((b) => !stored[b.id] && !badgeDates[b.id]);

  const tile = (b, isEarned) =>
    h("div.badge" + (isEarned ? "" : ".locked"),
      h("div.emoji", { "aria-hidden": "true" }, b.emoji),
      h("b", b.name),
      h("span.tier." + b.tier, b.tier),
      h("span", isEarned ? fmtDate(stored[b.id] || badgeDates[b.id], { month: "short", day: "numeric", year: "numeric" }) : b.rule));

  root.append(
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
  );
}
