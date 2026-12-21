// views/badges.js — a collection, laid out like a sticker book: level card,
// "x of y collected", then every badge as a round medallion grouped by kind.
// Earned ones are in color with a tier ring; locked ones are gray with a ring
// that fills as you get closer. Tap any badge for a sheet with the details.

import { BADGES, REPEATABLE, SHOP } from "../config.js";
import { pointsBalance } from "../scoring.js";
import { h, fmtDate, fmtNum, dragToClose } from "../ui.js";

const GROUPS = [
  { name: "Streaks", ids: ["three_peat", "week_clean", "fortnight", "monthly", "century", "shield_saver", "rinse_saver", "comeback_kid", "punctual"] },
  { name: "Showers", ids: ["first_rinse", "hundred", "double_dip", "live_here", "early_bird", "morning_person", "night_owl", "polar_bear", "steam_room", "speedrun", "on_the_clock", "speed_logger"] },
  { name: "Deep clean", ids: ["deep_clean", "squeaky", "spotless", "deep_month"] },
  { name: "Routine", ids: ["full_send", "routine_machine", "pearly_whites", "smooth", "ears_club", "groundskeeper", "skin_diary"] },
  { name: "Journal", ids: ["critic", "concert_hall", "mood_ring", "diarist"] },
  { name: "Gear", ids: ["gearhead", "loyal"] },
  { name: "Calendar & holidays", ids: ["full_house", "perfect_month", "fresh_start", "perfect_jan", "clean_xmas", "new_year"] },
];

let openId = null; // badge whose detail sheet is open
let mode = "grid";  // grid (medallions by kind) | list (every badge as a row, newest earned first)
const TIER_LABEL = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary" };

export function render(root, ctx) {
  const { state } = ctx;
  const { level, totalPoints, badgeDates, badgeCounts, levelHistory, progress } = state.result;
  const stored = state.data.badges; // first unlock dates, kept even if an edit removes the day
  const pct = Math.min(100, ((totalPoints - level.min) / (level.next - level.min)) * 100);
  const dateOf = (b) => stored[b.id] || badgeDates[b.id];
  const redraw = () => { root.replaceChildren(); render(root, ctx); };
  const byId = Object.fromEntries(BADGES.map((b) => [b.id, b]));
  const grouped = new Set(GROUPS.flatMap((g) => g.ids));
  const groups = [...GROUPS, { name: "More", ids: BADGES.map((b) => b.id).filter((id) => !grouped.has(id)) }]
    .map((g) => ({ ...g, list: g.ids.map((id) => byId[id]).filter(Boolean) }))
    .filter((g) => g.list.length);
  const earnedCount = BADGES.filter(dateOf).length;
  const frac = (b) => (progress[b.id] ? Math.min(1, progress[b.id][0] / progress[b.id][1]) : 0);

  const medal = (b) => {
    const got = !!dateOf(b);
    const times = REPEATABLE.includes(b.id) ? badgeCounts[b.id] || 0 : 0;
    return h("button.medal" + (got ? ".got." + b.tier : ".locked"), {
      "aria-label": `${b.name}, ${got ? "earned" : "locked"}`,
      onclick: () => { openId = b.id; redraw(); },
    },
      h("span.disc", { style: got ? "" : `--p:${frac(b) * 100}%` },
        h("span.face", { "aria-hidden": "true" }, b.emoji),
        times > 1 ? h("span.times", `×${times}`) : null),
      h("span.mname", b.name));
  };

  // Detail sheet for one badge.
  let sheet = null;
  const b = openId && byId[openId];
  if (b) {
    const got = dateOf(b);
    const times = REPEATABLE.includes(b.id) ? badgeCounts[b.id] || 0 : 0;
    const pr = progress[b.id];
    const close = () => { openId = null; redraw(); };
    sheet = h("div.sheet-layer", { onclick: (e) => { if (e.target.classList.contains("sheet-layer")) close(); } },
      h("div.sheet.badge-sheet", { role: "dialog", "aria-label": b.name },
        h("div.grab"),
        h("div.medal.big" + (got ? ".got." + b.tier : ".locked"),
          h("span.disc", { style: got ? "" : `--p:${frac(b) * 100}%` }, h("span.face", { "aria-hidden": "true" }, b.emoji))),
        h("h2", b.name),
        h("span.tier." + b.tier, TIER_LABEL[b.tier]),
        h("p", b.rule),
        got
          ? h("p.small.muted", `Earned ${fmtDate(got, { month: "long", day: "numeric", year: "numeric" })}${times > 1 ? ` · ${times} times` : ""}`)
          : pr ? h("div", h("div.level-bar", h("div", { style: `width:${frac(b) * 100}%` })),
              h("p.small.muted", `${fmtNum(pr[0])} of ${fmtNum(pr[1])} · ${fmtNum(pr[1] - pr[0])} to go`))
          : h("p.small.muted", "Not earned yet."),
        REPEATABLE.includes(b.id) ? h("p.small.muted", "Can be earned more than once.") : null,
        h("button.secondary", { style: "width:100%;margin-top:8px", onclick: close }, "Close")));
    dragToClose(sheet, close);
  }

  // One badge as a row: icon, name, rule, ✓ date and ×N (or progress), tier on the right.
  const short = (d) => fmtDate(d, { month: "numeric", day: "numeric", year: "2-digit" });
  const listRow = (x) => {
    const got = dateOf(x);
    const times = REPEATABLE.includes(x.id) ? badgeCounts[x.id] || 0 : 0;
    const pr = progress[x.id];
    return h("li", h("button.b-row" + (got ? "" : ".locked"), { onclick: () => { openId = x.id; redraw(); } },
      h("span.b-ico", { "aria-hidden": "true" }, x.emoji),
      h("span.grow",
        h("b", x.name),
        h("span.small.muted.block", x.rule),
        got
          ? h("span.small.block", h("span.ok", "✓ "), short(got), times > 1 ? h("span.ok", `  Earned ×${times}`) : null)
          : pr && pr[0] > 0 ? h("span.block", h("div.level-bar.thin", h("div", { style: `width:${frac(x) * 100}%` })),
              h("span.small.muted", `${fmtNum(pr[0])} of ${fmtNum(pr[1])}`))
          : h("span.small.muted.block", "Not earned yet")),
      h("span.tier." + x.tier, TIER_LABEL[x.tier]),
      h("span.chev", { "aria-hidden": "true" }, "›")));
  };
  const byNewest = BADGES.filter(dateOf).sort((a, c) => (dateOf(a) < dateOf(c) ? 1 : -1));
  const lockedByClosest = BADGES.filter((x) => !dateOf(x)).sort((a, c) => frac(c) - frac(a));

  // Next up: the three locked badges closest to done.
  const nextUp = BADGES.filter((x) => !dateOf(x) && progress[x.id] && progress[x.id][0] > 0)
    .sort((a, c) => frac(c) - frac(a)).slice(0, 3);

  // Recent: badges and level-ups, newest first.
  const history = [
    ...BADGES.filter(dateOf).map((x) => ({ date: dateOf(x), emoji: x.emoji, text: `Earned ${x.name}` })),
    ...levelHistory.map((l) => ({ date: l.date, emoji: "⬆️", text: `Reached level ${l.level}: ${l.name}` })),
  ].sort((a, c) => (a.date < c.date ? 1 : -1));

  root.append(...[
    h("h1", "Badges"),
    h("div.card",
      h("div.row",
        h("div.grow", h("div.muted.small", `Level ${level.level}`), h("h2", { style: "margin:2px 0 0" }, level.name)),
        h("div.collected", h("b", `${earnedCount}`), h("span", `of ${BADGES.length}`))),
      h("div.level-bar", { role: "progressbar", "aria-valuenow": Math.round(pct), "aria-valuemin": 0, "aria-valuemax": 100 },
        h("div", { style: `width:${pct}%` })),
      h("div.small.muted", `${fmtNum(totalPoints)} points · ${fmtNum(level.next - totalPoints)} to level ${level.level + 1}`),
      h("button.secondary.shop-link", { onclick: () => ctx.go("shop") },
        `🛍️ Points shop · ${fmtNum(pointsBalance(totalPoints, state.data.settings.shopBought || [], SHOP))} to spend`)),
    h("div.seg", { style: "margin:12px 0 4px" }, [["grid", "Collection"], ["list", "List"]].map(([id, label]) =>
      h("button", { "aria-pressed": String(mode === id), onclick: () => { mode = id; redraw(); } }, label))),
    mode === "list" ? [
      byNewest.length ? h("h2", `Earned (${byNewest.length})`) : null,
      byNewest.length ? h("ul.b-list.card", byNewest.map(listRow)) : null,
      h("h2", `Still to earn (${lockedByClosest.length})`),
      h("ul.b-list.card", lockedByClosest.map(listRow)),
    ] : [
    byNewest.length ? h("div.card.recent-earned",
      h("div.row", h("b.grow", "Recently earned"), byNewest.length > 3 ? h("button.ghost", { onclick: () => { mode = "list"; redraw(); } }, "See all ›") : null),
      h("ul.b-list", byNewest.slice(0, 3).map(listRow))) : null,
    nextUp.length ? h("div.card.next-strip",
      h("b", "Almost there"),
      h("div.medal-row", nextUp.map(medal))) : null,
    ...groups.map((g) => {
      const got = g.list.filter(dateOf).length;
      return h("section.medal-group",
        h("div.row.medal-head", h("h2.grow", g.name), h("span.small.muted", `${got}/${g.list.length}`)),
        h("div.medal-grid", g.list.map(medal)));
    })],
    history.length ? h("details.card.recent", h("summary", h("b", "History")),
      h("ul.history", history.map((x) =>
        h("li", h("span.h-emoji", { "aria-hidden": "true" }, x.emoji), h("span.grow", x.text),
          h("span.small.muted", fmtDate(x.date, { month: "short", day: "numeric" })))))) : null,
    sheet,
  ].flat().filter(Boolean));
}
